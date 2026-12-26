/**
 * Deno tests for the anonymous first-run steps (0102).
 *
 * What matters: no user id is ever written, a retried report cannot count
 * twice, and a malformed report writes nothing.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { opFirstRun } from "./firstRun.ts";
import type { SupabaseClient } from "./lib.ts";

const ME = "aaaaaaaa-0000-0000-0000-000000000001";
const RUN = "0d6c1f0e-8b1e-4f43-9a7c-2f1e5d9b7a11";

function stub(o: { fails?: boolean; limited?: boolean } = {}) {
  const upserts: Array<{ table: string; rows: Array<Record<string, unknown>>; options: Record<string, unknown> }> = [];
  const client = {
    rpc: () => Promise.resolve({ data: !o.limited, error: null }),
    from: (table: string) => ({
      upsert: (rows: Array<Record<string, unknown>>, options: Record<string, unknown>) => {
        upserts.push({ table, rows, options });
        return Promise.resolve({ error: o.fails ? { message: "boom" } : null });
      },
    }),
  } as unknown as SupabaseClient;
  return { client, upserts };
}

const step = (over: Record<string, unknown> = {}) => ({ launch: 1, step: "opened", atMs: 120, embedded: true, ...over });
const req = (over: Record<string, unknown> = {}) => ({
  runId: RUN as unknown,
  platform: "android" as unknown,
  steps: [step(), step({ step: "intro_shown", atMs: 2400 })] as unknown,
  appVersion: "1.3.7" as string | null,
  ...over,
});
const body = async (res: Response) => (await res.json()) as { ok?: boolean; error?: string };

Deno.test("firstRun: writes one row per step with no user id, keyed for retries", async () => {
  const s = stub();
  assertEquals((await body(await opFirstRun(s.client, ME, req()))).ok, true);
  assertEquals(s.upserts.length, 1);
  const written = s.upserts[0]!;
  assertEquals(written.table, "first_run_steps");
  assertEquals(written.options, { onConflict: "run_id,launch,step", ignoreDuplicates: true });
  assertEquals(written.rows, [
    { run_id: RUN, launch: 1, step: "opened", at_ms: 120, embedded: true, platform: "android", app_version: "1.3.7" },
    { run_id: RUN, launch: 1, step: "intro_shown", at_ms: 2400, embedded: true, platform: "android", app_version: "1.3.7" },
  ]);
  assertEquals(JSON.stringify(written.rows).includes(ME), false);
});

Deno.test("firstRun: malformed reports write nothing", async () => {
  const bad = [
    { runId: "not-a-uuid" },
    { platform: "web" },
    { steps: "opened" },
    { steps: [] },
    { steps: Array.from({ length: 61 }, () => step()) },
    { steps: [step({ step: "bought_a_yacht" })] },
    { steps: [step({ launch: 0 })] },
    { steps: [step({ launch: 6 })] },
    { steps: [step({ atMs: -1 })] },
    { steps: [step({ atMs: 1.5 })] },
    { steps: [step({ atMs: 86_400_001 })] },
    { steps: [step({ embedded: "yes" })] },
    { steps: [null] },
    { steps: [step(), step()] }, // the same step twice
  ];
  for (const over of bad) {
    const s = stub();
    assertEquals((await body(await opFirstRun(s.client, ME, req(over)))).error, "Bad report.", JSON.stringify(over).slice(0, 80));
    assertEquals(s.upserts.length, 0);
  }
});

Deno.test("firstRun: a failed write is reported, so the app keeps the steps", async () => {
  assertEquals((await body(await opFirstRun(stub({ fails: true }).client, ME, req()))).error, "Could not save report.");
});

Deno.test("firstRun: over the rate limit writes nothing", async () => {
  const s = stub({ limited: true });
  const res = await body(await opFirstRun(s.client, ME, req()));
  assertEquals(typeof res.error, "string");
  assertEquals(s.upserts.length, 0);
});
