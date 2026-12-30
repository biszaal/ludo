import { useSettings } from "../store/settingsStore";
/**
 * Account durability — turning a guest into a recoverable account, and back.
 *
 * Play is guest-first: the app signs in anonymously (net/api ensureSignedIn) and
 * everything — wallet, gems, entitlements, profile — is keyed to that user id.
 * Saving an account UPGRADES that anonymous user in place (same id), so nothing
 * migrates: the coins/gems/cosmetics simply become recoverable. Signing in on a
 * new device restores the same id, and its purchases with it.
 *
 * Nothing here forces a login. A player who never saves an account keeps
 * playing as a guest forever — they just carry the reinstall risk.
 */

import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { getSupabase } from "./supabase";
import { forgetIdentity } from "./identityClient";
import { readSession } from "./identityAuth";
import { syncPurchasesUser } from "./purchases";
import { ensureSignedIn, getProfiles, deleteAccount as apiDeleteAccount } from "../net/api";
import { useWallet } from "../store/walletStore";
import { useEntitlements } from "../store/entitlementsStore";
import { useSpin } from "../store/spinStore";
import { useStats } from "../store/statsStore";
import { useGifts } from "../store/giftStore";
import { useProfile } from "../store/profileStore";
import { useFriends } from "../store/friendsStore";
import { nameAfterAuth } from "./profileCarry";
import { randomFreeAvatar } from "../render/avatars";
import { t } from "../i18n";

export interface AuthIdentity {
  userId: string | null;
  /** True for a not-yet-saved anonymous player (or no session yet). */
  isGuest: boolean;
  email: string | null;
}

export type AuthResult = { ok: true; needsConfirm: boolean } | { ok: false; error: string };

/**
 * The signed-in user id right now, or null.
 *
 * Read BEFORE every auth operation and handed to rehydrateAfterAuth after it,
 * because "did the account change?" is the question that decides whether the
 * name on this device is still the player's to wear. See lib/profileCarry.
 */
async function currentUserId(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}

/** Who the current session belongs to — a guest, or a saved account. Throws
 *  when the login could not be checked: telling a saved player they are a guest
 *  because they are offline reads as "you have been logged out". */
export async function getIdentity(): Promise<AuthIdentity> {
  const u = (await readSession(getSupabase().auth))?.user;
  if (!u) return { userId: null, isGuest: true, email: null };
  /**
   * A guest is someone with no way back in — not someone with no email address.
   *
   * The original test was `is_anonymous || !u.email`, which was right while the
   * only way to become permanent was to set an email. Provider linking breaks
   * that: Apple returns no email at all for some users (Supabase has a "allow
   * users without an email" setting precisely for them), so a player could link
   * their Apple account, become fully recoverable, and still be told they were
   * playing as a guest — banner up, prompts firing, "Save account" still on
   * offer. The one person who did what we asked would be the one we kept asking.
   *
   * So the question is whether anything exists to sign back in WITH: a linked
   * provider identity, or an email. `is_anonymous` is deliberately not consulted
   * — Supabase's handling of that flag across linking is an implementation
   * detail, and a linked identity is recoverable whatever the flag says.
   */
  const linked = (u.identities ?? []).some((i) => i.provider !== "anonymous");
  return { userId: u.id, isGuest: !linked && !u.email, email: u.email ?? null };
}

/** Upgrade the current guest into an email+password account, in place. */
export async function saveAccount(email: string, password: string): Promise<AuthResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.updateUser({ email: email.trim().toLowerCase(), password });
  if (error) return { ok: false, error: friendly(error.message) };
  // With email confirmations on, the address is pending until the link is
  // clicked; sign-in on another device only works once confirmed.
  const confirmed = Boolean(data.user?.email_confirmed_at ?? data.user?.confirmed_at);
  return { ok: true, needsConfirm: !confirmed };
}

/**
 * The providers a guest can link. Apple is not optional on iOS: the App Store
 * requires Sign in with Apple wherever a third-party login is offered.
 */
export type LinkProvider = "google" | "apple";

/**
 * Where the provider sends the player back to. A registered scheme (app.json
 * lists `ludobiszaal` and `ludo`) so the redirect reopens the app rather than
 * stranding them in a browser tab.
 */
const LINK_REDIRECT_PATH = "auth/link";

/**
 * Link a Google or Apple identity to the CURRENT anonymous user.
 *
 * The word "link" is load-bearing and is why this is not the native one-tap
 * sheet. `signInWithIdToken` — which is what a native Apple/Google dialog feeds
 * — signs into the PROVIDER's user, a different auth.users row, leaving the
 * guest's coins, gems and entitlements behind on an id nobody will ever reach
 * again. That is exactly how five accounts were stranded in August, and
 * unpicking one took hand-written SQL against production balances.
 *
 * `linkIdentity` attaches the provider to the user already signed in, so the id
 * never changes and nothing has to move. The cost is an OAuth round trip
 * through a browser sheet instead of a native dialog. That is a worse few
 * seconds in exchange for an entire class of bug that cannot happen.
 *
 * REQUIRES "manual linking" to be enabled on the Supabase project (Auth →
 * Providers). Without it the call is refused outright, which is why the failure
 * below is reported rather than swallowed — a silent no-op here looks to the
 * player like their account was saved when it was not.
 */
export async function linkProvider(provider: LinkProvider): Promise<AuthResult> {
  return runOAuth(provider, "link");
}

/**
 * Sign in with a provider already linked to an account — the other half, and
 * the half that makes linking worth anything.
 *
 * Linking on one phone is only useful if there is a way back on the next one. A
 * fresh install is a brand-new guest, so there is nothing to link TO: this
 * replaces that guest's session with the account the provider owns, exactly as
 * signIn(email, password) does.
 *
 * Which means it does the one thing linkProvider is careful never to do — end
 * up on a different user id. That is correct here and not there: this device's
 * guest is minutes old and holds nothing, while the account being restored is
 * the one with the coins in it.
 */
export async function signInWithProvider(provider: LinkProvider): Promise<AuthResult> {
  return runOAuth(provider, "signin");
}

/**
 * The browser round trip both paths share.
 *
 * `linkIdentity` attaches to the current user; `signInWithOAuth` replaces it.
 * Everything either side of that — building the redirect, driving the sheet,
 * exchanging the code, resyncing — is identical, and duplicating it would be
 * two chances to get the exchange wrong on the one flow that decides whether a
 * player keeps their purchases.
 */
async function runOAuth(provider: LinkProvider, intent: "link" | "signin"): Promise<AuthResult> {
  const supabase = getSupabase();
  // Before the round trip: on the signin path this is the account we are about
  // to leave, and its name must not follow us onto the one we land on.
  const before = await currentUserId();
  const redirectTo = Linking.createURL(LINK_REDIRECT_PATH);
  const options = { redirectTo, skipBrowserRedirect: true };
  try {
    const { data, error } =
      intent === "link"
        ? await supabase.auth.linkIdentity({ provider, options })
        : await supabase.auth.signInWithOAuth({ provider, options });
    if (error) return { ok: false, error: friendlyLink(error.message) };
    if (!data?.url) return { ok: false, error: t("account.signInStartFailed") };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    // "cancel" and "dismiss" are the player closing the sheet. Not an error, and
    // reporting it as one would tell somebody their account failed to save when
    // they simply changed their mind. The empty string means "say nothing".
    if (result.type !== "success") return { ok: false, error: "" };

    const returned = new URL(result.url);
    const code = returned.searchParams.get("code");
    if (!code) {
      /**
       * No code, but the provider said success. The one cause worth naming is a
       * client that is not on PKCE: the implicit flow returns the session in the
       * FRAGMENT instead, so this reads null every time and the link silently
       * does nothing — the sheet completes, the player comes back, and the
       * server still has an anonymous user with no identities. That shipped
       * once. Logging it in dev turns a silent no-op into something findable,
       * because from the outside the two failures look identical.
       */
      if (__DEV__ && returned.hash.includes("access_token")) {
        console.warn(
          "[auth] provider returned a fragment, not a code — supabase client is not on flowType 'pkce'",
        );
      }
      return { ok: false, error: t("account.signInIncomplete") };
    }
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) return { ok: false, error: friendlyLink(exchangeError.message) };

    // On the link path the id is unchanged, so this is a refresh rather than a
    // migration — but it still has to run: the account now carries an email, and
    // the Account screen must stop calling them a guest. On the sign-in path it
    // is what pulls the restored account's wallet and cosmetics down.
    await rehydrateAfterAuth(before);
    return { ok: true, needsConfirm: false };
  } catch {
    return { ok: false, error: t("account.signInPageFailed") };
  }
}

/** Restore a saved account on this device, replacing the current guest session,
 *  then pull its wallet / entitlements / profile down. */
export async function signIn(email: string, password: string): Promise<AuthResult> {
  const supabase = getSupabase();
  const before = await currentUserId();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) return { ok: false, error: friendly(error.message) };
  await rehydrateAfterAuth(before);
  return { ok: true, needsConfirm: false };
}

/** Leave a saved account and return to a fresh guest session. */
export async function signOutToGuest(): Promise<void> {
  const supabase = getSupabase();
  const before = await currentUserId();
  await supabase.auth.signOut();
  // Drop the keychain lifeline first, or ensureSignedIn would helpfully restore
  // the account we were just asked to leave. Safe to lose: the account signed
  // out of here is a saved one, recoverable with its email and password.
  await forgetIdentity();
  await supabase.auth.signInAnonymously();
  // A new player, so a new face: the old one may be a face only that account owns.
  useProfile.getState().setAvatar(randomFreeAvatar());
  // The fresh anonymous user is a different account, so the name of the one
  // just left behind goes with it rather than being worn by a new guest.
  await rehydrateAfterAuth(before);
}

/** Permanently delete the account and all its server data, then drop the player
 *  back to a clean guest on this device. Required by the app stores for any app
 *  that lets you create an account. Irreversible — the caller confirms first. */
export async function deleteAccount(): Promise<AuthResult> {
  const before = await currentUserId();
  const supabase = getSupabase();
  try {
    await apiDeleteAccount();
  } catch {
    if (!(await accountIsGone())) return { ok: false, error: t("account.deleteFailed") };
  }
  // Server data is gone (auth user + cascade). Reset this device to a fresh
  // guest so nothing from the deleted account lingers locally.
  await supabase.auth.signOut().catch(() => {});
  // The auth user is gone server-side, so its refresh token is worthless — but
  // leaving it in the keychain would have every later launch try to recover a
  // deleted account before giving up.
  await forgetIdentity();
  resetLocalIdentity();
  // The games played here are part of "all data", and the next guest hasn't played any.
  useStats.getState().reset();
  await supabase.auth.signInAnonymously().catch(() => {});
  await rehydrateAfterAuth(before);
  return { ok: true, needsConfirm: false };
}

/**
 * After a deletion that got no answer: did it happen? Only the server's own "no such
 * user" counts. Anything else, a dropped connection above all, leaves this phone's login
 * alone, because wiping it is what loses a guest account for good.
 */
async function accountIsGone(): Promise<boolean> {
  try {
    const { error } = await getSupabase().auth.getUser();
    return error?.code === "user_not_found";
  } catch {
    return false;
  }
}

/** Wipe the on-device identity + cached balances back to first-launch defaults. */
function resetLocalIdentity(): void {
  const p = useProfile.getState();
  p.setName(""); // empty falls back to this device's guest handle
  // A new guest's life starts over, so the save-account asks do too — otherwise
  // someone who deleted an account and kept playing would never be asked again.
  p.resetSavePrompt();
  p.setAvatar(randomFreeAvatar());
  p.setDiceSkin("classic");
  useWallet.getState().reset();
  useEntitlements.setState({ owned: [], prices: {}, currencies: {}, buying: null });
  // The spin state and any claim id waiting to be retried belong to the old account.
  useSpin.getState().reset();
  useGifts.getState().reset();
}

/** After the signed-in user changes, resync everything keyed to the user id.
 *  Best-effort and independent — one failure never blocks the others. */
async function rehydrateAfterAuth(previousUserId: string | null): Promise<void> {
  const { data } = await getSupabase().auth.getSession();
  const uid = data.session?.user.id ?? null;
  if (uid !== previousUserId) {
    useWallet.getState().reset();
    useSpin.getState().reset();
    useGifts.getState().reset();
    useSettings.getState().setAnalytics(false);
  }
  await Promise.allSettled([
    useWallet.getState().refresh(),
    useEntitlements.getState().refresh(),
    hydrateProfileFromServer(previousUserId),
    syncPurchasesUser(uid), // attach RevenueCat purchases to the now-current user
    // The friends store holds one account's rows and realtime channel. init
    // sees the account changed and starts over — without it the new account's
    // friends were read against the old id (store/friendsStore).
    useFriends.getState().init(),
    useGifts.getState().load(),
  ]);
}

/**
 * Pull the account's saved name / avatar / dice skin into the local profile, so
 * a restored account looks like itself and not this device's guest defaults.
 *
 * Called after every auth change, and once at launch by restoreSavedAccount
 * below.
 *
 * `previousUserId` is null on that launch path — no account was left behind, so
 * nothing is being carried anywhere. See lib/profileCarry for the rule.
 *
 * The absent-row case is the one with teeth. This used to `return` on it, which
 * left the PREVIOUS account's name in the store — and since names are
 * unique-indexed, that name was usually already registered to the account just
 * signed out of, so every later sync was refused and silently swallowed. The
 * account then had no name at all while displaying somebody else's. See
 * lib/profileCarry for the full chain and the production case it came from.
 */
async function hydrateProfileFromServer(previousUserId: string | null): Promise<void> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return;
  const [me] = await getProfiles([uid]);
  const p = useProfile.getState();

  const carry = nameAfterAuth({
    previousUserId,
    currentUserId: uid,
    serverName: me?.display_name ?? null,
  });
  // "keep" is the link path and the cold start — the local name is the
  // player's own there, possibly not yet synced.
  if (carry.action === "adopt") p.setName(carry.name);
  // Empty falls back to this device's guest handle (profileStore.setName), which
  // is exactly right: a nameless account should look nameless, and the player is
  // then free to claim one that is actually available.
  else if (carry.action === "reset") p.setName("");

  if (me?.avatar_id) p.setAvatar(me.avatar_id);
  if (me?.dice_skin) p.setDiceSkin(me.dice_skin);
}

/**
 * Cold start: an account that already has a name wears it. Called once from
 * App.tsx, best-effort.
 *
 * Every other hydrate hangs off an auth operation (rehydrateAfterAuth), which
 * is enough while the only way into an account is to sign in. The reinstall has
 * no such moment: AsyncStorage goes with the app, so the profile store comes
 * back empty with a freshly minted `guestNNNNNN` handle, while the keychain
 * silently restores the real account underneath it (lib/identity). Nothing then
 * asked the server who that account is.
 *
 * Two things went wrong with that, and the second is the expensive one. The
 * player was shown a guest handle as their own name; and net/profileSync would
 * push that handle up on their next profile edit, where 0030's trigger reads a
 * guest handle replacing a real name as the one username change they are
 * allowed — spending it, and losing the name, in silence.
 *
 * `ensureSignedIn` and not a bare session read, because on that same launch the
 * session does not exist until the keychain's refresh token has been spent on
 * one. Guests are left alone: the server holds nothing for them this device
 * does not already have, and a launch that can skip a round trip should.
 */
export async function restoreSavedAccount(): Promise<void> {
  try {
    await ensureSignedIn();
    const { isGuest } = await getIdentity();
    if (isGuest) return;
    await hydrateProfileFromServer(null);
  } catch {
    // Offline, or no account to restore. The name on screen stays this device's
    // own and the next launch tries again.
  }
}

/**
 * Link failures a player can act on.
 *
 * The identity-already-linked case is the one worth naming: it means that Google
 * or Apple account is attached to a DIFFERENT Ludo account, so linking would
 * have to choose which set of coins to keep. It cannot, and neither can we
 * silently — so the player is told, and pointed at signing in instead.
 */
function friendlyLink(msg: string): string {
  const m = msg.toLowerCase();
  if (/manual linking|not enabled|disabled/.test(m))
    return t("account.linkingOff");
  if (/already.*linked|identity.*already|already.*exists/.test(m))
    return t("account.alreadyLinked");
  if (/rate|too many/.test(m)) return t("account.tooManyTries");
  return t("account.linkFailed");
}

/** Turn Supabase's raw auth messages into something a player can act on. */
function friendly(msg: string): string {
  const m = msg.toLowerCase();
  if (/already registered|already been registered|already exists|user already/.test(m))
    return t("account.emailTaken");
  if (/invalid login|invalid credentials/.test(m)) return t("account.wrongCredentials");
  if (/email not confirmed|not confirmed/.test(m)) return t("account.confirmEmailFirst");
  if (/password/.test(m) && /6|short|weak|length/.test(m)) return t("account.passwordTooShort");
  if (/rate|too many/.test(m)) return t("account.tooManyTries");
  return msg;
}
