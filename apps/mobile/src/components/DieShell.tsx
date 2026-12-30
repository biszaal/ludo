/**
 * What the game's two dice share: when a roll starts, when it lands, and the
 * tappable box they are drawn in. Dice.tsx draws the 3D one, FlatDie.tsx the
 * 2D one a player can pick in Settings.
 *
 * It is one copy on purpose. Nearly every die bug there has been was in here,
 * not in the drawing: a roll played twice, a roll with no tumble, a number shown
 * before it was known.
 *
 * THE ROLL IS ONE CONTINUOUS PHASE, and its length is the server's.
 *
 * The value is server-generated, so for the first stretch of an online roll
 * there is nothing to land on. `spin` counts REVOLUTIONS and each axis is an
 * integer multiple of it, so every whole revolution is the identity rotation:
 * the die in its resting pose, rolled face up. While the answer is outstanding
 * the phase simply climbs at a constant rate; when it arrives, the phase eases
 * to the next whole revolution but one, over an arc sized (diceLandingMs) to
 * OPEN at exactly the speed it was already turning. There is no step in speed
 * anywhere, so a slow connection is one long roll rather than two short ones.
 *
 * Two earlier designs are worth knowing about, because both failed in ways this
 * one is shaped to avoid:
 *
 *   * A SECOND ROTATION carried the wait while the tumble arc was parked
 *     mid-flight (reverted in 09b0606). Two sources feeding one die meant the
 *     speed jumped wherever they met, and each fix only moved the junction.
 *     Here the landing starts from the very phase and speed the wait had
 *     reached, so there is nothing at the join to see.
 *   * FIXED LAPS that ran again when the answer was late. That never stopped on
 *     a placeholder, but every lap still eased out to a near-halt before
 *     speeding up, which players read — correctly — as the die rolling twice.
 *     It was reliable on the first roll of a game, where the prefetch has not
 *     landed and the slow path is guaranteed.
 *
 * Nothing is inked onto a tumbling face until there is something true to ink,
 * which is the other half of the same story: the cube is laid out around a
 * placeholder because it must be arranged around something, but it carries no
 * number until the server has answered. See dieMath.tumbleFaceValue.
 */

import { useCallback, useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import { Canvas, Picture, type SkPicture } from "@shopify/react-native-skia";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { HighFrameRate } from "../../modules/high-frame-rate";
import { DICE_TONES, dieHitDelayMs } from "../lib/diceSound";
import { playDiceLanding, playDiceRattle, warmDice } from "../lib/sound";
import { DICE_MAX_ROLL_MS, diceLandingMs, diceLandingTarget, rollsOnMount, soundLeadMs } from "../lib/moveTiming";
import type { BoardTheme } from "../render/boardThemes";
import type { DiceSkin } from "../render/diceSkins";
import { useT } from "../i18n";

export interface DiceProps {
  value: number | null;
  size?: number;
  /** Bump to replay the tumble animation. */
  spinSeq?: number;
  /** Awaiting a roll: show the swirl pattern instead of a face value. */
  idle?: boolean;
  /** Board theme supplying face/pip colors (defaults white/ink). */
  theme?: BoardTheme;
  /** The roller's equipped dice skin. Classic (or undefined) inherits `theme`,
   *  matching the die's pre-cosmetics look exactly. */
  skin?: DiceSkin;
  /** When set, the die is tappable (it wiggles) — tapping rolls, or reclaims
   *  the seat from autopilot (the caller decides). */
  onRollPress?: (() => void) | null;
  /** Accessibility label while tappable (differs for roll vs bot-reclaim). */
  pressLabel?: string;
  /**
   * The last spinSeq any die at this table animated, shared across the corners
   * the die moves between (it remounts at each). Lets a die that mounts into a
   * roll nobody has played yet play it instead of skipping it — see
   * moveTiming.rollsOnMount. Omitted, a mount never plays a roll.
   */
  rollLedger?: { current: number };
  /** Roll without a sound — Frenzy's other seats, which roll all the time. */
  muted?: boolean;
  /** On show, never rolled (Home): it does not ask Android for the high frame
   *  rate, which it would otherwise hold for as long as it is on screen. */
  still?: boolean;
  /**
   * Called as the die starts to land on a number, with how long it has left to
   * turn. Keep it stable, or the memo below is wasted.
   */
  onLanding?: (value: number, ms: number) => void;
}

/** A landing: from this phase to that whole one, in this long. `airborne` when
 *  the die is already up, having waited for its number. */
export interface Landing {
  from: number;
  to: number;
  ms: number;
  airborne: boolean;
}

/** The part of a roll that depends on how the die is drawn. Keep it stable: a new
 *  one re-runs the effect that starts rolls. */
export interface DieMotion {
  /** How fast it turns while it waits, in revolutions per millisecond: the speed
   *  its own landing opens at. */
  spinRate: number;
  /** The share of a landing at which it hits the table, and is heard to. */
  hitAt: number;
  /** A roll has begun and the die leaves the table. */
  leave: () => void;
  /** There is no number yet, so it has to stay up. */
  hover?: () => void;
  land: (landing: Landing, spin: SharedValue<number>) => void;
}

/** Runs the roll. `spin` is its phase in REVOLUTIONS, and `spinDir` which way the
 *  die turns this time, so that consecutive rolls differ. */
export function useDieRoll(
  { value, spinSeq = 0, skin, onRollPress = null, rollLedger, muted = false, onLanding }: DiceProps,
  motion: DieMotion,
) {
  const spin = useSharedValue(0);
  const spinDir = useSharedValue(1);
  const wiggle = useSharedValue(0);
  const mounted = useRef(false);
  const tappable = onRollPress !== null;
  const tone = DICE_TONES[skin?.id ?? "classic"];

  // The "tap me" wiggle's two halves. Declared up here because the roll effect
  // below lists them as dependencies, and a dep array is evaluated during the
  // render that reaches it — a `const` defined further down would still be in
  // its temporal dead zone at that point.
  const startWiggle = useCallback(() => {
    wiggle.value = withRepeat(
      withSequence(
        withTiming(-1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
        withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
  }, [wiggle]);

  const stopWiggle = useCallback(() => {
    cancelAnimation(wiggle);
    wiggle.value = withTiming(0, { duration: 120 });
  }, [wiggle]);

  /** The live `value`, mirrored during render so callbacks that fire long after
   *  their own render still read the current one. */
  const latestValue = useRef(value);
  latestValue.current = value;
  /** Through a ref, so a caller's new function can never re-run the roll. */
  const landed = useRef(onLanding);
  landed.current = onLanding;
  /** Through a ref for the same reason: one die can change skins without
   *  remounting (the shop, the landscape rail), and that is not a roll. */
  const toneNow = useRef(tone);
  toneNow.current = tone;
  /** A roll is on screen: between the tap and the squash finishing. */
  const rolling = useRef(false);
  /** The landing arc has been started, so a second answer must not restart it. */
  const landing = useRef(false);
  /** The roll stopped without a number. Set only by the giving-up cap. */
  const gaveUp = useRef(false);
  /** Fires if the server never answers at all. */
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Fires as the die hits the table. */
  const hitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCap = useCallback(() => {
    if (capTimer.current) clearTimeout(capTimer.current);
    capTimer.current = null;
  }, []);
  const clearHit = useCallback(() => {
    if (hitTimer.current) clearTimeout(hitTimer.current);
    hitTimer.current = null;
  }, []);
  useEffect(() => clearHit, [clearHit]);

  // Loaded while the die waits, so the first roll has its sound.
  useEffect(() => {
    if (!muted) warmDice(tone);
  }, [tone, muted]);

  /**
   * Bring the spin to rest on a whole revolution.
   *
   * The one place the roll changes character, and it does so without changing
   * speed: the landing sets off from the phase the wait had reached, and
   * diceLandingMs sizes it to OPEN at exactly the rate the die was already
   * spinning at. That is the difference between a die that slows down and a die
   * that appears to be rolled a second time.
   */
  const beginLanding = useCallback(
    (airborne: boolean) => {
      if (landing.current) return;
      landing.current = true;
      clearCap();
      // Only a die that is turning is asked where it has got to. startRoll has
      // just put this one back to 0, and until the UI thread has run that, a read
      // gives the last roll's phase: every roll after one that had waited for its
      // number took nearly twice as long to land.
      const from = airborne ? spin.value : 0;
      const ms = diceLandingMs(from);
      // Null when the roll gave up waiting: it lands on no number at all.
      if (latestValue.current !== null) landed.current?.(latestValue.current, ms);
      cancelAnimation(spin);
      spin.value = from;
      motion.land({ from, to: diceLandingTarget(from), ms, airborne }, spin);
      clearHit();
      if (!muted) {
        hitTimer.current = setTimeout(() => playDiceLanding(toneNow.current), dieHitDelayMs(ms, motion.hitAt, soundLeadMs()));
      }
    },
    [spin, motion, clearCap, clearHit, muted],
  );

  /**
   * Start a roll.
   *
   * With the number in hand this is the landing on its own — one revolution over
   * DICE_LANDING_MS, which is the tumble the die has always played offline.
   * Without it, the phase simply runs at a constant rate until an answer turns
   * up: no laps, no repeats, and nothing readable on the way (see
   * dieMath.tumbleFaceValue). The roll therefore lasts as long as the server
   * takes, which is what it looked like it should do all along.
   */
  const startRoll = useCallback(() => {
    if (!muted) playDiceRattle(toneNow.current);
    // A die that is already rolling is not asking to be tapped. The roll leaves
    // `onRollPress` set for as long as the server takes to answer (the phase is
    // still awaiting-roll until then), so without this the whole canvas rocked
    // ±6° through the wait.
    stopWiggle();
    clearCap();
    clearHit();
    rolling.current = true;
    landing.current = false;
    gaveUp.current = false;
    cancelAnimation(spin);
    spin.value = 0;
    motion.leave();
    spinDir.value = spinDir.value * -1;

    if (latestValue.current !== null) {
      beginLanding(false);
      return;
    }
    motion.hover?.();
    // The give-up cap's worth of spinning, rounded up to a whole revolution so
    // even the cap stops on the resting pose.
    const revs = Math.ceil(DICE_MAX_ROLL_MS * motion.spinRate);
    spin.value = withTiming(revs, { duration: revs / motion.spinRate, easing: Easing.linear });
    // Nothing is coming. Stop rather than spin at the player forever — a die
    // that never stops reads as a frozen app, and the store surfaces the
    // connection error alongside this.
    capTimer.current = setTimeout(() => {
      capTimer.current = null;
      gaveUp.current = true;
      beginLanding(true);
    }, DICE_MAX_ROLL_MS);
  }, [spin, motion, spinDir, stopWiggle, clearCap, clearHit, beginLanding, muted]);

  // Start a roll when the store says one began.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      // A remount at another seat is usually the die catching up with a roll it
      // already played there. But a roll can start in the same render that
      // moves the die, and then nothing has played it: skipping it here is what
      // left a roll with no tumble at all.
      if (!rollLedger || !rollsOnMount(spinSeq, rollLedger.current)) return;
    } else if (!spinSeq) return;
    if (rollLedger) rollLedger.current = spinSeq;
    startRoll();
    return clearCap;
    // `value` is read through latestValue inside startRoll; this effect must NOT
    // re-run when it changes — that is the effect below, and restarting the roll
    // on a value change is the double-roll bug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinSeq, startRoll, clearCap, rollLedger]);

  // The answer arrived. Land on it — or, if the die has already given up and
  // stopped, roll again so the number arrives the way every number does rather
  // than materialising on a face that is sitting still.
  useEffect(() => {
    if (value === null) return;
    if (gaveUp.current) {
      gaveUp.current = false;
      startRoll();
      return;
    }
    if (rolling.current) beginLanding(true);
  }, [value, beginLanding, startRoll]);

  // Wiggle while the die is waiting to be rolled. A roll in progress stops it
  // (above) without this effect re-running — `tappable` doesn't change on the
  // tap — so once a tumble starts the hint stays down for the rest of the turn,
  // which is right: what follows a landed roll is a move, not another roll.
  useEffect(() => {
    if (tappable) startWiggle();
    else stopWiggle();
    return () => cancelAnimation(wiggle);
  }, [tappable, startWiggle, stopWiggle, wiggle]);

  return { spin, spinDir, wiggle };
}

/** The die's box: its picture on a canvas `pad` bigger on every side, so that a
 *  throw has room, over a layout footprint of `size`. */
export function DieBox({
  dice: { value, size = 64, idle = false, onRollPress = null, pressLabel, still = false },
  pad,
  reach,
  wiggle,
  picture,
}: {
  dice: DiceProps;
  pad: number;
  /** How far past `size` a tap still counts. */
  reach: number;
  wiggle: SharedValue<number>;
  picture: SharedValue<SkPicture>;
}) {
  const t = useT();
  const fullMotion = useFullMotion();
  const canvasSide = size + pad * 2;

  // The wiggle rocks the whole (padded) canvas around the die's center as a
  // plain view transform — pure compositor work, no Skia re-recording. The
  // tumble suppresses it: mid-roll the wiggle is already animated back to 0.
  const wiggleStyle = useAnimatedStyle(() => {
    const ws = 1 + Math.abs(wiggle.value) * 0.04;
    return { transform: [{ rotate: `${wiggle.value * 6}deg` }, { scale: ws }] };
  });

  const label = idle || value === null ? t("game.diceA11y") : t("game.diceValueA11y", { number: value });
  return (
    <Pressable
      accessibilityRole="button"
      // Default here rather than in the signature: the fallback is a
      // translated string, and a default parameter would freeze it at module
      // load, before any language is known.
      accessibilityLabel={onRollPress ? (pressLabel ?? t("game.rollTheDice")) : label}
      onPress={onRollPress ?? undefined}
      disabled={!onRollPress}
      accessibilityState={{ disabled: !onRollPress }}
      hitSlop={reach}
    >
      <View style={{ width: size, height: size }}>
        <Animated.View
          pointerEvents="none"
          style={[{ position: "absolute", left: -pad, top: -pad, width: canvasSide, height: canvasSide }, wiggleStyle]}
        >
          {/* The tumble is the fastest motion in the game — three turns in about
              half a second — and on Android's adaptive refresh an opponent's
              roll otherwise renders at 60Hz. Full tier only: a phone on the
              reduced budget keeps whatever rate Android picks. */}
          <HighFrameRate enabled={fullMotion && !still} style={{ width: canvasSide, height: canvasSide }}>
            <Canvas style={{ width: canvasSide, height: canvasSide }}>
              <Picture picture={picture} />
            </Canvas>
          </HighFrameRate>
        </Animated.View>
      </View>
    </Pressable>
  );
}
