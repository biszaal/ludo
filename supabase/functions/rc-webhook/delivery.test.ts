/**
 * What a payment turns into, from RevenueCat's call to the database.
 *
 * Runs the real handler with only the database stubbed. The gem pack and Remove
 * Ads cases are here so that adding packs (0107) cannot change them unseen.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleWebhook } from "./index.ts";

const BUYER = "11111111-2222-4333-8444-555555555555";
const TESTER = "99999999-2222-4333-8444-555555555555";
const PACK = { gems: 100, test_users: [TESTER] };
const quiet = { sanitizeResources: false, sanitizeOps: false };

type Db = { pack?: unknown; packStatus?: number; fulfil?: { status: number; body: unknown } };

async function call(event: Record<string, unknown>, db: Db = {}, auth = "hook-secret") {
  Deno.env.set("RC_WEBHOOK_AUTH", "hook-secret");
  const writes: { path: string; body: unknown }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input, init);
    const { pathname, searchParams } = new URL(r.url);
    if (r.method === "GET" && pathname.endsWith("/app_config")) return Response.json([{ value: {} }]);
    if (r.method === "GET" && pathname.endsWith("/iap_packs")) {
      assertEquals(searchParams.get("product_id"), `eq.${event.product_id}`);
      return Response.json(db.pack ? [db.pack] : [], { status: db.packStatus ?? 200 });
    }
    const text = await r.text();
    writes.push({ path: `${r.method} ${pathname}`, body: text ? JSON.parse(text) : null });
    const f = db.fulfil ?? { status: 200, body: { delivered: true } };
    return pathname.includes("/rpc/") ? Response.json(f.body, { status: f.status }) : new Response(null, { status: 201 });
  }) as typeof fetch;
  try {
    const res = await handleWebhook(new Request("https://example.supabase.co/functions/v1/rc-webhook", {
      method: "POST",
      headers: { Authorization: auth },
      body: JSON.stringify({
        event: { type: "NON_RENEWING_PURCHASE", app_user_id: BUYER, transaction_id: "tx-1", store: "APP_STORE", environment: "PRODUCTION", ...event },
      }),
    }));
    return { status: res.status, body: await res.json(), writes };
  } finally {
    globalThis.fetch = realFetch;
  }
}

Deno.test({ name: "a paid pack is delivered whole by the database", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter" }, { pack: PACK });
  assertEquals(r.status, 200);
  assertEquals(r.writes, [{
    path: "POST /rest/v1/rpc/fulfill_pack",
    body: { p_user: BUYER, p_product: "pack.starter", p_provider: "appstore", p_txn: "tx-1" },
  }]);
} });

Deno.test({ name: "a pack from Google Play is delivered too", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter", store: "PLAY_STORE" }, { pack: PACK });
  assertEquals((r.writes[0]!.body as Record<string, unknown>).p_provider, "play");
} });

Deno.test({ name: "a test payment for a pack gives nothing, but leaves a record", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter", environment: "SANDBOX" }, { pack: PACK });
  assertEquals([r.status, r.body.ignored], [200, "sandbox environment"]);
  assertEquals(r.writes, [{
    path: "POST /rest/v1/iap_purchases",
    body: { user_id: BUYER, product_id: "pack.starter", gems: 100, provider: "appstore", provider_txn_id: "tx-1", status: "sandbox" },
  }]);
} });

Deno.test({ name: "a listed tester's test payment for a pack is delivered", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter", environment: "SANDBOX", app_user_id: TESTER }, { pack: PACK });
  assertEquals(r.writes.map((w) => w.path), ["POST /rest/v1/rpc/fulfill_pack"]);
} });

Deno.test({ name: "an unknown environment never delivers, not even to a tester", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter", environment: "", app_user_id: TESTER }, { pack: PACK });
  assertEquals(r.writes.map((w) => w.path), ["POST /rest/v1/iap_purchases"]);
} });

Deno.test({ name: "a failed delivery asks RevenueCat to try again", ...quiet, fn: async () => {
  const failed = await call({ product_id: "pack.starter" }, { pack: PACK, fulfil: { status: 400, body: { message: "Purchase ledger conflict" } } });
  assertEquals(failed.status, 500);
  const unread = await call({ product_id: "pack.starter" }, { packStatus: 500 });
  assertEquals([unread.status, unread.writes], [500, []]);
} });

Deno.test({ name: "a product nobody knows is refused", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.nope" });
  assertEquals([r.status, r.writes], [400, []]);
} });

Deno.test({ name: "gem packs are credited as before", ...quiet, fn: async () => {
  const r = await call({ product_id: "gems.small" });
  assertEquals(r.status, 200);
  assertEquals(r.writes, [{
    path: "POST /rest/v1/rpc/fulfill_iap",
    body: { p_user: BUYER, p_product: "gems.small", p_provider: "appstore", p_txn: "tx-1", p_gems: 60, p_noads: false },
  }]);
} });

Deno.test({ name: "a test payment for gems still gives nothing", ...quiet, fn: async () => {
  const r = await call({ product_id: "gems.small", environment: "SANDBOX", app_user_id: TESTER });
  assertEquals(r.writes.map((w) => w.path), ["POST /rest/v1/iap_purchases"]);
} });

Deno.test({ name: "Remove Ads is granted as before", ...quiet, fn: async () => {
  const r = await call({ product_id: "noads" });
  assertEquals(r.writes, [{
    path: "POST /rest/v1/rpc/fulfill_iap",
    body: { p_user: BUYER, p_product: "noads", p_provider: "appstore", p_txn: "tx-1", p_gems: 0, p_noads: true },
  }]);
} });

Deno.test({ name: "a refund of a pack is kept for review", ...quiet, fn: async () => {
  const r = await call({ type: "CANCELLATION", id: "ev-1", product_id: "pack.starter" });
  assertEquals([r.status, r.writes.map((w) => w.path)], [200, ["POST /rest/v1/iap_review_events"]]);
} });

Deno.test({ name: "a caller without the secret gets nowhere", ...quiet, fn: async () => {
  const r = await call({ product_id: "pack.starter" }, { pack: PACK }, "guess");
  assertEquals([r.status, r.writes], [401, []]);
} });
