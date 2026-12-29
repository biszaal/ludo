/**
 * The pooling rules behind the hop/dice silence — on both platforms.
 *
 * Two separate rules live here and they broke in opposite directions.
 *
 * `pickSlot` is the Android story. What was being tested shrank a great deal
 * when the premise under three earlier fixes turned out to be wrong (see
 * lib/soundPool): expo-audio's `play()` is `runBlocking` on the Android main
 * queue, not a post-and-return, so a seek dispatched before it has already run
 * by the time it returns. With no ordering hazard to defend against there is no
 * parked flag, no generation counter and no quiet sweep — only "pick the player
 * that has been quiet longest, and if they are all sounding, the one with least
 * left to lose".
 *
 * `rewindLandsBeforePlay` is what that conclusion missed: it is true of Android
 * and false of iOS, and the fix wrote it into the caller as if it were true of
 * both. That is the iOS regression.
 */

import { describe, expect, it } from "vitest";
import {
  DISPLAY_LATENCY_MS,
  MAX_SOUND_LEAD_MS,
  MAX_VOICES,
  effectiveVolume,
  freshSlot,
  latencyFromTrial,
  leadFromLatencies,
  neverPlayed,
  pickSlot,
  rewindLandsBeforePlay,
  touchVoice,
  type Slot,
} from "../src/lib/soundPool";

const NOW = 10_000;

/** A pool of `n` untouched players. */
const fresh = (n: number): Slot[] => Array.from({ length: n }, freshSlot);

const slot = (busyUntil: number): Slot => ({ busyUntil });

describe("pickSlot", () => {
  it("takes the first player of a fresh pool", () => {
    expect(pickSlot(fresh(3))).toBe(0);
  });

  it("passes over a slot that is still sounding", () => {
    expect(pickSlot([slot(NOW + 500), slot(NOW - 10)])).toBe(1);
  });

  it("steals the slot closest to finishing when the whole pool is sounding", () => {
    const slots = [slot(NOW + 300), slot(NOW + 100), slot(NOW + 200)];
    expect(pickSlot(slots)).toBe(1);
  });

  it("never goes silent on a single-player pool under repeat presses", () => {
    // A tap during a tap: restarting the clip is right, and is what the caller's
    // unconditional seek-then-play does with this answer.
    expect(pickSlot([slot(NOW + 1_000)])).toBe(0);
  });

  /**
   * A player JS believes finished a moment ago may still be ringing on the
   * device, which starts every clip later than it was asked to. Rewinding it
   * chops that clip off mid-wave — the overlapping, clicky hops — so the pool
   * rotates to the player that has been quiet longest instead.
   */
  it("rotates to the player quiet longest rather than the first free one", () => {
    expect(pickSlot([slot(NOW - 10), slot(NOW - 200)])).toBe(1);
  });

  /**
   * The case the hop pool is sized for: a six-cell move plus a captured pawn's
   * retrace, about seven thocks 150ms apart. The clip is 70ms, so no hop is still
   * sounding when the next arrives, and alternating two players gives each one a
   * whole step of slack for the device's start-up lag. Every extra player is
   * another ExoPlayer, MediaSession and main-thread polling coroutine competing
   * for the thread the sound has to cross.
   */
  it("never cuts off a sounding hop across a whole burst", () => {
    const HOP_MS = 70;
    const STEP_MS = 150;
    const slots = fresh(2);
    let previous = -1;

    for (let i = 0; i < 7; i++) {
      const now = NOW + i * STEP_MS;
      const index = pickSlot(slots);
      expect(slots[index]!.busyUntil).toBeLessThanOrEqual(now);
      expect(index).not.toBe(previous);
      previous = index;
      slots[index] = slot(now + HOP_MS);
    }
  });

  /**
   * The degenerate cadence, kept from the original suite: two pawns landing on
   * the same frame are collapsed by Board's 70ms throttle, so 70ms is the
   * tightest gap a pool can be asked to serve. Two players cover a 70ms clip at
   * that rate, one sounding and one resting.
   */
  it("keeps every hop audible at the throttle's tightest cadence", () => {
    const HOP_MS = 70;
    const STEP_MS = 70;
    const slots = fresh(2);
    let cutOff = 0;

    for (let i = 0; i < 12; i++) {
      const now = NOW + i * STEP_MS;
      const index = pickSlot(slots);
      if (slots[index]!.busyUntil > now) cutOff++;
      slots[index] = slot(now + HOP_MS);
    }

    expect(cutOff).toBe(0);
  });
});

/**
 * Whether a fired-and-forgotten rewind is guaranteed to have run by the time
 * the `play()` issued after it does.
 *
 * A pooled player that has finished its previous clip is parked at the END of
 * that clip, so the rewind is not an optimisation — it is the difference
 * between the clip sounding and the player being told to resume from a
 * playhead that has nowhere left to go. Every play in the pool therefore
 * depends on this answer being right for the platform it is running on.
 */
describe("rewindLandsBeforePlay", () => {
  /**
   * Android: `AsyncFunction("seekTo").runOnQueue(Queues.MAIN)` and
   * `Function("play") { runOnMain { … } }`, where `runOnMain` is
   * `runBlocking(mainQueue)`. The seek is dispatched onto the main queue first
   * and the play cannot return until that queue has drained past it, so the
   * order is guaranteed by construction — and the caller must NOT wait, because
   * waiting means a round trip back into JS across the one thread a hop
   * animation has already saturated. That was the Android bug.
   */
  it("holds on Android, where play() blocks on the queue the seek was put on", () => {
    expect(rewindLandsBeforePlay("android")).toBe(true);
  });

  /**
   * iOS: the exact inverse. `seekTo` is an `AsyncFunction` with no
   * `runOnQueue`, whose body awaits `AVPlayer.seek(to:completionHandler:)` off
   * the JS thread; `play` is a synchronous `Function`, which runs inline on the
   * JS thread the instant it is called. So a fired-and-forgotten seek lands
   * AFTER its own play, every time — the play finds the playhead at the end of
   * the last clip and `playImmediately(atRate:)` has nothing to play, then the
   * late seek rewinds a player that is no longer going anywhere. The slot only
   * sounds again on the play after that, which is why iOS went patchy rather
   * than silent, and why a pool of one (dice, capture, tap) alternates.
   */
  it("does NOT hold on iOS, where the play runs inline and the seek does not", () => {
    expect(rewindLandsBeforePlay("ios")).toBe(false);
  });

  /**
   * Anything that is not Android gets the safe branch. Waiting for the rewind
   * costs a few milliseconds of lead-in; not waiting when you needed to costs
   * the sound outright, so an unknown runtime (web, tvOS, a future platform)
   * pays the cheaper mistake.
   */
  it("assumes the waiting branch on any runtime it does not know", () => {
    expect(rewindLandsBeforePlay("web")).toBe(false);
    expect(rewindLandsBeforePlay("windows")).toBe(false);
  });
});

describe("effectiveVolume", () => {
  it("scales a sound's mixed level by the channel master", () => {
    // The master is a hand on the whole channel; the per-sound number stays
    // the balance between one sound and another.
    expect(effectiveVolume(0.6, 0.5)).toBeCloseTo(0.3, 6);
  });

  it("leaves the mix exactly as authored at full master", () => {
    // The default, and the case that matters most: a player who never opens
    // the slider must hear what they heard before it existed.
    expect(effectiveVolume(0.35, 1)).toBe(0.35);
  });

  it("is silent at zero", () => {
    expect(effectiveVolume(0.6, 0)).toBe(0);
  });

  it("never hands the native player a value outside 0..1", () => {
    // expo-audio's `volume` is documented as 0..1; anything else is undefined
    // behaviour that differs per platform.
    expect(effectiveVolume(0.6, 5)).toBe(1);
    expect(effectiveVolume(0.6, -2)).toBe(0);
    expect(effectiveVolume(0.6, Number.NaN)).toBe(0.6);
  });
});

/**
 * The sound's lead, measured on the phone it runs on.
 *
 * A thock is asked for early by however long the phone takes to sound it. That
 * delay is not one number: ~200ms on a Galaxy S26 Ultra, whose media audio goes
 * through a deep buffer, and a fraction of that on most other phones. A fixed
 * lead is right on one of them at most, so the delay is measured at launch by
 * playing a clip silently and reading where the player says it has got to.
 */
describe("latencyFromTrial", () => {
  it("is the time the first sample took to be heard", () => {
    // Asked at 1000; at 1600 the player reports 0.4s played — so sound began at
    // 1200, 200ms after it was asked for.
    expect(latencyFromTrial(1000, 1600, 0.4)).toBe(200);
  });
});

describe("leadFromLatencies", () => {
  it("leads by the measured delay, less the picture's own trip to the screen", () => {
    expect(leadFromLatencies([200])).toBe(200 - DISPLAY_LATENCY_MS);
  });

  it("takes the median, so one slow trial cannot skew it", () => {
    expect(leadFromLatencies([198, 202, 420])).toBe(202 - DISPLAY_LATENCY_MS);
  });

  it("ignores trials that measured nothing believable", () => {
    expect(leadFromLatencies([Number.NaN, -40, 5000, 180])).toBe(180 - DISPLAY_LATENCY_MS);
  });

  it("is no measurement at all when no trial succeeded", () => {
    expect(leadFromLatencies([])).toBeNull();
    expect(leadFromLatencies([Number.NaN, -1])).toBeNull();
  });

  it("never leads by less than nothing, nor by more than a sane ceiling", () => {
    expect(leadFromLatencies([5])).toBe(0);
    expect(leadFromLatencies([900])).toBe(MAX_SOUND_LEAD_MS);
  });
});

describe("touchVoice", () => {
  const names = Array.from({ length: 18 }, (_, i) => `v${i}`);
  const touchAll = (list: readonly string[], start: string[] = []) =>
    list.reduce((kept, name) => touchVoice(kept, name).kept, start);

  it("never keeps more than eight players, however many emojis are sent", () => {
    let kept: string[] = [];
    for (const name of [...names, ...names]) {
      kept = touchVoice(kept, name).kept;
      expect(kept.length).toBeLessThanOrEqual(MAX_VOICES);
      expect(kept.at(-1)).toBe(name);
    }
    expect(MAX_VOICES).toBe(8);
  });

  it("drops nothing while there is room, or for a voice that is already there", () => {
    const eight = names.slice(0, 8);
    expect(touchVoice(eight.slice(0, 7), "v7")).toEqual({ kept: eight, drop: null });
    expect(touchVoice(eight, "v0")).toEqual({ kept: [...eight.slice(1), "v0"], drop: null });
  });

  it("drops the one unused for longest, which is never one of the last seven sent", () => {
    // v0 was sent again, so v1 is now the oldest.
    const kept = touchAll(["v0"], touchAll(names.slice(0, 8)));
    const next = touchVoice(kept, "v8");
    expect(next.drop).toBe("v1");
    expect(next.kept).toEqual(["v2", "v3", "v4", "v5", "v6", "v7", "v0", "v8"]);
  });
});

describe("neverPlayed", () => {
  it("is true only until the player's first play", () => {
    const s = freshSlot();
    expect(neverPlayed(s)).toBe(true);
    s.busyUntil = NOW;
    expect(neverPlayed(s)).toBe(false);
  });
});
