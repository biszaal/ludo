import { inviteUrl, codeFromUrl, friendCodeFromUrl, friendInviteUrl, whatsappSendUrl } from "./inviteLinks";
import { challengeShareMessage, friendShareMessage } from "./referrals";
import { trackProductEvent } from "./analytics";
import { t } from "../i18n";
/**
 * Room invites: the share message that goes out (Messages, Messenger, anything
 * on the share sheet) and the deep-link handling that brings a friend in.
 *
 * The message carries both the tappable link and the plain code — many chat
 * apps don't linkify custom schemes, so the code is the fallback.
 *
 * SCHEME: the app registers `ludobiszaal` first and plain `ludo` second
 * (app.json). `ludo://` is claimed by several shipped Ludo apps and iOS picks
 * among them arbitrarily, so an invite generated with it routinely opened a
 * COMPETITOR's app on the recipient's phone. createURL uses the primary scheme,
 * so links we generate are unambiguous; parsing stays scheme-agnostic, so an
 * older `ludo://` link still works if it happens to reach us.
 */

import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useOnlineStore } from "../store/onlineStore";
import { useFriends } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { useReferrals } from "../store/referralStore";
import { useNav } from "../store/navStore";

/** The room invite's text: code, link, and the stake when there is one, so
 *  nobody taps into a pot they didn't expect. */
function roomInviteMessage(code: string, stake: number): string {
  const pot = stake > 0 ? t("invite.stake", { stake }) : "";
  return t("invite.message", { code, stake: pot, url: inviteUrl(code) });
}

/** Open the OS share sheet with the room invite. Best-effort (user may cancel). */
export async function shareInvite(code: string, stake = 0): Promise<void> {
  try {
    const result = await Share.share({ message: roomInviteMessage(code, stake) });
    if (result.action === Share.sharedAction) trackProductEvent("invite_shared");
  } catch {
    // user dismissed or no share targets — nothing to do
  }
}

/**
 * The room invite straight into WhatsApp, text typed, one tap from sending.
 * WhatsApp is how most of our players' families and friend groups talk, and
 * the share sheet made that two taps and a hunt. Without WhatsApp (the link
 * can't be opened) it falls back to the share sheet.
 *
 * Counted as a share when WhatsApp opens: it can't report whether the
 * message was then sent, so this overcounts slightly against the sheet path.
 */
export async function inviteRoomOnWhatsApp(code: string, stake = 0): Promise<void> {
  try {
    await Linking.openURL(whatsappSendUrl(roomInviteMessage(code, stake)));
    trackProductEvent("invite_shared");
  } catch {
    await shareInvite(code, stake);
  }
}

/**
 * "Challenge a friend" from the win screen: the player's friend link, worded as
 * a dare. A new player who arrives through it is attached to the referral
 * programme on its existing rules (link source, 0084), so this adds no new way
 * to earn coins. The coin line appears only while the programme is on.
 */
export const shareChallenge = () => shareFriendLink(challengeShareMessage);

/** The player's friend link, from the Get coins window. False when there is no code to share. */
export const shareFriendCode = () => shareFriendLink(friendShareMessage);

async function shareFriendLink(say: typeof friendShareMessage): Promise<boolean> {
  if (!useFriends.getState().myCode) await useFriends.getState().loadMyCode();
  const code = useFriends.getState().myCode;
  if (!code) return false;
  const name = useProfile.getState().displayName;
  const rewardOn = useReferrals.getState().data?.config.enabled === true;
  try {
    const result = await Share.share({ message: say(t, name, code, friendInviteUrl(code), rewardOn) });
    if (result.action === Share.sharedAction) trackProductEvent("invite_shared");
  } catch {
    // dismissed, or nothing to share to
  }
  return true;
}

export async function copyCode(code: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(code);
  } catch {
    // clipboard unavailable — non-fatal
  }
}

/** Extract a room code from a <scheme>://join/CODE url (null if it isn't one).
 *  Scheme-agnostic on purpose — see the note on SCHEME above. */

/** Screens a friend link must not pull the player out of. */
const BUSY_SCREENS = new Set(["localGame", "frenzyGame", "lobby", "onlineGame"]);

/** A friend's link (?friend=CODE): open Friends with "Add a friend" on top and the code
 *  looked up, which records the referral the same way typing it would. Mid-game, both
 *  just wait until they next open Friends. */
function handleFriendLink(code: string): void {
  useFriends.getState().openAdd(code);
  const nav = useNav.getState();
  const top = nav.stack[nav.stack.length - 1]?.name;
  if (!top || top === "friends" || BUSY_SCREENS.has(top)) return;
  nav.popTo("home");
  nav.push("friends");
}

function handleUrl(url: string | null): void {
  const friend = friendCodeFromUrl(url);
  if (friend) return handleFriendLink(friend);
  const code = codeFromUrl(url);
  if (!code) return;
  void joinInvitedRoom(code);
}

/** Join the room an invite named: from a link, or from the install referrer on
 *  a first launch. Never yanks someone out of a live room/game they're in. */
export async function joinInvitedRoom(code: string): Promise<void> {
  const online = useOnlineStore.getState();
  if (online.status !== "idle" && online.status !== "error") return;
  await online.join(code);
  const state = useOnlineStore.getState();
  if (state.status === "lobby" || state.status === "active") trackProductEvent("invite_joined");
}

/** Join rooms from invite links (cold start + while running). Call once from App. */
export function initDeepLinks(): () => void {
  void Linking.getInitialURL().then(handleUrl);
  const sub = Linking.addEventListener("url", (e) => handleUrl(e.url));
  return () => sub.remove();
}
