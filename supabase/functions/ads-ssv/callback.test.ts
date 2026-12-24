/**
 * The gate between an ad somebody watched and currency in a wallet.
 *
 * Google signs these callbacks for every AdMob publisher with the same keys, so
 * a valid signature says "an ad was watched somewhere", not "an ad was watched
 * in Ludo". The ad unit, which is inside the signed part, is what says that.
 *
 * Runs the real handler end to end: a real P-256 signature, with only the key
 * server and the database stubbed.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleCallback } from "./callback.ts";

const OURS = "1737153841";
const SOMEONE_ELSES = "5224354917";
const REWARD = "11111111-2222-4333-8444-555555555555";

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const spki = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey))));

/** WebCrypto's raw r||s as the ASN.1 DER that AdMob sends. */
function toDer(raw: Uint8Array): Uint8Array {
  const int = (b: Uint8Array) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    const v = b[i]! & 0x80 ? new Uint8Array([0, ...b.slice(i)]) : b.slice(i);
    return new Uint8Array([0x02, v.length, ...v]);
  };
  const body = new Uint8Array([...int(raw.slice(0, 32)), ...int(raw.slice(32))]);
  return new Uint8Array([0x30, body.length, ...body]);
}

async function signed(params: Record<string, string>): Promise<Request> {
  const query = new URLSearchParams(params).toString();
  const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(query)));
  const signature = btoa(String.fromCharCode(...toDer(raw))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return new Request(`https://example.supabase.co/functions/v1/ads-ssv?${query}&signature=${signature}&key_id=7`);
}

const callback = (over: Record<string, string> = {}) =>
  signed({ ad_network: "5450213213286189855", ad_unit: OURS, custom_data: REWARD, reward_amount: "1", transaction_id: "abc123", user_id: "player", ...over });

/** Runs `req` with the network stubbed; returns the reply and what reached the database. */
async function run(req: Request, settle: { status: number; body: unknown } = { status: 200, body: "ok" }) {
  const db: { path: string; body: unknown }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input, init);
    const url = new URL(r.url);
    if (url.hostname === "www.gstatic.com") return Response.json({ keys: [{ keyId: 7, pem: "", base64: spki }] });
    const text = await r.text();
    db.push({ path: `${r.method} ${url.pathname}`, body: text ? JSON.parse(text) : null });
    return Response.json(settle.body, { status: settle.status });
  }) as typeof fetch;
  try {
    const res = await handleCallback(req);
    return { status: res.status, text: await res.text(), db };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const quiet = { sanitizeResources: false, sanitizeOps: false };

Deno.test({ name: "a watched ad from one of our units is settled in the database", ...quiet, fn: async () => {
  for (const unit of [OURS, "8358402519"]) {
    const r = await run(await callback({ ad_unit: unit }));
    assertEquals([r.status, r.text], [200, "ok"]);
    assertEquals(r.db, [{ path: "POST /rest/v1/rpc/ad_reward_settle", body: { p_reward: REWARD, p_txn: "abc123", p_user: "player" } }]);
  }
} });

Deno.test({ name: "a validly signed callback from another publisher's ad unit pays nothing", ...quiet, fn: async () => {
  for (const unit of [SOMEONE_ELSES, "", `x${OURS}`]) {
    const r = await run(await callback({ ad_unit: unit }));
    assertEquals([r.status, r.text], [200, "unknown ad unit"]);
    assertEquals(r.db, [], "it must be refused before the database is touched");
  }
} });

Deno.test({ name: "the ad unit is read from the signed part only", ...quiet, fn: async () => {
  // Appended after the signature, where Google did not sign it.
  const honest = await callback({ ad_unit: SOMEONE_ELSES });
  const r = await run(new Request(`${honest.url}&ad_unit=${OURS}`));
  assertEquals(r.text, "unknown ad unit");
  assertEquals(r.db, []);
  // And moved in front of the signed one, which breaks the signature.
  const [base, query] = honest.url.split("?");
  const moved = await run(new Request(`${base}?ad_unit=${OURS}&${query}`));
  assertEquals(moved.text, "bad signature");
  assertEquals(moved.db, []);
} });

Deno.test({ name: "every value acted on comes from the signed part", ...quiet, fn: async () => {
  // Google's own test callback has no custom_data. Adding one afterwards must
  // not turn it into a reward.
  const bare = await signed({ ad_unit: OURS, transaction_id: "t" });
  const r = await run(new Request(`${bare.url}&custom_data=${REWARD}`));
  assertEquals(r.text, "ok (no reward payload)");
  assertEquals(r.db, []);
} });

Deno.test({ name: "unsigned and tampered callbacks pay nothing", ...quiet, fn: async () => {
  const unsigned = await run(new Request(`https://example.supabase.co/functions/v1/ads-ssv?ad_unit=${OURS}&custom_data=${REWARD}&transaction_id=t`));
  assertEquals([unsigned.text, unsigned.db.length], ["no signature", 0]);
  const good = await callback();
  const tampered = await run(new Request(good.url.replace("abc123", "abc124")));
  assertEquals([tampered.text, tampered.db.length], ["bad signature", 0]);
} });

Deno.test({ name: "AdMob's test button is still acknowledged", ...quiet, fn: async () => {
  const r = await run(await signed({ ad_unit: "1234567890", transaction_id: "123456789", user_id: "1234567890" }));
  assertEquals([r.status, r.text, r.db.length], [200, "ok (no reward payload)", 0]);
} });

Deno.test({ name: "a database failure asks Google to retry, without leaking why", ...quiet, fn: async () => {
  const r = await run(await callback(), { status: 500, body: { message: 'relation "ad_rewards" is on fire', code: "XX000" } });
  assertEquals([r.status, r.text], [500, "try again"]);
} });

Deno.test({ name: "a reward id that is not one of ours is settled, not retried", ...quiet, fn: async () => {
  const r = await run(await callback({ custom_data: "nonsense" }), { status: 400, body: { message: "invalid input syntax for type uuid", code: "22P02" } });
  assertEquals([r.status, r.text], [200, "unknown reward"]);
} });
