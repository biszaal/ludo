/**
 * Anonymous steps of a new player's first launch (0102).
 *
 * The app sends each step as it happens (apps/mobile/src/lib/firstRun.ts). This
 * op checks the shape and writes the rows. The caller's id is used only for the
 * rate limit; it is never written.
 */

import { json, LIMITS, rateLimited, rateOk, type SupabaseClient } from "./lib.ts";

/** Matches the column checks in 0102 and the app's FirstRunStep. */
const STEPS = new Set([
  "opened",
  "intro_shown",
  "intro_card_2",
  "intro_choices",
  "pick_online_2",
  "pick_online_4",
  "pick_computer",
  "skip",
  "have_code",
  "not_new",
  "offline_started",
  "online_joined",
]);
const PLATFORMS = new Set(["ios", "android"]);
const MAX_LAUNCH = 5;
/** Every step on every launch. More than that is not a real run. */
const MAX_ROWS = STEPS.size * MAX_LAUNCH;
/** A day. */
const MAX_AT_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function whole(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export async function opFirstRun(
  admin: SupabaseClient,
  userId: string,
  req: { runId: unknown; platform: unknown; steps: unknown; appVersion: string | null },
): Promise<Response> {
  if (!(await rateOk(admin, userId, "firstRun", LIMITS.firstRun))) return rateLimited();

  const runId = typeof req.runId === "string" && UUID_RE.test(req.runId) ? req.runId.toLowerCase() : null;
  const platform = typeof req.platform === "string" && PLATFORMS.has(req.platform) ? req.platform : null;
  if (!runId || !platform || !Array.isArray(req.steps) || req.steps.length === 0 || req.steps.length > MAX_ROWS) {
    return json({ error: "Bad report." });
  }

  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  for (const raw of req.steps as unknown[]) {
    const s = (raw ?? {}) as Record<string, unknown>;
    const step = typeof s.step === "string" && STEPS.has(s.step) ? s.step : null;
    const launch = whole(s.launch, 1, MAX_LAUNCH);
    const atMs = whole(s.atMs, 0, MAX_AT_MS);
    const key = `${launch}:${step}`;
    if (!step || launch === null || atMs === null || typeof s.embedded !== "boolean" || seen.has(key)) {
      return json({ error: "Bad report." });
    }
    seen.add(key);
    rows.push({
      run_id: runId,
      launch,
      step,
      at_ms: atMs,
      embedded: s.embedded,
      platform,
      app_version: req.appVersion ? req.appVersion.slice(0, 32) : null,
    });
  }

  // A retried upload carries the same run, launch and step; the unique key
  // turns it into a no-op instead of a second count.
  const { error } = await admin
    .from("first_run_steps")
    .upsert(rows, { onConflict: "run_id,launch,step", ignoreDuplicates: true });
  if (error) return json({ error: "Could not save report." });
  return json({ ok: true });
}
