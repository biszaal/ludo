/**
 * Who the player IS, and how that survives.
 *
 * Play is guest-first: the account is an anonymous auth user, and every coin,
 * gem, cosmetic and streak hangs off its id. That makes this module the most
 * consequential code in the app — get it wrong and a player loses everything
 * they bought, with no error anywhere.
 *
 * Two production failures shaped it, both of them silent:
 *
 *   Duplicate guests. `ensureSignedIn` used to be "no session? sign in", with
 *   nothing serialising the callers. Startup fires many at once (App.tsx's
 *   RevenueCat attach, the friends/presence/profile syncs, each store's
 *   refresh), so a session-less launch called signInAnonymously() four or five
 *   times CONCURRENTLY and the server duly created four or five users. One
 *   session won AsyncStorage; the others kept serving requests from callers
 *   holding their tokens, so real writes — including a paid quick-match stake —
 *   landed on accounts nobody would ever see again. The single-flight promise
 *   below is what makes "sign me in" mean one identity.
 *
 *   Lost guests. The session lived only in AsyncStorage, which a reinstall (or
 *   a build with a fresh container) wipes. The app then minted a NEW guest and
 *   looked like a first launch — fresh coins, no cosmetics, streak back to day
 *   one — while the real account sat intact and unreachable on the server. So
 *   the refresh token is mirrored into the keychain, which on iOS outlives
 *   deleting the app: a wiped device recovers the SAME user instead of becoming
 *   a stranger. (Android clears its keystore entry on uninstall, so there it
 *   only covers the fresh-container case. Saving a real account is still the
 *   only complete answer, and lib/auth.ts is where that happens.)
 *
 *   Swapped players. A login has to be refreshed after an hour, so anyone coming
 *   back after a break needs the network once before they are themselves again.
 *   When that failed, the app signed them in as a new guest AND wrote the new
 *   guest over the keychain token, so the real account could not come back on
 *   its own. Players called it "logged out after a few days". Hence the rule: a
 *   guest is created only when there is no account on this phone, or the server
 *   has said that account's login is gone. "Couldn't ask" is an error to retry.
 *
 *   Cut-off sign-ins. Applying an OTA update restarts the app, and a fresh
 *   install finds one waiting almost every time. A restart between the server
 *   creating the guest and the phone saving it lost that guest, and the
 *   restarted app created another. So every attempt holds the restart
 *   (lib/updateSafety.ts) until the account is saved or the attempt has failed.
 *
 * Everything is injected so the matrix is testable in Node — no native keychain,
 * no network. See __tests__/identity.test.ts.
 */

import { holdUpdates } from "./updateSafety";

/** A session reduced to the two things identity actually needs. */
export interface IdentitySession {
  userId: string;
  refreshToken: string;
}

export interface IdentityDeps {
  /** The live session, or null when there is none. Throws when there is one but
   *  it could not be refreshed: null here is what permits a new guest. */
  getSession: () => Promise<IdentitySession | null>;
  /** Trade a stashed refresh token for a session; null if the server refuses it.
   *  Throws when the server could not be asked. */
  refreshSession: (refreshToken: string) => Promise<IdentitySession | null>;
  /** Create a brand-new anonymous user. Throws if it cannot. */
  signInAnonymously: () => Promise<IdentitySession>;
  readStash: () => Promise<string | null>;
  writeStash: (refreshToken: string) => Promise<void>;
  clearStash: () => Promise<void>;
  /** The clock, for the backoff. Defaults to Date.now. */
  now?: () => number;
}

/** First wait after a failed sign-in, doubling per failure up to the cap. */
const BACKOFF_FIRST_MS = 1_000;
const BACKOFF_MAX_MS = 8_000;

export interface Identity {
  /** The current user id, recovering or creating one as needed. Concurrent
   *  callers share a single attempt and therefore a single identity. */
  ensureSignedIn: () => Promise<string>;
  /** Keep the keychain copy current — call on every token rotation. */
  rememberSession: (session: IdentitySession | null) => Promise<void>;
  /** Drop the recovery token so the next sign-in starts a genuinely new guest.
   *  Only for a deliberate sign-out or account deletion. */
  forgetIdentity: () => Promise<void>;
  /** Does the keychain hold an earlier account's recovery token? A failed read
   *  answers true: unknown must not be mistaken for "brand new". */
  hasRecoveryToken: () => Promise<boolean>;
}

export function createIdentity(deps: IdentityDeps): Identity {
  // The whole point of the single-flight: one in-flight attempt, shared. It is
  // cleared on settle (including rejection) so an offline launch retries rather
  // than caching the failure for the life of the process.
  let inFlight: Promise<string> | null = null;
  const now = deps.now ?? Date.now;
  // Backoff after a failure. Offline, the heartbeat, the presence poll and every
  // store refresh each asked for a session, and each one sent its own sign-in
  // request (and its own error report). Inside the window they share the last
  // failure; the first caller after it tries the network again. Short and
  // capped, so a player whose connection comes back waits seconds, not minutes.
  let failures = 0;
  let retryAt = 0;
  let lastError: unknown = null;

  const remember = async (session: IdentitySession | null): Promise<void> => {
    if (!session?.refreshToken) return;
    try {
      await deps.writeStash(session.refreshToken);
    } catch {
      // A keychain write failing costs durability, never the session in hand.
    }
  };

  const attempt = async (): Promise<string> => {
    const live = await deps.getSession();
    if (live) {
      await remember(live);
      return live.userId;
    }

    // No session on disk. Before writing this player off as new, ask the
    // keychain — after a reinstall this is the only thread back to their stuff.
    let stashed: string | null = null;
    try {
      stashed = await deps.readStash();
    } catch {
      stashed = null;
    }
    if (stashed) {
      // A throw leaves here on purpose. It means the server could not be asked,
      // and going on would replace a player who can still be recovered. Local
      // games need no account, so waiting costs only the online screens, which
      // could not work without a connection anyway.
      const recovered = await deps.refreshSession(stashed);
      if (recovered) {
        await remember(recovered);
        return recovered.userId;
      }
    }

    const created = await deps.signInAnonymously();
    await remember(created);
    return created.userId;
  };

  return {
    ensureSignedIn: () => {
      if (inFlight) return inFlight;
      if (failures > 0 && now() < retryAt) return Promise.reject(lastError);
      const releaseUpdates = holdUpdates();
      const run = attempt()
        .then(
          (userId) => {
            failures = 0;
            lastError = null;
            return userId;
          },
          (error: unknown) => {
            failures += 1;
            retryAt = now() + Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** (failures - 1));
            lastError = error;
            throw error;
          },
        )
        .finally(() => {
          releaseUpdates();
          if (inFlight === run) inFlight = null;
        });
      inFlight = run;
      return run;
    },

    rememberSession: remember,

    hasRecoveryToken: async () => {
      try {
        return (await deps.readStash()) !== null;
      } catch {
        return true;
      }
    },

    forgetIdentity: async () => {
      inFlight = null;
      failures = 0;
      try {
        await deps.clearStash();
      } catch {
        // Nothing to do — worst case the old token outlives the sign-out.
      }
    },
  };
}
