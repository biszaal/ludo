/**
 * Anonymous daily counts of offline games (0096).
 *
 * The app keeps a tally of the games it played without the server and sends
 * one report per finished day. This op checks the shape and writes the rows.
 * The caller's id is used only for the rate limit; it is never written.
 */

import { json, LIMITS, rateLimited, rateOk, type SupabaseClient } from "./lib.ts";

const KINDS = new Set(["ai", "pass"]);
const VARIANTS = new Set(["classic", "blitz", "frenzy"]);
const PLATFORMS = new Set(["ios", "android"]);
/** Kinds x variants x seat counts: 2 x 3 x 3. More than that is not a real day. */
const MAX_ROWS = 18;
/** Matches the column checks. */
const MAX_COUNT = 500;
/** How old a day may be. The app keeps 14 days of tallies; one day of slack
 *  covers a device clock that is a little off. */
const MAX_AGE_DAYS = 15;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OfflinePlayRow {
  kind: string;
  variant: string;
  players: number;
  started: number;
  finished: number;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT ? value : null;
}

/** The report's day as a UTC date, or null when it is malformed, in the
 *  future (beyond a day of clock slack) or too old. */
function validDay(value: unknown, now: Date): string | null {
  if (typeof value !== "string" || !DAY_RE.test(value)) return null;
  const at = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== value) return null;
  const ageDays = (now.getTime() - at) / 86_400_000;
  if (ageDays < -1 || ageDays > MAX_AGE_DAYS) return null;
  return value;
}

export async function opOfflinePlay(
  admin: SupabaseClient,
  userId: string,
  req: { reportId: unknown; day: unknown; platform: unknown; rows: unknown; appVersion: string | null },
  now: Date = new Date(),
): Promise<Response> {
  if (!(await rateOk(admin, userId, "offlinePlay", LIMITS.offlinePlay))) return rateLimited();

  const reportId = typeof req.reportId === "string" && UUID_RE.test(req.reportId) ? req.reportId.toLowerCase() : null;
  const day = validDay(req.day, now);
  const platform = typeof req.platform === "string" && PLATFORMS.has(req.platform) ? req.platform : null;
  if (!reportId || !day || !platform || !Array.isArray(req.rows) || req.rows.length > MAX_ROWS) {
    return json({ error: "Bad report." });
  }

  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  for (const raw of req.rows as unknown[]) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const kind = typeof r.kind === "string" && KINDS.has(r.kind) ? r.kind : null;
    const variant = typeof r.variant === "string" && VARIANTS.has(r.variant) ? r.variant : null;
    const players = r.players === 2 || r.players === 3 || r.players === 4 ? r.players : null;
    const started = count(r.started);
    const finished = count(r.finished);
    if (!kind || !variant || players === null || started === null || finished === null) {
      return json({ error: "Bad report." });
    }
    const key = `${kind}:${variant}:${players}`;
    if (seen.has(key)) return json({ error: "Bad report." });
    seen.add(key);
    // A day with nothing in a bucket is not worth a row.
    if (started === 0 && finished === 0) continue;
    rows.push({
      report_id: reportId,
      day,
      kind,
      variant,
      players,
      started,
      finished,
      platform,
      app_version: req.appVersion ? req.appVersion.slice(0, 32) : null,
    });
  }

  if (rows.length > 0) {
    // A retried upload carries the same report id; the unique key turns it
    // into a no-op instead of a second count.
    const { error } = await admin
      .from("offline_play_counts")
      .upsert(rows, { onConflict: "report_id,kind,variant,players", ignoreDuplicates: true });
    if (error) return json({ error: "Could not save report." });
  }
  return json({ ok: true });
}
