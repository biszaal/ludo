/**
 * Run steps one per macrotask until they are done or a time budget runs out.
 *
 * Each step runs synchronously, so the budget is checked between steps, never
 * inside one; a single slow step can overrun it. Resolves either way, and
 * never rejects: a step that throws ends the run.
 *
 * Pure apart from the injected clock and scheduler, so it is tested in Node.
 */
export function runBudgeted(
  steps: ReadonlyArray<() => void>,
  budgetMs: number,
  now: () => number = Date.now,
  schedule: (fn: () => void) => void = (fn) => setTimeout(fn, 0),
): Promise<{ ran: number; completed: boolean }> {
  return new Promise((resolve) => {
    const start = now();
    let i = 0;
    const next = () => {
      if (i >= steps.length) return resolve({ ran: i, completed: true });
      if (now() - start >= budgetMs) return resolve({ ran: i, completed: false });
      try {
        steps[i]!();
      } catch {
        return resolve({ ran: i, completed: false });
      }
      i += 1;
      schedule(next);
    };
    schedule(next);
  });
}
