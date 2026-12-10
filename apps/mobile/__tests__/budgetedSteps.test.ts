/**
 * The warm-up scheduler: steps run one per macrotask, the time budget is
 * checked between steps, and the launch is never left waiting on a failure.
 */
import { describe, expect, it } from "vitest";
import { runBudgeted } from "../src/lib/budgetedSteps";

/** A scheduler that runs queued work immediately, in order. */
function syncScheduler() {
  const queue: Array<() => void> = [];
  let running = false;
  return (fn: () => void) => {
    queue.push(fn);
    if (running) return;
    running = true;
    while (queue.length) queue.shift()!();
    running = false;
  };
}

describe("runBudgeted", () => {
  it("runs every step when there is time", async () => {
    const ran: number[] = [];
    const out = await runBudgeted([0, 1, 2].map((i) => () => void ran.push(i)), 1000, () => 0, syncScheduler());
    expect(ran).toEqual([0, 1, 2]);
    expect(out).toEqual({ ran: 3, completed: true });
  });

  it("stops between steps once the budget is spent", async () => {
    let clock = 0;
    const ran: number[] = [];
    const steps = [0, 1, 2, 3].map((i) => () => {
      ran.push(i);
      clock += 800; // each batch is slow: a cold shader cache
    });
    const out = await runBudgeted(steps, 2000, () => clock, syncScheduler());
    expect(ran).toEqual([0, 1, 2]);
    expect(out).toEqual({ ran: 3, completed: false });
  });

  it("a step that throws ends the run instead of rejecting", async () => {
    const out = await runBudgeted([() => {}, () => { throw new Error("no gpu"); }, () => {}], 1000, () => 0, syncScheduler());
    expect(out).toEqual({ ran: 1, completed: false });
  });

  it("no steps resolves at once", async () => {
    expect(await runBudgeted([], 1000, () => 0, syncScheduler())).toEqual({ ran: 0, completed: true });
  });
});
