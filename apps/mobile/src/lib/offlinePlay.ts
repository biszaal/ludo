/**
 * The tally behind the anonymous offline-play counts (migration 0096).
 *
 * Offline games never reach the server, so the phone counts them itself, per
 * local day, and sends one report for each day once it is over. A report holds
 * only counts: kind (vs the computer or pass & play), rules variant, seat
 * count, games started and finished. Nothing about the player.
 *
 * Each day carries a random report id, drawn when that day's first game is
 * counted. It exists only so a retried upload is not counted twice, and a new
 * one is drawn every day, so reports cannot be linked to each other.
 *
 * Pure: no clock, no storage, no network. The store and the reporter live in
 * store/offlinePlayStore.ts and lib/offlinePlayReport.ts.
 */

import type { Variant } from "./standings";

export type OfflineKind = "ai" | "pass";

export interface Tally {
  started: number;
  finished: number;
}

export interface DayTally {
  reportId: string;
  /** Keyed by bucketKey(). */
  buckets: Record<string, Tally>;
}

/** Local date (YYYY-MM-DD) -> that day's tally. */
export type Ledger = Record<string, DayTally>;

export interface ReportRow {
  kind: OfflineKind;
  variant: Variant;
  players: 2 | 3 | 4;
  started: number;
  finished: number;
}

export interface DueReport {
  day: string;
  reportId: string;
  rows: ReportRow[];
}

/** Days kept unsent. The server refuses anything older than 15. */
export const KEEP_DAYS = 14;
/** Per bucket per day, matching the server's check. */
const MAX_COUNT = 500;

/** The device's local calendar date for a timestamp. */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function bucketKey(kind: OfflineKind, variant: Variant, players: number): string | null {
  if (players !== 2 && players !== 3 && players !== 4) return null;
  return `${kind}:${variant}:${players}`;
}

/** A random id in UUID v4 form. Not a secret: it only deduplicates retries. */
export function newReportId(random: () => number = Math.random): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** Count one started or finished game. Returns a new ledger. */
export function countGame(
  ledger: Ledger,
  day: string,
  game: { kind: OfflineKind; variant: Variant; players: number },
  field: keyof Tally,
  makeId: () => string = newReportId,
): Ledger {
  const key = bucketKey(game.kind, game.variant, game.players);
  if (!key) return ledger;
  const today = ledger[day] ?? { reportId: makeId(), buckets: {} };
  const tally = today.buckets[key] ?? { started: 0, finished: 0 };
  const next = { ...tally, [field]: Math.min(MAX_COUNT, tally[field] + 1) };
  return { ...ledger, [day]: { ...today, buckets: { ...today.buckets, [key]: next } } };
}

/** Whole days before `today`, oldest first, ready to send. Today is still
 *  being counted, so it is never due. */
export function dueReports(ledger: Ledger, today: string): DueReport[] {
  return Object.keys(ledger)
    .filter((day) => day < today)
    .sort()
    .map((day) => {
      const { reportId, buckets } = ledger[day]!;
      const rows: ReportRow[] = [];
      for (const [key, tally] of Object.entries(buckets)) {
        const [kind, variant, players] = key.split(":");
        rows.push({
          kind: kind as OfflineKind,
          variant: variant as Variant,
          players: Number(players) as 2 | 3 | 4,
          started: tally.started,
          finished: tally.finished,
        });
      }
      return { day, reportId, rows };
    });
}

/** Drop a sent day. */
export function dropDay(ledger: Ledger, day: string): Ledger {
  if (!(day in ledger)) return ledger;
  const next = { ...ledger };
  delete next[day];
  return next;
}

/** Forget days too old for the server to accept, so a phone that stays
 *  offline for months does not grow the tally forever. */
export function pruneOld(ledger: Ledger, nowMs: number): Ledger {
  const oldest = localDay(nowMs - KEEP_DAYS * 86_400_000);
  let next = ledger;
  for (const day of Object.keys(ledger)) {
    if (day < oldest) next = dropDay(next, day);
  }
  return next;
}
