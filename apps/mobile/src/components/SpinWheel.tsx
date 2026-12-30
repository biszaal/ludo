/**
 * The reward wheel: a real 3D wheel on a lit stage.
 *
 * Only the face turns, so only the face is drawn live (render/wheelShader.ts).
 * The rest is ready-made pictures from scripts/wheel3d, stacked in this order:
 *   1. the face: wedges, ribs, pegs and hub, with the prizes (render/wheelLabels)
 *      written on it, lit by a light that stays put while they turn;
 *   2. the frame: rim, bulbs switched off, the striped drum. Its metal says which
 *      wheel this is (bronze, silver, gold; the first-game wheel is gold);
 *   3. the shade that comes down over all but the top in the slow finish;
 *   4. the bulbs' light, one picture a bulb, each as bright as wheelMotion says;
 *   5. the pointer, which the pegs push over as they pass.
 *
 * Segment 0 is under the pointer at rotation 0 and segments run clockwise, the
 * convention wheelTarget (lib/spin) solves for. A jackpot wedge (0093) carries a
 * "Very rare" tag: every wedge is the same size and no odds are shown, so without
 * it a 0.02% jackpot would look as likely as a 28% prize.
 */

import { useEffect, useMemo, useState } from "react";
import { Image, PixelRatio, View, type ImageSourcePropType } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { BlendMode, Canvas, FilterMode, MipmapMode, Picture, Skia, useImage, type SkRuntimeEffect } from "@shopify/react-native-skia";
import { rimMetal, type RimMetal, type Segment, type WedgeItem } from "../lib/spin";
import { SLOW_FILL, useEffectsTier } from "../lib/useMotion";
import { bulbLevel, finishAt, liftAt, pegPush } from "../lib/wheelMotion";
import { wheelLabels, type PrizePictures } from "../render/wheelLabels";
import { METAL, topWedge, wedgePaint } from "../render/wheelPaint";
import { WHEEL_SKSL, wheelLooks, wheelUniforms } from "../render/wheelShader";
import { BEHIND, BULB_R, BULB_Z, BULBS, FACE_BOX, FACE_R, HALF, LIGHTS, PIVOT, POINTER_BOX, project, projectPolar, TILT } from "../render/wheelView";
import { useT } from "../i18n";

type Metal = RimMetal;
const FRAME: Record<Metal, ImageSourcePropType> = {
  bronze: require("../../assets/images/wheel/frame-bronze.webp"),
  silver: require("../../assets/images/wheel/frame-silver.webp"),
  gold: require("../../assets/images/wheel/frame-gold.webp"),
};
const LIT: Record<Metal, number> = {
  bronze: require("../../assets/images/wheel/lights-bronze.webp"),
  silver: require("../../assets/images/wheel/lights-silver.webp"),
  gold: require("../../assets/images/wheel/lights-gold.webp"),
};
const POINTER: Record<Metal, ImageSourcePropType> = {
  bronze: require("../../assets/images/wheel/pointer-bronze.webp"),
  silver: require("../../assets/images/wheel/pointer-silver.webp"),
  gold: require("../../assets/images/wheel/pointer-gold.webp"),
};
const MINI: Record<Metal | "muted", ImageSourcePropType> = {
  bronze: require("../../assets/images/wheel/mini-bronze.webp"),
  silver: require("../../assets/images/wheel/mini-silver.webp"),
  gold: require("../../assets/images/wheel/mini-gold.webp"),
  muted: require("../../assets/images/wheel/mini-muted.webp"),
};
export const PRIZE_PICTURE: Record<WedgeItem, number> = {
  box: require("../../assets/images/wheel/prize-box.webp"),
  avatar: require("../../assets/images/wheel/prize-avatar.webp"),
  dice: require("../../assets/images/wheel/prize-dice.webp"),
};
const SHADE: ImageSourcePropType = require("../../assets/images/wheel/shade.webp");
const RAYS: ImageSourcePropType = require("../../assets/images/wheel/rays.webp");

/** The pictures this wheel needs, all at once: null until every one is read. */
function usePrizePictures(segments: readonly Segment[]): PrizePictures | null {
  const on = (item: WedgeItem) => segments.some((s) => "item" in s && s.item === item);
  const [needsBox, needsAvatar, needsDice] = [on("box"), on("avatar"), on("dice")];
  const box = useImage(needsBox ? PRIZE_PICTURE.box : null);
  const avatar = useImage(needsAvatar ? PRIZE_PICTURE.avatar : null);
  const dice = useImage(needsDice ? PRIZE_PICTURE.dice : null);
  return useMemo(() => {
    if ((needsBox && !box) || (needsAvatar && !avatar) || (needsDice && !dice)) return null;
    return { ...(needsBox && box && { box }), ...(needsAvatar && avatar && { avatar }), ...(needsDice && dice && { dice }) };
  }, [needsBox, needsAvatar, needsDice, box, avatar, dice]);
}

let program: SkRuntimeEffect | null | undefined;
const wheelProgram = () => (program ??= Skia.RuntimeEffect.Make(WHEEL_SKSL));

/** On a phone that struggles, or is slow to fill it, the face is drawn this much
 *  smaller and stretched. */
const LIGHT_SHRINK = 1.4;
/** How long such a phone gets to bring the window in before it builds the face's
 *  program, which holds everything else up. Once each time the app runs. */
const WINDOW_FIRST_MS = 260;
let faceBuilt = false;
/** How much closer the wheel comes for the slow finish. */
const CLOSER = 0.064;
/** The bulbs of a wheel that holds still: every other one lit. */
const STILL_BULBS: number[] = Array.from({ length: BULBS }, (_, i) => (i % 2 ? 1 : 0.25));
const FILL = { position: "absolute", left: 0, top: 0 } as const;

interface SpinWheelProps {
  segments: Segment[];
  /** The server's wheel name: bronze | silver | gold | firstGame. Picks the metal. */
  wheel: string;
  rotation: SharedValue<number>;
  /** The speed the wheel began to slow at, once it is landing; 0 before. */
  landingFrom: SharedValue<number>;
  /** Width and height of the stage. The wheel fills about six sevenths of it. */
  size: number;
  /** The wedge that just won, or null. */
  winner?: number | null;
  /** Written by the wheel for WheelBeams: how bright the light behind it is. */
  beams?: SharedValue<number>;
  /** Called each time a peg passes the pointer (ticks, haptics). */
  onPegPass?: () => void;
}

export function SpinWheel({ segments, wheel, rotation, landingFrom, size, winner = null, beams, onPegPass }: SpinWheelProps) {
  const t = useT();
  const tier = useEffectsTier();
  const still = tier === "still";
  const count = Math.max(1, segments.length);
  const metal = rimMetal(wheel);
  const dpr = PixelRatio.get();
  const veryRare = t("spin.veryRare");
  const won = winner ?? -1;

  const lift = useSharedValue(0);
  const glow = useSharedValue(0);
  const dim = useSharedValue(0);
  const near = useSharedValue(0);
  const lean = useSharedValue(0);
  const bulbs = useSharedValue(STILL_BULBS);
  /** 1 while the face changes from frame to frame. */
  const moving = useSharedValue(0);

  // --- What happens every frame ------------------------------------------------
  const time = useSharedValue(0);
  const waited = useSharedValue(0);
  const before = useSharedValue(rotation.value);
  const head = useSharedValue(0);
  const swing = useSharedValue(0);
  const wonMs = useSharedValue(-1);
  useEffect(() => {
    wonMs.value = won >= 0 ? 0 : -1;
    if (!still) return;
    // Nothing springs or blinks: the prize is simply raised and lit.
    lift.value = withTiming(won >= 0 ? 1 : 0, { duration: 150 });
    glow.value = withTiming(won >= 0 ? 0.6 : 0, { duration: 150 });
  }, [won, still, wonMs, lift, glow]);

  useFrameCallback((f) => {
    if (still) return;
    const passed = Math.min(60, f.timeSincePreviousFrame ?? 16) + waited.value;
    const turned = rotation.value - before.value;
    const speed = turned / Math.max(1, passed);
    const winning = wonMs.value >= 0;
    // At rest only the bulbs change, slowly: thirty looks a second are plenty.
    const busy = Math.abs(turned) > 0.001 || Math.abs(lean.value) > 0.05 || (winning && wonMs.value < 2700) || lift.value * (winning ? 0 : 1) > 0.01;
    if (!busy && passed < 30) {
      waited.value = passed;
      return;
    }
    waited.value = 0;
    before.value = rotation.value;
    time.value += passed;
    if (winning) wonMs.value += passed;

    // The slow finish: lights down, wheel closer, only the top still lit.
    const finish = winning ? 0 : finishAt(speed, landingFrom.value);
    dim.value += (finish * 0.9 - dim.value) * (1 - Math.exp(-passed / 140));
    near.value += ((winning ? 0.55 : finish) - near.value) * (1 - Math.exp(-passed / 320));

    // The win: the wedge springs up and shines.
    if (winning) {
      const s = wonMs.value;
      lift.value = s < 2000 ? liftAt(s) : 1;
      glow.value = s < 2600 ? 0.55 + 0.45 * Math.sin(s * 0.013) : 0.6;
    } else {
      lift.value = lift.value < 0.01 ? 0 : lift.value * Math.exp(-passed / 90);
      glow.value = 0;
    }
    if (beams) {
      const want = winning ? 1 : Math.abs(speed) > 0.05 ? 0.8 - 0.5 * dim.value : 0.5;
      beams.value += (want - beams.value) * (1 - Math.exp(-passed / 140));
    }

    // The pointer: a peg pushes it over, then it springs back.
    for (let i = 0; i < 4; i++) {
      const h = passed / 4;
      swing.value += (-lean.value * 0.0016 - swing.value * 0.016) * h;
      lean.value += swing.value * h;
    }
    const dir = speed < 0 ? -1 : 1;
    const push = Math.abs(speed) > 0.0008 ? pegPush(rotation.value, count, dir) : 0;
    if (push * dir > lean.value * dir && push !== 0) {
      lean.value = push;
      swing.value = 0;
    }

    head.value += passed * (0.004 + Math.abs(speed) * 0.05) * dir;
    const look = { time: time.value, head: head.value, speed: Math.min(1, Math.abs(speed) / 0.6), dim: dim.value, won: wonMs.value };
    const ease = 1 - Math.exp(-passed / 26);
    bulbs.value = bulbs.value.map((b, i) => b + (bulbLevel(i, BULBS, look) - b) * ease);

    moving.value = Math.abs(turned) > 0.001 || (winning ? wonMs.value < 2600 : lift.value > 0) ? 1 : 0;
  });

  // One tick per peg: the caller turns it into a click and a light haptic.
  const step = 360 / count;
  useAnimatedReaction(
    () => Math.floor((rotation.value + step / 2) / step),
    (current, previous) => {
      if (previous !== null && current !== previous && onPegPass) runOnJS(onPegPass)();
    },
    [step, onPegPass],
  );

  // --- The face ----------------------------------------------------------------
  const slow = tier === "light" || (tier === "full" && SLOW_FILL);
  const shrink = slow ? LIGHT_SHRINK : 1;
  const [faceIn, setFaceIn] = useState(faceBuilt || !slow);
  useEffect(() => {
    if (faceIn) {
      faceBuilt = true;
      return;
    }
    const timer = setTimeout(() => setFaceIn(true), WINDOW_FIRST_MS);
    return () => clearTimeout(timer);
  }, [faceIn]);
  const stage = size / shrink;
  const box = { left: FACE_BOX.x * size, top: FACE_BOX.y * size, width: FACE_BOX.width * stage, height: FACE_BOX.height * stage };
  // Built once: the picture below is recorded afresh every frame of a spin.
  const pictures = usePrizePictures(segments);
  const kit = useMemo(() => {
    const labels = wheelLabels(segments, veryRare, ((2 * FACE_R) / (2 * HALF)) * stage * dpr, pictures ?? {});
    const effect = wheelProgram();
    const paint = Skia.Paint();
    paint.setBlendMode(BlendMode.Plus); // the looks of one frame add up
    return effect && labels
      ? { effect, labels: [labels.shader], side: labels.side, paint, count, gold: topWedge(segments), metal: METAL[metal], colors: wedgePaint(segments) }
      : null;
  }, [segments, veryRare, stage, dpr, count, metal, pictures]);
  const face = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, box.width, box.height));
    if (kit)
      for (const look of wheelLooks(moving.value === 1, dpr)) {
        kit.paint.setShader(
          kit.effect.makeShaderWithChildren(
            wheelUniforms({
              middle: [(0.5 - FACE_BOX.x) * stage, (0.5 - FACE_BOX.y) * stage],
              stage,
              side: kit.side,
              turn: rotation.value,
              count: kit.count,
              gold: kit.gold,
              won,
              lift: lift.value,
              glow: glow.value,
              look,
              metal: kit.metal,
              paint: kit.colors,
            }),
            kit.labels,
          ),
        );
        canvas.drawPaint(kit.paint);
      }
    return rec.finishRecordingAsPicture();
  }, [kit, stage, box.width, box.height, dpr, won]);

  // --- The bulbs ---------------------------------------------------------------
  const lit = useImage(LIT[metal]);
  const lamp = useMemo(() => {
    const cell = (lit?.width() ?? 0) / LIGHTS.across;
    const side = LIGHTS.size * size;
    return {
      paint: Skia.Paint(),
      from: Array.from({ length: BULBS }, (_, i) => Skia.XYWHRect((i % LIGHTS.across) * cell, Math.floor(i / LIGHTS.across) * cell, cell, cell)),
      to: Array.from({ length: BULBS }, (_, i) => {
        const at = projectPolar(BULB_R, (i * 360) / BULBS, BULB_Z);
        return Skia.XYWHRect(at.x * size - side / 2, at.y * size - side / 2, side, side);
      }),
    };
  }, [lit, size]);
  const lights = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, size, size));
    if (lit)
      for (let i = 0; i < BULBS; i++) {
        lamp.paint.setAlphaf(Math.min(1, Math.max(0, bulbs.value[i] ?? 0)));
        canvas.drawImageRectOptions(lit, lamp.from[i]!, lamp.to[i]!, FilterMode.Linear, MipmapMode.None, lamp.paint);
      }
    return rec.finishRecordingAsPicture();
  }, [lit, lamp, size]);

  const closer = useAnimatedStyle(() => ({ transform: [{ scale: 1 + CLOSER * near.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: dim.value }));
  // The pointer swings in the wheel's plane, which leans away from the player.
  const hinge = project(PIVOT.x, PIVOT.y, PIVOT.z);
  const flat = Math.cos(TILT);
  const pointer = useAnimatedStyle(() => ({ transform: [{ scaleY: flat }, { rotate: `${-lean.value}deg` }, { scaleY: 1 / flat }] }));

  const whole = { ...FILL, width: size, height: size };
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, closer]}
    >
      {faceIn ? (
        <Canvas style={{ position: "absolute", ...box, transformOrigin: "top left", transform: [{ scale: shrink }] }}>
          <Picture picture={face} />
        </Canvas>
      ) : null}
      <Image source={FRAME[metal]} style={whole} fadeDuration={0} />
      <Animated.Image source={SHADE} style={[whole, shade]} fadeDuration={0} />
      <Canvas style={whole}>
        <Picture picture={lights} />
      </Canvas>
      <Animated.Image
        source={POINTER[metal]}
        fadeDuration={0}
        style={[
          {
            position: "absolute",
            left: POINTER_BOX.x * size,
            top: POINTER_BOX.y * size,
            width: POINTER_BOX.width * size,
            height: POINTER_BOX.height * size,
            transformOrigin: [(hinge.x - POINTER_BOX.x) * size, (hinge.y - POINTER_BOX.y) * size, 0],
          },
          pointer,
        ]}
      />
    </Animated.View>
  );
}

/**
 * The beams behind the wheel, turning slowly. `size` is the stage's; they reach
 * `reach` times as far as they were drawn for, so a window can fill itself with
 * them. Behind everything, and centred on the wheel by whoever places it.
 */
export function WheelBeams({ size, reach = 1, power }: { size: number; reach?: number; power: SharedValue<number> }) {
  const turning = useEffectsTier() === "full";
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!turning) return;
    turn.value = 0;
    turn.value = withRepeat(withTiming(360, { duration: 90_000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [turning, turn]);
  const style = useAnimatedStyle(() => ({ opacity: power.value, transform: [{ rotate: `${turn.value}deg` }] }));
  const side = size * BEHIND * reach;
  return (
    <View pointerEvents="none" style={{ width: side, height: side }}>
      <Animated.Image source={RAYS} fadeDuration={0} style={[{ width: side, height: side }, style]} />
    </View>
  );
}

/** The wheel in miniature, for the Home tile and the come-back note. `muted`
 *  greys it for "nothing owed" and "locked". */
export function MiniWheel({ size, wheel, muted = false }: { size: number; wheel: string; muted?: boolean }) {
  return <Image source={MINI[muted ? "muted" : rimMetal(wheel)]} style={{ width: size, height: size }} fadeDuration={0} />;
}
