/**
 * The first-run steps (0102): who is tracked, what is recorded once, what
 * survives a failed send, and that the random id is gone once it is over.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { afterSent, beginLaunch, introStep, MAX_LAUNCHES, NOT_STARTED, recordStep, type FirstRun } from "../src/lib/firstRun";
import {
  beginFirstRun,
  flushFirstRun,
  markFirstRun,
  resetFirstRunForTests,
  setFirstRunSender,
  type FirstRunReport,
} from "../src/lib/firstRunTracker";
import { useFirstRun } from "../src/store/firstRunStore";

const RUN = "0d6c1f0e-8b1e-4f43-9a7c-2f1e5d9b7a11";
const id = () => RUN;
const open = (): FirstRun => beginLaunch(NOT_STARTED, { introSeen: false, embedded: true }, id);
const steps = (r: FirstRun) => r.pending.map((p) => `${p.launch}:${p.step}`);

describe("first-run rules", () => {
  it("a phone that has already met the intro is never tracked", () => {
    const run = beginLaunch(NOT_STARTED, { introSeen: true, embedded: true }, id);
    expect(run).toEqual({ ...NOT_STARTED, status: "done" });
    expect(recordStep(run, "opened", 10)).toBe(run);
  });

  it("a new phone gets a random id and launch 1", () => {
    const run = open();
    expect(run).toMatchObject({ status: "open", runId: RUN, launch: 1, embedded: true, pending: [] });
  });

  it("records each step once per launch, with its time and whether the store code ran", () => {
    let run = recordStep(open(), "opened", 120.6);
    run = recordStep(run, "opened", 500);
    expect(run.pending).toEqual([{ launch: 1, step: "opened", atMs: 121, embedded: true }]);
    // Sent steps stay recorded: a later repeat is still a repeat.
    run = afterSent(run, run.pending);
    expect(recordStep(run, "opened", 900).pending).toEqual([]);
  });

  it("a restart mid-intro shows as the same run on launch 2", () => {
    let run = recordStep(recordStep(open(), "opened", 1), "intro_shown", 2);
    run = beginLaunch(run, { introSeen: false, embedded: false }, () => "another");
    run = recordStep(recordStep(run, "opened", 1), "intro_shown", 2);
    expect(run.runId).toBe(RUN);
    expect(steps(run)).toEqual(["1:opened", "1:intro_shown", "2:opened", "2:intro_shown"]);
    expect(run.pending[3]!.embedded).toBe(false);
  });

  it("keeps following a player who left the intro without starting a game", () => {
    const run = beginLaunch(recordStep(open(), "skip", 5), { introSeen: true, embedded: true }, id);
    expect(run).toMatchObject({ status: "open", launch: 2 });
  });

  it.each(["offline_started", "online_joined", "not_new"] as const)("%s ends it: later steps are ignored", (last) => {
    const run = recordStep(open(), last, 9);
    expect(run.status).toBe("ended");
    expect(recordStep(run, "skip", 10)).toBe(run);
    expect(beginLaunch(run, { introSeen: true, embedded: true }, id)).toBe(run);
  });

  it("drops the random id once it is over and everything is sent, not before", () => {
    const ended = recordStep(recordStep(open(), "opened", 1), "offline_started", 9);
    const half = afterSent(ended, ended.pending.slice(0, 1));
    expect(half).toMatchObject({ status: "ended", runId: RUN });
    expect(afterSent(half, half.pending)).toEqual({ ...NOT_STARTED, status: "done" });
  });

  it("gives up after a few launches with no game", () => {
    let run = open();
    for (let i = 1; i < MAX_LAUNCHES; i++) run = beginLaunch(run, { introSeen: true, embedded: true }, id);
    expect(run.launch).toBe(MAX_LAUNCHES);
    expect(beginLaunch(run, { introSeen: true, embedded: true }, id)).toEqual({ ...NOT_STARTED, status: "done" });
  });

  it("names the intro's screens in order", () => {
    expect([0, 1, 2, 3].map(introStep)).toEqual(["intro_shown", "intro_card_2", "intro_choices", null]);
  });
});

describe("first-run tracker", () => {
  let sent: FirstRunReport[];
  beforeEach(() => {
    resetFirstRunForTests();
    useFirstRun.setState({ run: NOT_STARTED });
    sent = [];
  });
  const works = async (r: FirstRunReport) => void sent.push(r);

  it("sends each step as it happens", async () => {
    setFirstRunSender(works);
    beginFirstRun({ introSeen: false, embedded: true });
    await flushFirstRun();
    markFirstRun("intro_shown");
    await flushFirstRun();
    expect(sent.map((r) => r.steps.map((s) => s.step))).toEqual([["opened"], ["intro_shown"]]);
    expect(new Set(sent.map((r) => r.runId)).size).toBe(1);
  });

  it("a step marked before the stores loaded is kept, after opened", async () => {
    setFirstRunSender(works);
    markFirstRun("intro_shown");
    beginFirstRun({ introSeen: false, embedded: true });
    await flushFirstRun();
    expect(sent.flatMap((r) => r.steps.map((s) => s.step))).toEqual(["opened", "intro_shown"]);
  });

  it("a failed send keeps the steps for the next try, and never throws", async () => {
    setFirstRunSender(() => Promise.reject(new Error("offline")));
    beginFirstRun({ introSeen: false, embedded: true });
    markFirstRun("offline_started");
    await flushFirstRun();
    expect(useFirstRun.getState().run.status).toBe("ended");
    setFirstRunSender(works);
    await flushFirstRun();
    expect(sent.flatMap((r) => r.steps.map((s) => s.step))).toEqual(["opened", "offline_started"]);
    expect(useFirstRun.getState().run).toEqual({ ...NOT_STARTED, status: "done" });
  });

  it("a step marked while a send is in flight goes out after it, once", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    setFirstRunSender(async (r) => {
      sent.push(r);
      if (sent.length === 1) await gate;
    });
    beginFirstRun({ introSeen: false, embedded: true });
    markFirstRun("intro_shown");
    release();
    await flushFirstRun();
    expect(sent.map((r) => r.steps.map((s) => s.step))).toEqual([["opened"], ["intro_shown"]]);
  });

  it("a regular's phone sends nothing at all", async () => {
    setFirstRunSender(works);
    beginFirstRun({ introSeen: true, embedded: true });
    markFirstRun("offline_started");
    await flushFirstRun();
    expect(sent).toEqual([]);
  });

  it("the report carries steps and a random id, nothing about the player", async () => {
    setFirstRunSender(works);
    beginFirstRun({ introSeen: false, embedded: true });
    await flushFirstRun();
    expect(Object.keys(sent[0]!).sort()).toEqual(["runId", "steps"]);
    expect(Object.keys(sent[0]!.steps[0]!).sort()).toEqual(["atMs", "embedded", "launch", "step"]);
  });
});
