/**
 * The face a new player starts with: one of the free ones at random. It was
 * Leo for everyone, and 4 in 5 players never changed it, so most tables were a
 * row of the same boy.
 *
 * A player is new on a fresh install, and again when they sign out or delete
 * their account and carry on as a guest. Nobody who already has a face may
 * have it changed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const quiet = () => ({ getState: () => new Proxy({}, { get: () => vi.fn(async () => {}) }), setState: vi.fn() });
  return { quiet, saved: new Map<string, string>(), userId: "account" };
});

vi.mock("expo-linking", () => ({ createURL: vi.fn() }));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: vi.fn() }));
vi.mock("../src/lib/storage", () => ({
  kvStorage: () => ({
    getItem: (k: string) => h.saved.get(k) ?? null,
    setItem: (k: string, v: string) => void h.saved.set(k, v),
    removeItem: (k: string) => void h.saved.delete(k),
  }),
}));
vi.mock("../src/lib/supabase", () => ({
  getSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: h.userId } } }, error: null }),
      signOut: async () => ({ error: null }),
      signInAnonymously: async () => ((h.userId = "new-guest"), { error: null }),
    },
  }),
}));
vi.mock("../src/lib/identityClient", () => ({ forgetIdentity: vi.fn(async () => {}) }));
vi.mock("../src/lib/purchases", () => ({ syncPurchasesUser: vi.fn(async () => {}) }));
// The new guest has no profile on the server yet.
vi.mock("../src/net/api", () => ({ ensureSignedIn: vi.fn(), getProfiles: vi.fn(async () => []), deleteAccount: vi.fn(async () => {}) }));
vi.mock("../src/store/walletStore", () => ({ useWallet: h.quiet() }));
vi.mock("../src/store/entitlementsStore", () => ({ useEntitlements: h.quiet() }));
vi.mock("../src/store/spinStore", () => ({ useSpin: h.quiet() }));
vi.mock("../src/store/giftStore", () => ({ useGifts: h.quiet() }));
vi.mock("../src/store/friendsStore", () => ({ useFriends: h.quiet() }));
vi.mock("../src/store/settingsStore", () => ({ useSettings: h.quiet() }));

import { FREE_AVATARS, randomFreeAvatar } from "../src/render/avatars";

/** The app opened from cold, with `random` deciding every roll of the dice. */
async function launch(random: number) {
  vi.spyOn(Math, "random").mockReturnValue(random);
  vi.resetModules();
  const { useProfile } = await import("../src/store/profileStore");
  const auth = await import("../src/lib/auth");
  return { face: () => useProfile.getState().avatarId, wear: useProfile.getState().setAvatar, auth };
}

beforeEach(() => {
  vi.restoreAllMocks();
  h.saved.clear();
  h.userId = "account";
});

describe("the face a new player starts with", () => {
  it("can be any of the free ones, each as likely", () => {
    const seen = FREE_AVATARS.map((_, i) => randomFreeAvatar(() => (i + 0.5) / FREE_AVATARS.length));
    expect(seen).toEqual([...FREE_AVATARS]);
    expect(randomFreeAvatar(() => 0)).toBe(FREE_AVATARS[0]);
    expect(randomFreeAvatar(() => 0.999999)).toBe(FREE_AVATARS.at(-1));
  });

  it("is picked on a fresh install and kept from then on", async () => {
    const first = await launch(0.3);
    expect(first.face()).toBe("ribbit");
    // Anything the intro saves writes the whole profile, the face with it.
    first.wear(first.face());
    expect((await launch(0.9)).face()).toBe("ribbit");
  });

  it("never touches a player who already has a profile", async () => {
    for (const avatarId of ["orbit-moss", "leo", "regis"]) {
      h.saved.set("ludo-profile", JSON.stringify({ version: 5, state: { displayName: "Asha", guestName: "guest123456", avatarId } }));
      expect((await launch(0.3)).face()).toBe(avatarId);
    }
  });

  it("is picked again for the guest who follows a sign-out or a deleted account", async () => {
    const app = await launch(0.3);
    app.wear("regis");
    await app.auth.signOutToGuest();
    expect(app.face()).toBe("ribbit");

    app.wear("regis");
    await app.auth.deleteAccount();
    expect(app.face()).toBe("ribbit");
  });
});
