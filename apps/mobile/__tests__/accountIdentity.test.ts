/**
 * What the Account screen and the "save your account" prompts are told about
 * the player. A saved player who opened the app offline used to read "You're
 * playing as a guest", which looks exactly like having been logged out.
 *
 * auth.ts reaches for native modules and most stores, so those are stubbed;
 * what runs is the real getIdentity.
 */

import { describe, expect, it, vi } from "vitest";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";

const h = vi.hoisted(() => ({ answer: {} as unknown }));

vi.mock("expo-linking", () => ({ createURL: vi.fn() }));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: vi.fn() }));
vi.mock("../src/lib/supabase", () => ({ getSupabase: () => ({ auth: { getSession: async () => h.answer } }) }));
vi.mock("../src/lib/identityClient", () => ({ forgetIdentity: vi.fn() }));
vi.mock("../src/lib/purchases", () => ({ syncPurchasesUser: vi.fn() }));
vi.mock("../src/net/api", () => ({ ensureSignedIn: vi.fn(), getProfiles: vi.fn(), deleteAccount: vi.fn() }));
vi.mock("../src/store/walletStore", () => ({ useWallet: {} }));
vi.mock("../src/store/entitlementsStore", () => ({ useEntitlements: {} }));
vi.mock("../src/store/spinStore", () => ({ useSpin: {} }));
vi.mock("../src/store/giftStore", () => ({ useGifts: {} }));
vi.mock("../src/store/profileStore", () => ({ useProfile: {} }));
vi.mock("../src/store/friendsStore", () => ({ useFriends: {} }));
vi.mock("../src/store/settingsStore", () => ({ useSettings: {} }));

import { getIdentity } from "../src/lib/auth";

const noSession = (error: unknown) => ({ data: { session: null }, error });

describe("who the Account screen says you are", () => {
  it("does not call a player a guest when their login could not be checked", async () => {
    h.answer = noSession(new AuthRetryableFetchError("Network request failed", 0));
    await expect(getIdentity()).rejects.toThrow("Network request failed");
  });

  it("is a guest when nobody has signed in on this phone", async () => {
    h.answer = noSession(null);
    expect(await getIdentity()).toEqual({ userId: null, isGuest: true, email: null });
  });

  it("is a guest once the server says the login is gone", async () => {
    h.answer = noSession(new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found"));
    expect(await getIdentity()).toEqual({ userId: null, isGuest: true, email: null });
  });

  it("is a saved account when a Google or Apple login is linked", async () => {
    h.answer = {
      data: { session: { user: { id: "u1", email: null, identities: [{ provider: "apple" }] } } },
      error: null,
    };
    expect(await getIdentity()).toEqual({ userId: "u1", isGuest: false, email: null });
  });
});
