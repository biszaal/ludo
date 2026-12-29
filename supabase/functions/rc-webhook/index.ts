/**
 * RevenueCat webhook → gems credit and entitlement grant (Supabase Edge / Deno).
 *
 * RevenueCat is the source of truth that a real-money purchase was actually
 * paid for (it validates the App Store / Play receipt). It then calls this
 * endpoint, and THIS is the only path that mints paid gems or grants a paid
 * entitlement in production — the client never grants itself anything.
 *
 * Three kinds of product arrive here and they differ only in what they hand over:
 *
 *   gem packs   consumable. Credits a balance through gem_apply, idempotent on
 *               the store transaction id.
 *   noads       non-consumable (0063). Writes an entitlements row, idempotent
 *               on that table's own primary key.
 *   packs       consumable (0107). A row in iap_packs: designs, gems and coins
 *               together, given by fulfill_pack in one transaction.
 *
 * Security + correctness:
 *  - Auth: the request's `Authorization` header must equal RC_WEBHOOK_AUTH (set
 *    in the RC dashboard AND `supabase secrets set`). No match → 401, no credit.
 *  - Idempotency: gems are credited via gem_apply keyed on `rc:<transaction_id>`.
 *    RC retries a webhook until it gets a 2xx, so the same purchase can arrive
 *    several times; the gem_txns unique index means it still credits exactly
 *    once. A crediting failure returns 500 so RC retries later.
 *  - app_user_id IS the Supabase user id — the client calls Purchases.logIn(uid)
 *    so every purchase attaches to the right account (and survives account
 *    linking, since the id is stable).
 *  - SANDBOX events never credit. RevenueCat reports the store environment, and
 *    a sandbox purchase is one nobody paid for: TestFlight and Play licence
 *    testers get them for free, and a jailbroken device can force StoreKit into
 *    that environment at will. Crediting them tagged `iap-sandbox` — which is
 *    what this did until 0055 — still put real spendable gems in a real wallet,
 *    and gems exchange one-way into coins that are staked against other
 *    players. Set `gems.creditSandboxPurchases` in server config to re-enable
 *    it on a staging project; it is never seeded true. The one exception is a
 *    pack bought by an account in that pack's own test_users (0107).
 *
 * FAIRNESS (0018 invariant): gems buy access and appearance only. This function
 * moves currency; it can never touch a match outcome.
 */

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.112.0";
import { corsHeaders } from "../_shared/cors.ts";
import { secretMatches } from "../_shared/secret.ts";

type Json = Record<string, unknown>;

/** Fallback product→gems map; server config (gems.products) wins when present.
 *  Mirrors the migration seed and the game function's GEM_PRODUCTS. */
const GEM_PRODUCTS: Record<string, number> = {
  "gems.small": 60,
  "gems.medium": 340,
  "gems.large": 750,
};

/**
 * The Remove Ads product, and the entitlement sku it grants.
 *
 * Overridable through server config (`ads.removeAds.productId`) for the same
 * reason the gem products are: the store product id is a decision that can
 * change after a build has shipped, and a hardcoded one would need a release
 * to correct. The SKU it grants is not configurable — `noads` is written into
 * the catalog seed (0013) and into the app's own gate, and a config typo that
 * silently granted an entitlement nothing reads would be indistinguishable
 * from a purchase that did not arrive.
 */
const REMOVE_ADS_PRODUCT = "noads";
const REMOVE_ADS_SKU = "noads";

/** RC event types that represent a completed one-off purchase — consumable
 *  (gem packs) or non-consumable (Remove Ads) alike. */
const PURCHASE_TYPES = new Set(["NON_RENEWING_PURCHASE", "INITIAL_PURCHASE"]);

const STORE_PROVIDER: Record<string, string> = {
  APP_STORE: "appstore",
  MAC_APP_STORE: "appstore",
  PLAY_STORE: "play",
};

function json(body: Json, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** The default app_config row. One read serves the gem product map, the
 *  sandbox gate, and the Remove Ads product id. */
async function appConfig(admin: SupabaseClient): Promise<Json> {
  const { data } = await admin.from("app_config").select("value").eq("key", "default").maybeSingle();
  return (((data as { value?: Json } | null)?.value) ?? {}) as Json;
}

/** The `gems` block, which is where the product map and the sandbox flag live. */
function gemsBlock(cfg: Json): Json {
  return (cfg.gems ?? {}) as Json;
}

/** Which store product means Remove Ads. See REMOVE_ADS_PRODUCT. */
export function removeAdsProduct(cfg: Json): string {
  const ads = (cfg.ads ?? {}) as Json;
  const removeAds = (ads.removeAds ?? {}) as Json;
  const id = removeAds.productId;
  return typeof id === "string" && id ? id : REMOVE_ADS_PRODUCT;
}

/** gems.products → { productId: gems }, over the built-in fallbacks. */
export function productGems(gems: Json): Record<string, number> {
  const products = Array.isArray(gems.products) ? (gems.products as { id?: string; gems?: number }[]) : [];
  const map: Record<string, number> = { ...GEM_PRODUCTS };
  for (const p of products) if (p.id && typeof p.gems === "number") map[p.id] = p.gems;
  return map;
}

/**
 * May this event move real currency?
 *
 * SANDBOX is the environment for purchases nobody paid for, and it is reachable
 * by more people than it sounds: TestFlight testers, Play licence testers, and
 * any device that can force StoreKit's sandbox. The flag is the staging escape
 * hatch and is never seeded true — so production refuses by construction rather
 * than by remembering to check.
 */
export function creditable(environment: string, gems: Json, tester = false): boolean {
  if (environment.toUpperCase() === "PRODUCTION") return true;
  return environment.toUpperCase() === "SANDBOX" && (gems.creditSandboxPurchases === true || tester);
}

export async function handleWebhook(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  // 1) Authenticate the caller as RevenueCat (shared secret).
  //
  // Constant-time: a plain `!==` short-circuits on the first differing byte, and
  // this header is the only thing between an anonymous caller and minting paid
  // gems for an arbitrary user id. Fails closed on an unset secret — an empty
  // `expected` would otherwise match an empty header.
  const expected = Deno.env.get("RC_WEBHOOK_AUTH") ?? "";
  if (!expected) return json({ error: "Webhook not configured." }, 500);
  if (!secretMatches(req.headers.get("Authorization") ?? "", expected)) {
    return json({ error: "Unauthorized." }, 401);
  }

  // 2) Parse the event.
  let body: Json;
  try {
    body = (await req.json()) as Json;
  } catch {
    return json({ error: "Bad payload." }, 400);
  }
  const event = (body.event ?? {}) as Json;
  const type = String(event.type ?? "");
  const appUserId = String(event.app_user_id ?? "");
  const productId = String(event.product_id ?? "");
  // Only the store transaction id identifies fulfillment; event ids cannot substitute.
  const txnId = String(event.transaction_id ?? "");
  const store = String(event.store ?? "");
  const environment = String(event.environment ?? "");

  // Refunds/transfers need durable reconciliation, not an ignored 200.
  // Currency may already have been spent: never move or claw it back blindly.
  if (["CANCELLATION", "UNCANCELLATION", "TRANSFER", "REFUND_REVERSED"].includes(type)) {
    const eventId = typeof event.id === "string" ? event.id : "";
    if (!eventId) return json({ error: "Missing event id." }, 400);
    const reviewAdmin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await reviewAdmin.from("iap_review_events").upsert(
      { event_id: eventId, event_type: type, payload: event },
      { onConflict: "event_id", ignoreDuplicates: true },
    );
    if (error) return json({ error: "Reconciliation recording failed." }, 500);
    return json({ ok: true, reviewRequired: true });
  }

  // 3) Ignore anything that isn't a completed purchase (ack so RC stops retrying).
  if (!PURCHASE_TYPES.has(type)) return json({ ok: true, ignored: type });

  if (!appUserId || !txnId) return json({ error: "Missing app_user_id or transaction id." }, 400);
  // Anonymous RC ids (never logged in) can't map to a Supabase user — drop it
  // rather than credit a ghost. Fix is client-side (Purchases.logIn).
  if (appUserId.startsWith("$RCAnonymousID:")) return json({ ok: true, ignored: "anonymous app_user_id" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 4) Resolve what was bought.
  //
  // The products differ in what they hand over rather than in how they are paid
  // for: a gem pack credits a balance, Remove Ads writes an entitlement, a pack
  // (0107) does both. Everything before this point — auth, idempotency key, the
  // anonymous-id guard — is common to all, and everything after branches once,
  // at the end.
  const cfg = await appConfig(admin);
  const gemsCfg = gemsBlock(cfg);
  const isRemoveAds = productId === removeAdsProduct(cfg);
  let gems = isRemoveAds ? 0 : (productGems(gemsCfg)[productId] ?? 0);
  let pack: { gems: number; test_users: string[] } | null = null;
  if (!isRemoveAds && gems <= 0) {
    const { data, error } = await admin.from("iap_packs").select("gems, test_users").eq("product_id", productId).maybeSingle();
    if (error) return json({ error: "Could not read the pack." }, 500);
    if (!data) return json({ error: `Unknown product ${productId}.` }, 400);
    pack = data as { gems: number; test_users: string[] };
    gems = pack.gems;
  }

  const provider = STORE_PROVIDER[store];
  if (!provider) return json({ error: "Unsupported store." }, 400);

  // 5) Sandbox stops here. Recorded, so a tester can still see their purchase
  //    arrived and the wiring is provably working, but never credited. 200 so
  //    RC treats it as delivered and stops retrying — this is a settled
  //    outcome, not a transient failure.
  if (!creditable(environment, gemsCfg, pack?.test_users.includes(appUserId))) {
    console.log("rc: sandbox purchase not credited", { appUserId, productId, txnId });
    await admin
      .from("iap_purchases")
      .insert({ user_id: appUserId, product_id: productId, gems, provider, provider_txn_id: txnId, status: "sandbox" })
      .then(undefined, () => {});
    return json({ ok: true, ignored: "sandbox environment" });
  }

  // Receipt, currency/entitlement and delivery marker commit together. An RPC
  // failure leaves no falsely credited receipt and asks RevenueCat to retry.
  const purchase = { p_user: appUserId, p_product: productId, p_provider: provider, p_txn: txnId };
  const { data, error } = pack
    ? await admin.rpc("fulfill_pack", purchase)
    : await admin.rpc("fulfill_iap", { ...purchase, p_gems: gems, p_noads: isRemoveAds });
  if (error || !data?.delivered) return json({ error: "Fulfillment failed." }, 500);
  return json({ ok: true, userId: appUserId, ...data });
}

Deno.serve(handleWebhook);
