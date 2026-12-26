/**
 * The steps of a new player's first launch: pure rules (migration 0102).
 *
 * 16-25 Dec 2026, 50 of 81 new players left within five minutes and half of
 * those left no trace at all: they never searched for a game, and offline games
 * never reach the server. This records how far each new phone got, from the
 * app opening to the first game of any kind.
 *
 * Anonymous. A run carries a random id made on this phone, only so its steps
 * can be put in order and a retried upload is not counted twice. It is never
 * sent with a user or device id into the table, and the phone forgets it as
 * soon as the run is over and sent.
 *
 * `launch` counts app starts within the run. An update that restarts the app
 * during the intro shows as launch 2 reaching intro_shown again.
 *
 * Pure: no clock, no storage, no network. State lives in store/firstRunStore,
 * sending in lib/firstRunTracker, wiring in lib/firstRunReport.
 */

export type FirstRunStep =
  /** The app's code started. */
  | "opened"
  /** The welcome intro's screens, in order. */
  | "intro_shown"
  | "intro_card_2"
  | "intro_choices"
  /** The ways out of the intro. */
  | "pick_online_2"
  | "pick_online_4"
  | "pick_computer"
  | "skip"
  | "have_code"
  /** Not a new player after all: this account or phone has games. */
  | "not_new"
  /** The first game of any kind, from the intro or from Home. */
  | "offline_started"
  | "online_joined";

export interface PendingStep {
  launch: number;
  step: FirstRunStep;
  /** Milliseconds since this launch's code started. */
  atMs: number;
  /** Was the app running the code built into the store version, not an update? */
  embedded: boolean;
}

export interface FirstRun {
  /**
   * new:   nothing decided yet
   * open:  recording
   * ended: over, with steps still to send
   * done:  over and sent, or never needed. No id is kept.
   */
  status: "new" | "open" | "ended" | "done";
  runId: string | null;
  launch: number;
  embedded: boolean;
  /** Steps already recorded in this launch, sent or not. */
  seen: FirstRunStep[];
  pending: PendingStep[];
}

export const NOT_STARTED: FirstRun = {
  status: "new",
  runId: null,
  launch: 0,
  embedded: true,
  seen: [],
  pending: [],
};
const DONE: FirstRun = { ...NOT_STARTED, status: "done" };

/** App starts followed for a player who has not started a game. Matches the
 *  server's check. */
export const MAX_LAUNCHES = 5;
/** A day, matching the server's check. */
const MAX_AT_MS = 86_400_000;

const LAST_STEPS: ReadonlySet<FirstRunStep> = new Set<FirstRunStep>(["not_new", "offline_started", "online_joined"]);

/** Everything sent and nothing more to come: forget the id. */
function settle(run: FirstRun): FirstRun {
  return run.status === "ended" && run.pending.length === 0 ? DONE : run;
}

/**
 * The app started. A phone that has met (or retired) the intro is not new and
 * is never followed; a new one gets a random id, and keeps it across restarts
 * until its first game.
 */
export function beginLaunch(
  run: FirstRun,
  now: { introSeen: boolean; embedded: boolean },
  makeId: () => string,
): FirstRun {
  if (run.status === "done" || run.status === "ended") return run;
  if (run.status === "new") {
    if (now.introSeen) return DONE;
    return { status: "open", runId: makeId(), launch: 1, embedded: now.embedded, seen: [], pending: [] };
  }
  if (run.launch >= MAX_LAUNCHES) return settle({ ...run, status: "ended" });
  return { ...run, launch: run.launch + 1, embedded: now.embedded, seen: [] };
}

/** Record a step, once per launch. Anything outside an open run is ignored. */
export function recordStep(run: FirstRun, step: FirstRunStep, atMs: number): FirstRun {
  if (run.status !== "open" || run.seen.includes(step)) return run;
  const at = Math.max(0, Math.min(MAX_AT_MS, Math.round(atMs)));
  return {
    ...run,
    status: LAST_STEPS.has(step) ? "ended" : "open",
    seen: [...run.seen, step],
    pending: [...run.pending, { launch: run.launch, step, atMs: at, embedded: run.embedded }],
  };
}

/** Drop the steps the server has taken. */
export function afterSent(run: FirstRun, sent: readonly PendingStep[]): FirstRun {
  const gone = new Set(sent.map((s) => `${s.launch}:${s.step}`));
  return settle({ ...run, pending: run.pending.filter((p) => !gone.has(`${p.launch}:${p.step}`)) });
}

const INTRO_STEPS: readonly FirstRunStep[] = ["intro_shown", "intro_card_2", "intro_choices"];

/** The step for one of the intro's screens, counted from 0. */
export function introStep(index: number): FirstRunStep | null {
  return INTRO_STEPS[index] ?? null;
}
