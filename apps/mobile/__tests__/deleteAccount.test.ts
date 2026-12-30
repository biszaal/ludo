/**
 * What the app says after "Delete account".
 *
 * The screen used to throw the result away, so a deletion that failed looked like one
 * that worked. The other half is the answer that gets lost on the way back: the account
 * is gone, the call "failed", and trying again can never succeed. Only the server's own
 * "no such user" may count as gone: this phone's login is wiped on it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const quiet = () => ({ getState: () => new Proxy({}, { get: () => vi.fn(async () => {}) }), setState: vi.fn() });
  return {
    quiet,
    remove: vi.fn(async () => {}),
    getUser: vi.fn(async (): Promise<unknown> => ({ data: { user: { id: "me" } }, error: null })),
    signInAnonymously: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    forget: vi.fn(async () => {}),
    clearHistory: vi.fn(),
  };
});

vi.mock("expo-linking", () => ({ createURL: vi.fn() }));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: vi.fn() }));
vi.mock("../src/lib/storage", () => ({ kvStorage: () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }) }));
vi.mock("../src/lib/supabase", () => ({
  getSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "me" } } }, error: null }),
      getUser: h.getUser,
      signOut: h.signOut,
      signInAnonymously: h.signInAnonymously,
    },
  }),
}));
vi.mock("../src/lib/identityClient", () => ({ forgetIdentity: h.forget }));
vi.mock("../src/lib/purchases", () => ({ syncPurchasesUser: vi.fn(async () => {}) }));
vi.mock("../src/net/api", () => ({ ensureSignedIn: vi.fn(), getProfiles: vi.fn(async () => []), deleteAccount: h.remove }));
vi.mock("../src/store/walletStore", () => ({ useWallet: h.quiet() }));
vi.mock("../src/store/entitlementsStore", () => ({ useEntitlements: h.quiet() }));
vi.mock("../src/store/spinStore", () => ({ useSpin: h.quiet() }));
vi.mock("../src/store/giftStore", () => ({ useGifts: h.quiet() }));
vi.mock("../src/store/friendsStore", () => ({ useFriends: h.quiet() }));
vi.mock("../src/store/settingsStore", () => ({ useSettings: h.quiet() }));
vi.mock("../src/store/statsStore", () => ({ useStats: { getState: () => ({ reset: h.clearHistory }) } }));
vi.mock("../src/store/profileStore", () => ({ useProfile: h.quiet() }));

import { deleteAccount } from "../src/lib/auth";

const keptTheLogin = () => {
  expect(h.signOut).not.toHaveBeenCalled();
  expect(h.forget).not.toHaveBeenCalled();
  expect(h.signInAnonymously).not.toHaveBeenCalled();
  expect(h.clearHistory).not.toHaveBeenCalled();
};

beforeEach(() => vi.clearAllMocks());

describe("deleting the account", () => {
  it("leaves a new guest behind when it works", async () => {
    expect((await deleteAccount()).ok).toBe(true);
    expect(h.getUser).not.toHaveBeenCalled();
    expect(h.forget).toHaveBeenCalledOnce();
    expect(h.signInAnonymously).toHaveBeenCalledOnce();
  });

  // Left behind, it made the next guest somebody who had played for months, and Home asked
  // them to save their progress a second after they deleted it.
  it("takes the games played on this phone with it", async () => {
    await deleteAccount();
    expect(h.clearHistory).toHaveBeenCalledOnce();
  });

  it("says so when the server refuses, and changes nothing here", async () => {
    h.remove.mockRejectedValueOnce(new Error("Could not delete your account. Please try again."));
    const res = await deleteAccount();
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toBeTruthy();
    keptTheLogin();
  });

  it("changes nothing when there is no connection at all", async () => {
    h.remove.mockRejectedValueOnce(new Error("timeout"));
    h.getUser.mockRejectedValueOnce(new TypeError("Network request failed"));
    expect((await deleteAccount()).ok).toBe(false);
    keptTheLogin();
  });

  it.each([{ name: "AuthRetryableFetchError", status: 0 }, { code: "bad_jwt", status: 403 }, { code: "session_not_found", status: 403 }])(
    "doesn't take %o for a deleted account",
    async (error) => {
      h.remove.mockRejectedValueOnce(new Error("timeout"));
      h.getUser.mockResolvedValueOnce({ data: { user: null }, error });
      expect((await deleteAccount()).ok).toBe(false);
      keptTheLogin();
    },
  );

  it("counts as done when only the answer was lost", async () => {
    h.remove.mockRejectedValueOnce(new Error("timeout"));
    h.getUser.mockResolvedValueOnce({ data: { user: null }, error: { code: "user_not_found", status: 403 } });
    expect((await deleteAccount()).ok).toBe(true);
    expect(h.forget).toHaveBeenCalledOnce();
    expect(h.signInAnonymously).toHaveBeenCalledOnce();
  });
});
