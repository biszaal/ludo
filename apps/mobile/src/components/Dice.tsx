/**
 * The game die (Ludo Club look), drawn entirely on ONE Skia canvas so nothing
 * remounts or re-renders mid-roll — the old RN-view die redrew its pip views
 * from a 55ms face-shuffle interval, which read as flicker.
 *
 * Awaiting a roll it wears a swirl (and wiggles when the local player can tap
 * it), rolling it tumbles, landed it lies on the table with three sides showing.
 * All three are the SAME drawing: one program (render/dieShader.ts) paints a
 * lit, rounded cube in whatever position it is told, so the die that comes to
 * rest is simply the last frame of the one that was rolling.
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
 *
 * A roll answered at the tap — every offline one, and every online one whose die
 * was prefetched — starts at phase zero and goes straight into the landing.
 * Everything in a landing (the turn, the throw, the hit, the hop, the squash) is
 * read off one clock: render/dieRoll.ts.
 */

import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { PixelRatio, Pressable, View } from "react-native";
import { Canvas, Picture, PaintStyle, Skia, TileMode, type SkRuntimeEffect } from "@shopify/react-native-skia";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { HighFrameRate } from "../../modules/high-frame-rate";
import { playDiceRoll } from "../lib/sound";
import { diceSettle } from "../lib/haptics";
import {
  DICE_LANDING_MS,
  DICE_LANDING_REVS,
  DICE_MAX_ROLL_MS,
  DICE_SETTLE_MS,
  DICE_SPIN_REV_PER_MS,
  DICE_TURNS_X,
  DICE_TURNS_Y,
  diceLandingMs,
  diceLandingTarget,
  rollsOnMount,
} from "../lib/moveTiming";
import type { BoardTheme } from "../render/boardThemes";
import { diceRenderParams, type DiceSkin } from "../render/diceSkins";
import { rotateScaleAbout, tumbleFaceValue } from "../render/dieMath";
import { dieSheet } from "../render/dieFaces";
import { DIE_EDGE, DIE_OVERHANG, HIT_AT, knockAt, landingTurn, throwLift, waitLift } from "../render/dieRoll";
import { DIE_REACH, DIE_SKSL, dieUniforms, sideTiles } from "../render/dieShader";
import { useT } from "../i18n";

let program: SkRuntimeEffect | null = null;
/** Sharpest a side of the die is ever drawn, in pixels. Four of them across
 *  still fit the smallest picture every phone's graphics chip can take. */
const TILE_MAX = 512;

/**
 * Roll timing, all of it owned by lib/moveTiming, so the animation and the
 * sync path's hold cannot drift apart and the rules stay testable in Node
 * (this file pulls in Skia and cannot be imported there).
 */

/** How far the phase runs while waiting: the give-up cap's worth of spinning,
 *  rounded up to a whole revolution so even the cap stops on the resting pose. */
const MAX_WAIT_REVS = Math.ceil(DICE_MAX_ROLL_MS * DICE_SPIN_REV_PER_MS);
const MAX_WAIT_MS = MAX_WAIT_REVS / DICE_SPIN_REV_PER_MS;

/** The clock of a die that is not landing: still waiting for its number… */
const WAITING = -1;
/** …or lying still. */
const AT_REST = DICE_LANDING_MS + DICE_SETTLE_MS;

/** How much bigger the die gets at the top of a throw, coming towards the eye. */
const GROW = 0.26;
/** How far up the screen the throw carries it, in edges. */
const RISE = 0.34;
/** Where the die meets the table, below its middle, in edges. */
const BASE = 0.56;

/** How far the roll wobbles off its two main axes. Rides a sine of the phase so
 *  it is exactly zero at every whole revolution — a wobble that did not vanish
 *  there would tilt the die at rest and undo the whole landing guarantee. */
const WOBBLE = 0.4;

interface DiceProps {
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
  /** Roll without the rattle — Frenzy's other seats, which roll all the time. */
  muted?: boolean;
  /**
   * Called as the die starts to land on a number, with how long it has left to
   * turn. Keep it stable, or the memo below is wasted.
   */
  onLanding?: (value: number, ms: number) => void;
}

/**
 * Memoized. Every prop is a primitive or a module-constant object (`theme` and
 * `skin` both resolve to catalog constants), so this holds on the re-renders
 * that matter: online, the game screen re-renders for chat, presence, lobby
 * and timer traffic, and each of those used to re-run the derived value below
 * — which is a full picture re-record — for a die that had not changed.
 */
export const Dice = memo(function Dice({ value, size = 64, spinSeq = 0, idle = false, theme, skin, onRollPress = null, pressLabel, rollLedger, muted = false, onLanding }: DiceProps) {
  const t = useT();
  /**
   * The roll. `spin` is the phase in REVOLUTIONS while the die waits for its
   * number, climbing at one steady rate; every axis below is an integer multiple
   * of it, so a whole one is the die in its resting pose. `clock` is the landing,
   * in milliseconds since it began, and `plan` is where that landing sets off
   * from, how far it turns and how long it takes.
   *
   * The clock starts at rest so that remounting at the next player's corner
   * shows a resting die rather than replaying a roll.
   */
  const spin = useSharedValue(0);
  const clock = useSharedValue(AT_REST);
  const plan = useSharedValue({ from: 0, turns: DICE_LANDING_REVS, ms: DICE_LANDING_MS });
  /** Whether this roll's hit has been felt in the hand yet. */
  const felt = useSharedValue(true);
  /** Which way the die turns this roll, so consecutive rolls differ. */
  const spinDir = useSharedValue(1);
  const wiggle = useSharedValue(0);
  const mounted = useRef(false);
  const tappable = onRollPress !== null;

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
  /** A roll is on screen: between the tap and the squash finishing. */
  const rolling = useRef(false);
  /** The landing arc has been started, so a second answer must not restart it. */
  const landing = useRef(false);
  /** The roll stopped without a number. Set only by the giving-up cap. */
  const gaveUp = useRef(false);
  /** Fires if the server never answers at all. */
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCap = useCallback(() => {
    if (capTimer.current) clearTimeout(capTimer.current);
    capTimer.current = null;
  }, []);

  /**
   * Bring the spin to rest on a whole revolution.
   *
   * The one place the roll changes character, and it does so without changing
   * speed: the landing sets off from the phase the wait had reached, and
   * diceLandingMs sizes it to OPEN at exactly the rate the die was already
   * spinning at. That is the difference between a die that slows down and a die
   * that appears to be rolled a second time.
   */
  const beginLanding = useCallback(() => {
    if (landing.current) return;
    landing.current = true;
    clearCap();
    const from = spin.value;
    const ms = diceLandingMs(from);
    // Null when the roll gave up waiting: it lands on no number at all.
    if (latestValue.current !== null) landed.current?.(latestValue.current, ms);
    cancelAnimation(spin);
    spin.value = from;
    plan.value = { from, turns: diceLandingTarget(from) - from, ms };
    const whole = ms + DICE_SETTLE_MS;
    clock.value = 0;
    clock.value = withTiming(whole, { duration: whole, easing: Easing.linear });
  }, [spin, clock, plan, clearCap]);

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
    if (!muted) playDiceRoll();
    // A die that is already rolling is not asking to be tapped. The roll leaves
    // `onRollPress` set for as long as the server takes to answer (the phase is
    // still awaiting-roll until then), so without this the whole canvas rocked
    // ±6° through the wait.
    stopWiggle();
    clearCap();
    rolling.current = true;
    landing.current = false;
    gaveUp.current = false;
    cancelAnimation(spin);
    cancelAnimation(clock);
    spin.value = 0;
    clock.value = WAITING;
    felt.value = false;
    spinDir.value = spinDir.value * -1;

    if (latestValue.current !== null) {
      beginLanding();
      return;
    }
    spin.value = withTiming(MAX_WAIT_REVS, { duration: MAX_WAIT_MS, easing: Easing.linear });
    // Nothing is coming. Stop rather than spin at the player forever — a die
    // that never stops reads as a frozen app, and the store surfaces the
    // connection error alongside this.
    capTimer.current = setTimeout(() => {
      capTimer.current = null;
      gaveUp.current = true;
      beginLanding();
    }, DICE_MAX_ROLL_MS);
  }, [spin, clock, felt, spinDir, stopWiggle, clearCap, beginLanding, muted]);

  // The buzz, on the frame the die hits the table. Counted rather than caught
  // as a change: with the phone's Reduce Motion on, the clock can go from one
  // rest to the next without ever being seen in between.
  useAnimatedReaction(
    () => clock.value,
    (t) => {
      if (felt.value || t < plan.value.ms * HIT_AT) return;
      felt.value = true;
      runOnJS(diceSettle)();
    },
  );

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
    if (rolling.current) beginLanding();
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

  // Single memoized object crossing into the worklet closure below — an inline
  // object here would change identity every render and force a full picture
  // re-record each time (see the file header: that's exactly the flicker this
  // component exists to avoid).
  const fullMotion = useFullMotion();
  const sp = useMemo(() => diceRenderParams(skin, theme), [skin, theme]);
  const edge = size * DIE_EDGE;
  const pixel = 1 / PixelRatio.get();

  /**
   * Everything the die is drawn with that does not change between frames.
   *
   * The picture below is re-recorded every frame of a roll, up to 120 times a
   * second on the UI thread, so anything it could build once is built here: a
   * paint or a gradient made in there is thrown away 8 ms later, and that
   * rubbish piling up is what once made the spin judder on fast phones.
   */
  const kit = useMemo(() => {
    // The soft shadow on the table, as a unit circle: the picture scales it.
    // A gradient, because blurring one would cost a filter on every frame.
    const shadow = Skia.Paint();
    shadow.setAntiAlias(true);
    shadow.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: 0, y: 0 },
        1,
        ["rgba(0,0,0,1)", "rgba(0,0,0,0.85)", "rgba(0,0,0,0.45)", "rgba(0,0,0,0)"].map((c) => Skia.Color(c)),
        [0, 0.45, 0.72, 1],
        TileMode.Clamp,
      ),
    );

    // The ring the hit knocks out of the table.
    const ring = Skia.Paint();
    ring.setAntiAlias(true);
    ring.setStyle(PaintStyle.Stroke);
    ring.setColor(Skia.Color("#FFFFFF"));

    program ??= Skia.RuntimeEffect.Make(DIE_SKSL);
    const tile = Math.min(TILE_MAX, Math.ceil(edge / pixel));
    const sheet = dieSheet(sp, tile);
    return {
      shadow,
      ring,
      die: Skia.Paint(),
      program,
      sheet: sheet ? [sheet] : null,
      tile,
      /** A polished die glints a little harder than a matte one. */
      polish: sp.sheen > 0 || sp.clarity > 0 ? 0.95 : 0.8,
    };
  }, [sp, edge, pixel]);

  // Canvas is padded beyond the die so the throw and the shadow have room: at the
  // top of it the die is corner-on, a quarter bigger and a third of an edge up,
  // which reaches 1.58 · size from the middle. The layout footprint stays `size`.
  const pad = Math.round(size * 1.1);
  const canvasSide = size + pad * 2;
  const c = canvasSide / 2;
  // What may be written on its sides: null until the server has answered, and
  // while it waits to be rolled. See tumbleFaceValue for why a number the die
  // would never stop on is still read as one.
  const tiles = useMemo(() => sideTiles(idle ? null : tumbleFaceValue(value)), [idle, value]);

  const picture = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, canvasSide, canvasSide));
    const t = clock.value;
    const { from, turns, ms } = plan.value;
    const landing = t >= 0;
    // `spin` holds still once the landing begins, so this stays what it was.
    const waited = spin.value / DICE_SPIN_REV_PER_MS;
    const lift = landing ? throwLift(t, ms, waited) : waitLift(waited);
    const middle = c - lift * edge * RISE;

    // Ground shadow: spreads, fades and slips away from the light in the air.
    const spread = edge * (1 + 0.55 * lift);
    kit.shadow.setAlphaf(0.5 * (1 - 0.62 * lift));
    canvas.save();
    canvas.translate(c + edge * (0.05 + 0.1 * lift), c + edge * (BASE - 0.08));
    canvas.scale(spread * 0.7, spread * 0.33);
    canvas.drawCircle(0, 0, 1, kit.shadow);
    canvas.restore();

    // The hit: one thin ring running out along the table.
    const knock = landing ? knockAt(t, ms) : 1;
    if (knock < 1) {
      const reach = edge * (0.97 - 0.42 * Math.pow(1 - knock, 3));
      kit.ring.setAlphaf(0.34 * (1 - knock));
      kit.ring.setStrokeWidth(edge * 0.05 * (1 - knock));
      canvas.drawOval(Skia.XYWHRect(c - reach, c + edge * (BASE - 0.1) - reach * 0.36, reach * 2, reach * 0.72), kit.ring);
    }

    if (kit.program && kit.sheet) {
      canvas.save();
      // EVERY AXIS IS AN INTEGER MULTIPLE OF THE SAME PHASE, which is what makes
      // the whole roll work: at any whole `phi` both angles are whole turns, so
      // the cube is in its resting pose with the rolled face up. The landing
      // therefore only has to reach a whole number — it never has to reach a
      // particular MOMENT — and the wait can run as long as the server needs
      // without the die ever stopping anywhere it shouldn't.
      let phi = 0;
      if (t < ms) phi = landing ? from + turns * landingTurn(t / ms) : spin.value;
      else {
        // Lying still, after a small squash into the table. The tap-me wiggle
        // lives on the Canvas view's transform instead — inside this recording it
        // forced a full picture re-record every frame for as long as the die was
        // tappable, hogging the UI thread between turns.
        const squash = Math.sin(Math.PI * Math.min(1, (t - ms) / DICE_SETTLE_MS));
        canvas.concat(Skia.Matrix(rotateScaleAbout(0, 1 + 0.035 * squash, 1 - 0.055 * squash, c, c + edge * BASE)));
      }
      const ax = DICE_TURNS_X * 2 * Math.PI * phi;
      const ay = spinDir.value * DICE_TURNS_Y * 2 * Math.PI * phi;
      // Wobble, riding a sine of the phase so it is exactly zero at every whole
      // revolution. Anything that did not vanish there would leave the die
      // tilted at rest and undo the guarantee above.
      const az = WOBBLE * Math.sin(2 * Math.PI * phi);
      const half = (edge / 2) * (1 + GROW * lift); // comes towards the eye
      canvas.translate(c, middle);
      // The one thing made per frame: the program with this frame's position.
      kit.die.setShader(kit.program.makeShaderWithChildren(dieUniforms(ax, ay, az, tiles, half, pixel, kit.tile, kit.polish), kit.sheet));
      canvas.drawCircle(0, 0, half * DIE_REACH, kit.die);
      canvas.restore();
    }

    return rec.finishRecordingAsPicture();
  });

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
      // The die stands out past its place in the layout; so does its tap area.
      hitSlop={Math.round(size * DIE_OVERHANG)}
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
          <HighFrameRate enabled={fullMotion} style={{ width: canvasSide, height: canvasSide }}>
            <Canvas style={{ width: canvasSide, height: canvasSide }}>
              <Picture picture={picture} />
            </Canvas>
          </HighFrameRate>
        </Animated.View>
      </View>
    </Pressable>
  );
});
