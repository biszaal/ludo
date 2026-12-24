/**
 * AdMob rewarded-ad server-side verification (SSV).
 *
 * This is the ONLY thing that credits coins for a rewarded ad. The client never
 * grants anything: it asks the `game` function for an intent (a pending
 * ad_rewards row with the amount frozen server-side), shows the ad with that
 * row's id as SSV customData, and then polls. Google calls this endpoint
 * directly with a signed payload; we verify the signature and credit.
 *
 * That indirection is what makes the coins un-mintable — which matters because
 * they're staked against other players and will later be purchasable.
 *
 * Needs migration 0100 (ad_reward_settle).
 *
 * Deployed WITHOUT jwt verification (Google calls it unauthenticated). The
 * ECDSA signature is the authentication.
 *
 *   supabase functions deploy ads-ssv --no-verify-jwt
 *
 * Reference: https://developers.google.com/admob/android/ssv
 */

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Canonical host: the bare gstatic.com in Google's docs 301s to www, and
// relying on redirect-following for a security-critical key fetch is a needless
// dependency on fetch policy.
const KEY_SERVER = "https://www.gstatic.com/admob/reward/verifier-keys.json";

/**
 * Our rewarded ad units (the number after the last `/` of the unit id).
 *
 * Google signs every publisher's callbacks with the same keys, and a publisher
 * points their unit at any URL they like. So the signature alone proves only
 * that somebody, somewhere, watched an ad: a stranger could aim a unit of their
 * own at this endpoint, "watch" it with one of their own pending rewards as the
 * custom data, and be paid by us.
 *
 * MUST match `rewarded` in apps/mobile/src/lib/ads/units.ts; a unit missing here
 * stops paying players. scripts/tests/adUnits.test.mjs compares the two. When a
 * unit is replaced, keep the old one until the builds that use it are gone.
 */
export const REWARDED_UNITS: ReadonlySet<string> = new Set([
  "1737153841", // iOS
  "8358402519", // Android
]);

interface VerifierKey {
  keyId: number;
  pem: string;
  base64: string;
}

let keyCache: { fetchedAt: number; keys: VerifierKey[] } | null = null;
const KEY_TTL_MS = 24 * 60 * 60 * 1000;

/** Floor between forced refetches, so an unsigned flood of unknown key ids
 *  can't turn every request into a round trip to gstatic. */
const KEY_REFETCH_MIN_MS = 5 * 60 * 1000;

async function fetchVerifierKeys(): Promise<VerifierKey[]> {
  const res = await fetch(KEY_SERVER);
  if (!res.ok) throw new Error(`verifier keys ${res.status}`);
  const body = (await res.json()) as { keys: VerifierKey[] };
  keyCache = { fetchedAt: Date.now(), keys: body.keys ?? [] };
  return keyCache.keys;
}

async function verifierKeys(): Promise<VerifierKey[]> {
  if (keyCache && Date.now() - keyCache.fetchedAt < KEY_TTL_MS) return keyCache.keys;
  return await fetchVerifierKeys();
}

/**
 * The key for one `key_id`, refetching once if the cache has never seen it.
 *
 * Google rotates these. Without the refetch, the first callback signed by a new
 * key finds a cache that predates it, is rejected, and — because a rejection
 * returns 200 by design so Google stops retrying — the reward is lost rather
 * than delayed. Every callback then fails the same way until the 24h TTL lapses,
 * silently, for a whole day.
 *
 * The refetch is floored so this can't be used as a fetch amplifier: an unknown
 * id inside the floor window is simply unknown.
 */
async function verifierKey(keyId: string): Promise<VerifierKey | null> {
  const find = (keys: VerifierKey[]) => keys.find((k) => String(k.keyId) === String(keyId)) ?? null;

  const cached = find(await verifierKeys());
  if (cached) return cached;

  const age = keyCache ? Date.now() - keyCache.fetchedAt : Infinity;
  if (age < KEY_REFETCH_MIN_MS) return null;

  console.warn("ssv: unknown key_id, refetching verifier keys", keyId);
  return find(await fetchVerifierKeys());
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * AdMob signs with ASN.1 DER (`SEQUENCE { INTEGER r, INTEGER s }`) but WebCrypto
 * expects the raw r‖s pair, 32 bytes each for P-256. DER integers are signed,
 * so they carry a leading 0x00 when the high bit is set and may be short when
 * the value has leading zero bytes — both have to be normalised to exactly 32.
 */
function derToRaw(der: Uint8Array): Uint8Array {
  let i = 0;
  if (der[i++] !== 0x30) throw new Error("bad DER: no SEQUENCE");
  // Length byte(s) — skip the long-form count if present.
  if (der[i] & 0x80) i += 1 + (der[i] & 0x7f);
  else i += 1;

  const readInt = (): Uint8Array => {
    if (der[i++] !== 0x02) throw new Error("bad DER: no INTEGER");
    const len = der[i++];
    let bytes = der.slice(i, i + len);
    i += len;
    // Strip sign padding, then left-pad to 32.
    while (bytes.length > 32 && bytes[0] === 0x00) bytes = bytes.slice(1);
    if (bytes.length > 32) throw new Error("bad DER: integer too long");
    const padded = new Uint8Array(32);
    padded.set(bytes, 32 - bytes.length);
    return padded;
  };

  const r = readInt();
  const s = readInt();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

/**
 * Google signs the query string up to (but excluding) `&signature=`. Order and
 * encoding must be preserved exactly as received — so this works off the raw
 * query text, never a re-serialised URLSearchParams.
 */
function signedPortion(rawQuery: string): string | null {
  const idx = rawQuery.indexOf("&signature=");
  if (idx === -1) return null;
  return rawQuery.slice(0, idx);
}

async function verifySignature(rawQuery: string, keyId: string, signatureB64: string): Promise<boolean> {
  const payload = signedPortion(rawQuery);
  if (!payload) return false;

  const key = await verifierKey(keyId);
  if (!key) return false;

  const pub = await crypto.subtle.importKey(
    "spki",
    b64ToBytes(key.base64),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );

  let raw: Uint8Array;
  try {
    raw = derToRaw(b64ToBytes(signatureB64));
  } catch {
    return false;
  }

  return await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pub,
    raw,
    new TextEncoder().encode(payload),
  );
}

/** Google requires 200 for SSV callbacks and retries up to 5x on anything else.
 *  Non-2xx is therefore reserved for genuinely transient failures we WANT
 *  retried — never for "this request grants nothing", which is a settled
 *  outcome. Security doesn't depend on the status code: no coins move without
 *  a verified signature and a matching pending row. */
const handled = (msg: string) => new Response(msg, { status: 200 });

export async function handleCallback(req: Request): Promise<Response> {
  try {
    const rawQuery = new URL(req.url).search.replace(/^\?/, "");
    const url = new URLSearchParams(rawQuery);

    const signature = url.get("signature");
    const keyId = url.get("key_id");

    if (!signature || !keyId) {
      console.warn("ssv: unsigned request", rawQuery);
      return handled("no signature");
    }

    const ok = await verifySignature(rawQuery, keyId, signature);
    if (!ok) {
      console.warn("ssv: signature rejected", rawQuery);
      return handled("bad signature");
    }

    // From here on, only what Google signed. Anything after `&signature=` was
    // put there by whoever sent the request: reading it would let a genuine
    // callback with no custom_data be turned into a reward by appending some.
    const q = new URLSearchParams(signedPortion(rawQuery) ?? "");
    const customData = q.get("custom_data");
    const transactionId = q.get("transaction_id");
    const userId = q.get("user_id");
    const adUnit = q.get("ad_unit") ?? "";

    // AdMob's "send test callback" button is validly signed but carries no
    // custom_data — that only exists on a real ad request made by the app.
    // Nothing to grant, but the wiring is proven, so acknowledge it.
    if (!customData || !transactionId) {
      console.log("ssv: verified callback with no reward payload (test callback)");
      return handled("ok (no reward payload)");
    }

    // Loud, because the innocent way to get here is a new unit of ours that
    // nobody added to REWARDED_UNITS, and then no reward pays at all.
    if (!REWARDED_UNITS.has(adUnit)) {
      console.error("ssv: ad unit is not ours, nothing granted", { adUnit, network: q.get("ad_network"), reward: customData });
      return handled("unknown ad unit");
    }

    const admin: SupabaseClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // custom_data is the ad_rewards row id we minted at intent time. The amount,
    // the currency and the daily cap come from that row — never from the
    // callback. Claiming the row and paying it are one transaction (0100), so
    // concurrent callbacks can neither double-credit nor pass the cap together.
    const { data, error } = await admin.rpc("ad_reward_settle", {
      p_reward: customData,
      p_txn: transactionId,
      p_user: userId || null,
    });
    // Not a uuid, so not one of our rows. Retrying will not change that.
    if (error?.code === "22P02") return handled("unknown reward");
    if (error) {
      // Nothing was claimed or paid. Let Google retry.
      console.error("ssv: settle failed", error.message, { reward: customData });
      return new Response("try again", { status: 500 });
    }
    if (data !== "ok") console.warn("ssv: nothing granted", data, { reward: customData });
    return handled(String(data));
  } catch (e) {
    console.error("ssv:", e instanceof Error ? e.message : e);
    return new Response("try again", { status: 500 });
  }
}
