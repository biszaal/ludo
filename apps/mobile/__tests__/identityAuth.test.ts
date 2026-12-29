/**
 * Coming back after a break on a bad connection.
 *
 * An access token lasts an hour, so opening the app after any longer break has
 * to refresh the login before anything else. On 28 Dec 2026 that refresh timed
 * out for a player who had saved their account with Google 93 minutes earlier,
 * and 22 seconds later the same phone was signed in as a brand-new guest.
 *
 * These run the REAL Supabase auth library against a fake server, because the
 * bug lived in what the library reports and not in our own rules: a refresh it
 * could not send, and a login that does not exist, both came back as "no
 * session".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createIdentity, type Identity } from "../src/lib/identity";
import { createAuthDeps } from "../src/lib/identityAuth";

const STORAGE_KEY = "sb-test-auth-token";
const HOUR = 3_600;

type Reply = () => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const session = (userId: string, refreshToken: string, expiresAt: number) => ({
  access_token: `header.${btoa(JSON.stringify({ sub: userId, exp: expiresAt }))}.signature`,
  refresh_token: refreshToken,
  token_type: "bearer",
  expires_in: HOUR,
  expires_at: expiresAt,
  user: { id: userId, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
});

const nowSeconds = () => Math.floor(Date.now() / 1000);

const offline: Reply = () => Promise.reject(new TypeError("Network request failed"));
const timedOut: Reply = () => new Response("connection timed out", { status: 522 });
const refused: Reply = () =>
  json(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
const refreshed: Reply = () => json(200, session("the-player", "rt-2", nowSeconds() + HOUR));

/** One phone: its storage, its keychain and the server it talks to. */
function phone(opts: { stored?: boolean; keychain?: string | null; token: Reply; signup?: Reply }) {
  const storage = new Map<string, string>();
  if (opts.stored ?? true) {
    // Last opened days ago: the login is on the phone, its hour long gone.
    storage.set(STORAGE_KEY, JSON.stringify(session("the-player", "rt-1", nowSeconds() - 3 * 24 * HOUR)));
  }
  const server = {
    token: opts.token,
    signup: opts.signup ?? (() => json(200, session("a-new-guest", "rt-guest", nowSeconds() + HOUR))),
  };
  const sent = { token: 0, signup: 0 };
  const client: SupabaseClient = createClient("https://test.supabase.co", "key", {
    auth: {
      storage: {
        getItem: async (k: string) => storage.get(k) ?? null,
        setItem: async (k: string, v: string) => void storage.set(k, v),
        removeItem: async (k: string) => void storage.delete(k),
      },
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
    global: {
      fetch: async (input) => {
        const url = String(input);
        if (url.includes("/token")) return (sent.token++, server.token());
        if (url.includes("/signup")) return (sent.signup++, server.signup());
        throw new Error(`unexpected request: ${url}`);
      },
    },
  });
  const keychain = { token: opts.keychain === undefined ? "rt-1" : opts.keychain };
  const identity: Identity = createIdentity({
    ...createAuthDeps(client.auth, (cause) => Object.assign(new Error("Couldn't connect"), { cause })),
    readStash: async () => keychain.token,
    writeStash: async (t) => void (keychain.token = t),
    clearStash: async () => void (keychain.token = null),
  });
  return { client, identity, keychain, server, sent };
}

/** Ask who the player is, letting the library's own retries run their course. */
async function open(identity: Identity): Promise<{ userId: string } | { error: string }> {
  const asked = identity.ensureSignedIn().then(
    (userId) => ({ userId }),
    (e: Error) => ({ error: e.message }),
  );
  await vi.advanceTimersByTimeAsync(40_000);
  return asked;
}

let current: ReturnType<typeof phone> | null = null;
const onPhone = (opts: Parameters<typeof phone>[0]) => (current = phone(opts));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-28T14:13:00Z") });
});
afterEach(async () => {
  await current?.client.auth.stopAutoRefresh();
  current = null;
  vi.useRealTimers();
});

describe("opening the app days later", () => {
  it("is the same player when the connection is good", async () => {
    const p = onPhone({ token: refreshed });
    expect(await open(p.identity)).toEqual({ userId: "the-player" });
    expect(p.keychain.token).toBe("rt-2");
    expect(p.sent.signup).toBe(0);
  });

  it.each([
    ["the phone is offline", offline],
    ["the server times out", timedOut],
    ["the server is asked too often", () => json(429, { code: 429, error_code: "over_request_rate_limit", msg: "slow down" })],
    ["a login page answers instead of the server", () => new Response("<html>Sign in to Wi-Fi</html>", { status: 403 })],
  ] as [string, Reply][])("never swaps the player for a new guest when %s", async (_why, reply) => {
    const p = onPhone({ token: reply });
    expect(await open(p.identity)).toEqual({ error: "Couldn't connect" });
    expect(p.sent.signup).toBe(0);
    expect(p.keychain.token).toBe("rt-1");
  });

  it("is the same player again once the connection is back", async () => {
    const p = onPhone({ token: offline });
    await open(p.identity);
    p.server.token = refreshed;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await open(p.identity)).toEqual({ userId: "the-player" });
    expect(p.sent.signup).toBe(0);
  });

  it("keeps trying the keychain when the phone's storage was wiped and the server is out of reach", async () => {
    const p = onPhone({ stored: false, token: offline });
    expect(await open(p.identity)).toEqual({ error: "Couldn't connect" });
    expect(p.sent.signup).toBe(0);
    expect(p.keychain.token).toBe("rt-1");
  });
});

describe("a new guest is still made when there is no account to keep", () => {
  it("on a phone that never signed in", async () => {
    const p = onPhone({ stored: false, keychain: null, token: offline });
    expect(await open(p.identity)).toEqual({ userId: "a-new-guest" });
    expect(p.keychain.token).toBe("rt-guest");
  });

  it("when the server says the login no longer exists", async () => {
    const p = onPhone({ token: refused });
    expect(await open(p.identity)).toEqual({ userId: "a-new-guest" });
    expect(p.keychain.token).toBe("rt-guest");
  });
});
