/**
 * Guest identity: the one thing a player can never be allowed to lose.
 *
 * Every coin, gem, cosmetic and streak is keyed to an anonymous auth user whose
 * only proof of ownership lives on the device. Two failures were observed in
 * production and are pinned here:
 *
 *  1. A session-less cold start called signInAnonymously() once per concurrent
 *     caller — App.tsx, the friends/presence/profile syncs and each store's
 *     refresh all race — minting 4-5 auth users in the same second. One session
 *     won storage; the rest became orphans that still took real writes (one paid
 *     a 100-coin quick-match stake and was then abandoned).
 *  2. Losing AsyncStorage (reinstall, or a new build's fresh container) silently
 *     minted a BRAND-NEW guest, so the player came back to zero cosmetics and a
 *     reset streak while their real account sat intact on the server.
 */

import { describe, it, expect, vi } from "vitest";
import { createIdentity, type IdentityDeps } from "../src/lib/identity";
import { canApplyUpdate, updatesHeld } from "../src/lib/updateSafety";

/** A deps set with no session and an empty keychain, unless overridden. */
function deps(over: Partial<IdentityDeps> = {}) {
  let stash: string | null = null;
  const base: IdentityDeps = {
    getSession: vi.fn(async () => null),
    refreshSession: vi.fn(async () => null),
    signInAnonymously: vi.fn(async () => ({ userId: "new-guest", refreshToken: "rt-new" })),
    readStash: vi.fn(async () => stash),
    writeStash: vi.fn(async (t: string) => {
      stash = t;
    }),
    clearStash: vi.fn(async () => {
      stash = null;
    }),
    ...over,
  };
  return base;
}

describe("ensureSignedIn", () => {
  it("creates exactly one guest when callers race on a session-less start", async () => {
    const d = deps();
    const { ensureSignedIn } = createIdentity(d);

    const ids = await Promise.all([
      ensureSignedIn(),
      ensureSignedIn(),
      ensureSignedIn(),
      ensureSignedIn(),
      ensureSignedIn(),
    ]);

    expect(d.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(new Set(ids)).toEqual(new Set(["new-guest"]));
  });

  it("returns the live session without minting anything", async () => {
    const d = deps({
      getSession: vi.fn(async () => ({ userId: "me", refreshToken: "rt-live" })),
    });
    const { ensureSignedIn } = createIdentity(d);

    expect(await ensureSignedIn()).toBe("me");
    expect(d.signInAnonymously).not.toHaveBeenCalled();
    // Every session seen keeps the keychain copy current, so the token that
    // survives an uninstall is the one the server still accepts.
    expect(d.writeStash).toHaveBeenCalledWith("rt-live");
  });

  it("recovers the SAME account from the keychain after storage is wiped", async () => {
    const d = deps({
      readStash: vi.fn(async () => "rt-stashed"),
      refreshSession: vi.fn(async () => ({ userId: "me", refreshToken: "rt-rotated" })),
    });
    const { ensureSignedIn } = createIdentity(d);

    expect(await ensureSignedIn()).toBe("me");
    expect(d.refreshSession).toHaveBeenCalledWith("rt-stashed");
    expect(d.signInAnonymously).not.toHaveBeenCalled();
    // The rotated token replaces the spent one, or the next wipe can't recover.
    expect(d.writeStash).toHaveBeenCalledWith("rt-rotated");
  });

  it("falls back to a new guest when the stashed token is dead", async () => {
    const d = deps({
      readStash: vi.fn(async () => "rt-revoked"),
      refreshSession: vi.fn(async () => null),
    });
    const { ensureSignedIn } = createIdentity(d);

    expect(await ensureSignedIn()).toBe("new-guest");
    expect(d.writeStash).toHaveBeenCalledWith("rt-new");
  });

  it("a guest the server has swept comes back as a clean new guest, not a wedge", async () => {
    // Mechanically the same as the dead-token case above, and named separately
    // because it now documents a deliberate SERVER behaviour rather than an
    // accident: 0054 deletes guest accounts idle for 90 days, so a returning
    // player's session and stashed refresh token are both revoked server-side.
    //
    // This is why the sweep needs no client change. The ladder ends in
    // signInAnonymously, and remember() overwrites the dead token — so the
    // player lands on a fresh guest with the default wallet on the very next
    // API call, which is the intended product outcome for someone who
    // abandoned an empty guest account for three months.
    const d = deps({
      getSession: vi.fn(async () => null), // refresh failed inside getSession
      readStash: vi.fn(async () => "rt-swept"),
      refreshSession: vi.fn(async () => null), // the auth user no longer exists
    });
    const { ensureSignedIn } = createIdentity(d);

    expect(await ensureSignedIn()).toBe("new-guest");
    expect(d.writeStash).toHaveBeenCalledWith("rt-new");
  });

  it("does not wedge: a failed attempt is retried once its short backoff has passed", async () => {
    let clock = 1_000;
    const signInAnonymously = vi
      .fn<IdentityDeps["signInAnonymously"]>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ userId: "new-guest", refreshToken: "rt-new" });
    const d = deps({ signInAnonymously, now: () => clock });
    const { ensureSignedIn } = createIdentity(d);

    await expect(ensureSignedIn()).rejects.toThrow("offline");
    clock += 1_000;
    expect(await ensureSignedIn()).toBe("new-guest");
  });

  it("backs off on a dead network: callers inside the window share the last failure without a request", async () => {
    // The friends heartbeat, presence poll and every store refresh all ask for
    // a session. Offline, each one used to send its own sign-in request.
    let clock = 1_000;
    const signInAnonymously = vi.fn<IdentityDeps["signInAnonymously"]>().mockRejectedValue(new Error("offline"));
    const d = deps({ signInAnonymously, now: () => clock });
    const { ensureSignedIn } = createIdentity(d);

    await expect(ensureSignedIn()).rejects.toThrow("offline");
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    expect(signInAnonymously).toHaveBeenCalledTimes(1);

    // 1 s, then 2 s, 4 s, and never more than 8 s between attempts.
    clock += 1_000;
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    expect(signInAnonymously).toHaveBeenCalledTimes(2);
    clock += 1_999;
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    expect(signInAnonymously).toHaveBeenCalledTimes(2);
    clock += 1;
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    expect(signInAnonymously).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 6; i++) {
      clock += 8_000;
      await expect(ensureSignedIn()).rejects.toThrow("offline");
    }
    expect(signInAnonymously).toHaveBeenCalledTimes(9);
  });

  it("a success clears the backoff", async () => {
    let clock = 1_000;
    const signInAnonymously = vi
      .fn<IdentityDeps["signInAnonymously"]>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ userId: "new-guest", refreshToken: "rt-new" });
    let session: { userId: string; refreshToken: string } | null = null;
    const d = deps({ signInAnonymously, now: () => clock, getSession: vi.fn(async () => session) });
    const { ensureSignedIn } = createIdentity(d);

    await expect(ensureSignedIn()).rejects.toThrow("offline");
    clock += 1_000;
    expect(await ensureSignedIn()).toBe("new-guest");
    session = null;
    signInAnonymously.mockRejectedValueOnce(new Error("offline again"));
    await expect(ensureSignedIn()).rejects.toThrow("offline again");
    clock += 1_000;
    expect(await ensureSignedIn()).toBe("new-guest");
  });

  it("forgetting an identity clears the keychain so it cannot be recovered", async () => {
    const d = deps({ readStash: vi.fn(async () => "rt-old") });
    const { forgetIdentity, ensureSignedIn } = createIdentity(d);

    await forgetIdentity();
    expect(d.clearStash).toHaveBeenCalled();
    // A deliberate sign-out must land on a fresh guest, not resurrect the old one.
    expect(await ensureSignedIn()).toBe("new-guest");
  });
});

describe("hasRecoveryToken", () => {
  it("is false on a phone that never signed in", async () => {
    expect(await createIdentity(deps()).hasRecoveryToken()).toBe(false);
  });

  it("is true once an account has been remembered", async () => {
    const identity = createIdentity(deps());
    await identity.ensureSignedIn();
    expect(await identity.hasRecoveryToken()).toBe(true);
  });

  it("treats an unreadable keychain as holding one, so unknown never reads as brand new", async () => {
    const d = deps({ readStash: vi.fn(async () => Promise.reject(new Error("locked"))) });
    expect(await createIdentity(d).hasRecoveryToken()).toBe(true);
  });
});

/**
 * A fresh install almost always finds a newer update at launch, and applying it
 * restarts the app. When that landed while the first sign-in was still waiting
 * for its reply, the server had made the account and the phone never saved it,
 * so the restarted app made a second one. 28 of 215 installs with an update
 * waiting ended up with two guests; none of 765 without one did.
 */
describe("an update restart and a sign-in", () => {
  /** On Home with no game: the only place an update may restart the app. */
  const mayRestart = () =>
    canApplyUpdate({ inOnlineGame: false, inLocalGame: false, screens: ["home"], held: updatesHeld() });

  it("does not restart the app until the new guest is saved on the phone", async () => {
    let reply!: (session: { userId: string; refreshToken: string }) => void;
    let saved!: () => void;
    const { ensureSignedIn } = createIdentity(
      deps({
        signInAnonymously: vi.fn(() => new Promise<{ userId: string; refreshToken: string }>((r) => (reply = r))),
        writeStash: vi.fn(() => new Promise<void>((r) => (saved = r))),
      }),
    );

    const signingIn = ensureSignedIn();
    expect(mayRestart()).toBe(false);

    await vi.waitFor(() => expect(reply).toBeDefined());
    reply({ userId: "new-guest", refreshToken: "rt-new" });
    await vi.waitFor(() => expect(saved).toBeDefined());
    expect(mayRestart()).toBe(false);

    saved();
    await signingIn;
    expect(mayRestart()).toBe(true);
  });

  it("allows the restart again after a sign-in that failed", async () => {
    const { ensureSignedIn } = createIdentity(
      deps({ signInAnonymously: vi.fn(async () => Promise.reject(new Error("offline"))) }),
    );

    const signingIn = ensureSignedIn();
    expect(mayRestart()).toBe(false);

    await expect(signingIn).rejects.toThrow("offline");
    expect(mayRestart()).toBe(true);
    // Refused by the backoff: nothing is running, so nothing may be held.
    await expect(ensureSignedIn()).rejects.toThrow("offline");
    expect(mayRestart()).toBe(true);
  });
});
