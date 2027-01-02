/**
 * The game's 3D die (Ludo Club look), drawn entirely on ONE Skia canvas so
 * nothing remounts or re-renders mid-roll — the old RN-view die redrew its pip
 * views from a 55ms face-shuffle interval, which read as flicker.
 *
 * Awaiting a roll it wears a swirl (and wiggles when the local player can tap
 * it), rolling it tumbles, landed it lies on the table with three sides showing.
 * All three are the SAME drawing: one program (render/dieShader.ts) paints a
 * lit, rounded cube in whatever position it is told, so the die that comes to
 * rest is simply the last frame of the one that was rolling.
 *
 * When it rolls and when it lands are DieShell's business, shared with the 2D
 * die (FlatDie.tsx). Everything in a landing (the turn, the throw, the hit, the
 * hop, the squash) is read off one clock: render/dieRoll.ts.
 *
 * `Dice`, at the bottom, is the one the rest of the game uses: whichever of the
 * two the player has chosen.
 */

import { memo, useMemo } from "react";
import { PixelRatio, View } from "react-native";
import { Canvas, PaintStyle, Picture, Skia, TileMode } from "@shopify/react-native-skia";
import {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { diceSettle } from "../lib/haptics";
import {
  DICE_LANDING_MS,
  DICE_LANDING_REVS,
  DICE_SETTLE_MS,
  DICE_SPIN_REV_PER_MS,
  DICE_TURNS_X,
  DICE_TURNS_Y,
} from "../lib/moveTiming";
import type { BoardTheme } from "../render/boardThemes";
import { diceRenderParams, type DiceSkin } from "../render/diceSkins";
import { rotateScaleAbout, sidesTurn, tumbleFaceValue } from "../render/dieMath";
import { dieSheet } from "../render/dieFaces";
import { DIE_EDGE, DIE_OVERHANG, HIT_AT, knockAt, landingTurn, throwLift, waitLift } from "../render/dieRoll";
import { diePolish, dieProgram, materialUniforms } from "../render/dieProgram";
import { DIE_REACH, dieUniforms, sideTiles } from "../render/dieShader";
import { useSettings } from "../store/settingsStore";
import { DieBox, useDieRoll, type DiceProps, type DieMotion } from "./DieShell";
import { FlatDie } from "./FlatDie";

/** Sharpest a side of the die is ever drawn, in pixels. Four of them across
 *  still fit the smallest picture every phone's graphics chip can take. */
const TILE_MAX = 512;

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

/** Everything a die of this look and size is drawn with, whichever way it lies. */
function useDieKit(skin: DiceProps["skin"], theme: DiceProps["theme"], edge: number, pixel: number) {
  // Single memoized object crossing into the worklet closure below — an inline
  // object here would change identity every render and force a full picture
  // re-record each time (see the file header: that's exactly the flicker this
  // component exists to avoid).
  const sp = useMemo(() => diceRenderParams(skin, theme), [skin, theme]);

  /**
   * Everything the die is drawn with that does not change between frames.
   *
   * The picture below is re-recorded every frame of a roll, up to 120 times a
   * second on the UI thread, so anything it could build once is built here: a
   * paint or a gradient made in there is thrown away 8 ms later, and that
   * rubbish piling up is what once made the spin judder on fast phones.
   */
  return useMemo(() => {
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

    const tile = Math.min(TILE_MAX, Math.ceil(edge / pixel));
    const sheet = dieSheet(sp, tile);
    return {
      shadow,
      ring,
      die: Skia.Paint(),
      program: dieProgram(sp.material),
      sheet: sheet ? [sheet] : null,
      tile,
      polish: diePolish(sp),
      own: materialUniforms(sp),
    };
  }, [sp, edge, pixel]);
}

export function SolidDie(dice: DiceProps) {
  const { value, size = 64, spinSeq = 0, idle = false, theme, skin } = dice;
  /**
   * `clock` is the landing, in milliseconds since it began, and `plan` is where
   * that landing sets off from, how far it turns and how long it takes.
   *
   * The clock starts at rest so that remounting at the next player's corner
   * shows a resting die rather than replaying a roll.
   */
  const clock = useSharedValue(AT_REST);
  const plan = useSharedValue({ from: 0, turns: DICE_LANDING_REVS, ms: DICE_LANDING_MS });
  /** Whether this roll's hit has been felt in the hand yet. */
  const felt = useSharedValue(true);

  const motion = useMemo<DieMotion>(
    () => ({
      spinRate: DICE_SPIN_REV_PER_MS,
      hitAt: HIT_AT,
      leave: () => {
        cancelAnimation(clock);
        clock.value = WAITING;
        felt.value = false;
      },
      land: ({ from, to, ms }) => {
        plan.value = { from, turns: to - from, ms };
        const whole = ms + DICE_SETTLE_MS;
        clock.value = 0;
        clock.value = withTiming(whole, { duration: whole, easing: Easing.linear });
      },
    }),
    [clock, plan, felt],
  );
  const { spin, spinDir, wiggle } = useDieRoll(dice, motion);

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

  const edge = size * DIE_EDGE;
  const pixel = 1 / PixelRatio.get();
  const kit = useDieKit(skin, theme, edge, pixel);

  // Canvas is padded beyond the die so the throw and the shadow have room: at the
  // top of it the die is corner-on, a quarter bigger and a third of an edge up,
  // which reaches 1.58 · size from the middle. The layout footprint stays `size`.
  const pad = Math.round(size * 1.1);
  const canvasSide = size + pad * 2;
  const c = canvasSide / 2;
  // What may be written on its sides: null until the server has answered, and
  // while it waits to be rolled. See tumbleFaceValue for why a number the die
  // would never stop on is still read as one.
  const tiles = useMemo(
    () => sideTiles(idle ? null : tumbleFaceValue(value), sidesTurn(spinSeq)),
    [idle, value, spinSeq],
  );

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
      kit.die.setShader(kit.program.makeShaderWithChildren(dieUniforms(ax, ay, az, tiles, half, pixel, kit.tile, kit.polish, kit.own), kit.sheet));
      canvas.drawCircle(0, 0, half * DIE_REACH, kit.die);
      canvas.restore();
    }

    return rec.finishRecordingAsPicture();
  });

  // The die stands out past its place in the layout; so does its tap area.
  return <DieBox dice={dice} pad={pad} reach={Math.round(size * DIE_OVERHANG)} wiggle={wiggle} picture={picture} />;
}

/**
 * A die that only lies there, on `value`: the last frame of a roll, recorded once, and
 * none of what a roll needs. The shop shows thirty of them at a time.
 */
function LyingSolidDie({ value, size, theme, skin }: LyingDieProps) {
  const edge = size * DIE_EDGE;
  const pixel = 1 / PixelRatio.get();
  const kit = useDieKit(skin, theme, edge, pixel);
  // Room for its corners and its shadow, and no more: there is no throw.
  const pad = Math.ceil(edge * 0.95 - size / 2);
  const side = size + pad * 2;
  const picture = useMemo(() => {
    const c = side / 2;
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, side, side));
    kit.shadow.setAlphaf(0.5);
    canvas.save();
    canvas.translate(c + edge * 0.05, c + edge * (BASE - 0.08));
    canvas.scale(edge * 0.7, edge * 0.33);
    canvas.drawCircle(0, 0, 1, kit.shadow);
    canvas.restore();
    if (kit.program && kit.sheet) {
      canvas.translate(c, c);
      kit.die.setShader(kit.program.makeShaderWithChildren(dieUniforms(0, 0, 0, sideTiles(value, 0), edge / 2, pixel, kit.tile, kit.polish, kit.own), kit.sheet));
      canvas.drawCircle(0, 0, (edge / 2) * DIE_REACH, kit.die);
    }
    return rec.finishRecordingAsPicture();
  }, [kit, side, edge, pixel, value]);
  return (
    <View style={{ width: size, height: size }}>
      <Canvas style={{ position: "absolute", left: -pad, top: -pad, width: side, height: side }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}

interface LyingDieProps {
  value: number;
  size: number;
  theme: BoardTheme;
  skin: DiceSkin;
}

/** On show and never rolled, in the look the player chose. */
export const LyingDie = memo(function LyingDie(props: LyingDieProps) {
  const flat = useSettings((s) => s.diceStyle === "2d");
  return flat ? <FlatDie {...props} still muted /> : <LyingSolidDie {...props} />;
});

/**
 * Memoized. Every prop is a primitive or a module-constant object (`theme` and
 * `skin` both resolve to catalog constants), so this holds on the re-renders
 * that matter: online, the game screen re-renders for chat, presence, lobby
 * and timer traffic, and each of those used to re-run the derived value below
 * — which is a full picture re-record — for a die that had not changed.
 */
export const Dice = memo(function Dice(props: DiceProps) {
  const flat = useSettings((s) => s.diceStyle === "2d");
  return flat ? <FlatDie {...props} /> : <SolidDie {...props} />;
});
