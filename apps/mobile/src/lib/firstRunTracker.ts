/**
 * Records and sends the first-run steps (rules: lib/firstRun.ts).
 *
 * Steps go out as they happen, not in a report the next day: a new player who
 * leaves mostly never opens the app again, so there is no later. A send that
 * fails keeps its steps for the next step, the next return to the foreground
 * or the next launch. Nothing is retried in a loop, and nothing here can throw
 * into the screen that called it.
 *
 * No native modules, so the tests can load it. The live wiring is
 * lib/firstRunReport.ts.
 */

import { useFirstRun } from "../store/firstRunStore";
import { afterSent, beginLaunch, recordStep, type FirstRunStep, type PendingStep } from "./firstRun";
import { newReportId } from "./offlinePlay";

export interface FirstRunReport {
  runId: string;
  steps: PendingStep[];
}
type Send = (report: FirstRunReport) => Promise<unknown>;

/** When this launch's code started (this module loads with App.tsx). */
const startedAt = Date.now();

let begun = false;
/** Steps marked before the stores were read back. */
let early: Array<{ step: FirstRunStep; atMs: number }> = [];
let send: Send | null = null;
let inFlight: Promise<void> | null = null;

function record(step: FirstRunStep, atMs: number): void {
  const { run } = useFirstRun.getState();
  const next = recordStep(run, step, atMs);
  if (next !== run) useFirstRun.setState({ run: next });
}

async function sendAll(): Promise<void> {
  // Loops for steps recorded while the last send was on its way. Stops on the
  // first failure.
  for (;;) {
    const { run } = useFirstRun.getState();
    if (!send || !run.runId || run.pending.length === 0) return;
    const steps = run.pending;
    try {
      await send({ runId: run.runId, steps });
    } catch {
      return;
    }
    useFirstRun.setState({ run: afterSent(useFirstRun.getState().run, steps) });
  }
}

/** Send what is waiting. Concurrent callers share one send. */
export function flushFirstRun(): Promise<void> {
  if (!inFlight) {
    inFlight = sendAll().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/** The player reached a step. Ignored unless this is a new player's first run. */
export function markFirstRun(step: FirstRunStep): void {
  const atMs = Date.now() - startedAt;
  if (!begun) {
    early.push({ step, atMs });
    return;
  }
  record(step, atMs);
  void flushFirstRun();
}

/** Call once per launch, when the saved stores have been read back. */
export function beginFirstRun(now: { introSeen: boolean; embedded: boolean }): void {
  if (begun) return;
  begun = true;
  const { run } = useFirstRun.getState();
  const next = beginLaunch(run, now, newReportId);
  if (next !== run) useFirstRun.setState({ run: next });
  record("opened", 0);
  for (const e of early) record(e.step, e.atMs);
  early = [];
  void flushFirstRun();
}

export function setFirstRunSender(next: Send | null): void {
  send = next;
}

/** Tests only. */
export function resetFirstRunForTests(): void {
  begun = false;
  early = [];
  send = null;
  inFlight = null;
}
