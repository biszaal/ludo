/**
 * Deno tests for the anonymous offline-play counts (0096).
 *
 * What matters: no user id is ever written, a retried report cannot count
 * twice, and a malformed or out-of-range report writes nothing.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { opOfflinePlay } from "./offlinePlay.ts";
import type { SupabaseClient } from "./lib.ts";

const ME = "aaaaaaaa-0000-0000-0000-000000000001";
const REPORT = "0d6c1f0e-8b1e-4f43-9a7c-2f1e5d9b7a11";
const NOW = new Date("2026-12-10T12:00:00Z");

function stub(fails = false) {
  const upserts: Array<{ rows: Array<Record<string, unknown>>; options: Record<string, unknown> }> = [];
  const client = {
    rpc: () => Promise.resolve({ data: true, error: null }),
    from: (_table: string) => ({
      upsert: (rows: Array<Record<string, unknown>>, options: Record<string, unknown>) => {
        upserts.push({ rows, options });
        return Promise.resolve({ error: fails ? { message: "boom" } : null });
      },
    }),
  } as unknown as SupabaseClient;
  return { client, upserts };
}

const row = (over: Record<string, unknown> = {}) => ({ kind: "ai", variant: "classic", players: 2, started: 3, finished: 2, ...over });
const body = async (res: Response) => (await res.json()) as { ok?: boolean; error?: string };

Deno.test("offlinePlay: writes the counts with no user id, keyed for retries", async () => {
  const s = stub();
  const res = await opOfflinePlay(s.client, ME, {
    reportId: REPORT,
    day: "2026-12-09",
    platform: "android",
    rows: [row(), row({ kind: "pass", players: 4, started: 1, finished: 1 })],
    appVersion: "1.3.4",
  }, NOW);
  assertEquals((await body(res)).ok, true);
  assertEquals(s.upserts.length, 1);
  const written = s.upserts[0]!;
  assertEquals(written.rows.length, 2);
  for (const r of written.rows) {
    assertEquals(Object.values(r).includes(ME), false);
    assertEquals("user_id" in r, false);
    assertEquals(r.report_id, REPORT);
    assertEquals(r.day, "2026-12-09");
  }
  assertEquals(written.options, { onConflict: "report_id,kind,variant,players", ignoreDuplicates: true });
});

Deno.test("offlinePlay: empty buckets are dropped, an all-empty report writes nothing", async () => {
  const s = stub();
  const res = await opOfflinePlay(s.client, ME, {
    reportId: REPORT, day: "2026-12-09", platform: "ios", rows: [row({ started: 0, finished: 0 })], appVersion: null,
  }, NOW);
  assertEquals((await body(res)).ok, true);
  assertEquals(s.upserts.length, 0);
});

Deno.test("offlinePlay: malformed reports write nothing", async () => {
  const bad: Array<Record<string, unknown>> = [
    { reportId: "not-a-uuid" },
    { day: "2026-12-32" },
    { day: "2026-11-01" }, // older than 15 days
    { day: "2026-12-13" }, // future beyond a day of slack
    { platform: "web" },
    { rows: "nope" },
    { rows: [row({ kind: "online" })] },
    { rows: [row({ variant: "turbo" })] },
    { rows: [row({ players: 5 })] },
    { rows: [row({ started: 501 })] },
    { rows: [row({ finished: -1 })] },
    { rows: [row({ started: 1.5 })] },
    { rows: [row(), row()] }, // same bucket twice
    { rows: Array.from({ length: 19 }, () => row()) },
  ];
  for (const over of bad) {
    const s = stub();
    const res = await opOfflinePlay(s.client, ME, {
      reportId: REPORT, day: "2026-12-09", platform: "android", rows: [row()], appVersion: null, ...over,
    }, NOW);
    assertEquals((await body(res)).error, "Bad report.", JSON.stringify(over));
    assertEquals(s.upserts.length, 0, JSON.stringify(over));
  }
});

Deno.test("offlinePlay: a failed write is reported, so the app keeps the day for later", async () => {
  const s = stub(true);
  const res = await opOfflinePlay(s.client, ME, {
    reportId: REPORT, day: "2026-12-09", platform: "android", rows: [row()], appVersion: null,
  }, NOW);
  assertEquals((await body(res)).error, "Could not save report.");
});
