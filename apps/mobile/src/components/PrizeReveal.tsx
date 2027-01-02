/**
 * A special prize (migration 0106) taking the stage once the wheel has stopped
 * on it, over everything but the window's button and balances:
 *   - a mystery box, which rocks until the player opens it and then throws its
 *     lid off (the window sends the coins or gems up from `mouth`);
 *   - an avatar or a dice design, held up in a turning light.
 *
 * The prize is already paid and owned by now: this only shows it, so closing
 * the window halfway loses nothing. Pictures: scripts/prize3d.
 */

import { useEffect, useMemo, useRef } from "react";
import { Image, Pressable, Text, View } from "react-native";
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { Canvas, Circle, Path, RadialGradient, Skia, vec } from "@shopify/react-native-skia";
import { AvatarGlyph } from "./Avatar";
import { PrizeDie } from "./PrizeDie";
import { PRIZE_PICTURE } from "./SpinWheel";
import { SpinNote, SpinTitle } from "./SpinWindow";
import { arrive } from "../lib/arrive";
import { wearable } from "../lib/cosmetics";
import { boxAt, BOX_BURST_MS, BOX_OPEN_MS, rockAt } from "../lib/prizeMotion";
import type { Prize } from "../lib/spin";
import type { SpinLayout } from "../lib/spinLayout";
import { useEffectsTier } from "../lib/useMotion";
import { resolveDiceSkin } from "../render/diceSkins";
import { font } from "../theme";
import { useT } from "../i18n";

const BASE = require("../../assets/images/wheel/box-base.webp");
const LID = require("../../assets/images/wheel/box-lid.webp");

/** Beams of light behind the prize. */
const BEAMS = 14;

/** shut: waiting for the player. opening: the lid is on its way. done: shown. */
export type RevealStage = "shut" | "opening" | "done";

const sizeIn = (l: SpinLayout) => Math.min(l.wheel * 0.72, l.width * 0.8, 380);

/** Where the box's opening is in the window: the prize flies out of it. */
export function mouth(l: SpinLayout): { x: number; y: number } {
  return { x: l.width / 2, y: l.wheelTop + l.wheel / 2 - sizeIn(l) * 0.06 };
}

interface PrizeRevealProps {
  layout: SpinLayout;
  prize: Prize;
  stage: RevealStage;
  /** What it was, in words; shown once it is `done`. */
  won: string;
  /** Said under it; null for nothing. */
  small?: string;
  /** The box was tapped, or its lid is off. */
  onOpen: () => void;
  onBurst: () => void;
  /** The player does not want to wear it now. */
  onLater: () => void;
}

export function PrizeReveal({ layout, prize, stage, won, small, onOpen, onBurst, onLater }: PrizeRevealProps) {
  const t = useT();
  const tier = useEffectsTier();
  const still = tier === "still";
  const size = sizeIn(layout);
  const item = useMemo(() => (prize.item ? wearable(prize.item) : null), [prize.item]);
  const kind = prize.item ? (prize.item.startsWith("dice.") ? "dice" : "avatar") : "box";
  const shown = kind !== "box" || stage === "done";

  // Never from nothing: iOS would stretch what it first drew at that size.
  const enter = useSharedValue(still ? 1 : 0.3);
  const rock = useSharedValue(0);
  const open = useSharedValue(0);
  const turn = useSharedValue(0);
  const light = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    enter.value = withSpring(1, { mass: 1, stiffness: 190, damping: 13 });
    if (tier === "full") turn.value = withRepeat(withTiming(360, { duration: 26_000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [still, tier, enter, turn]);
  useEffect(() => {
    light.value = withTiming(shown ? 1 : 0.45, { duration: 260 });
  }, [shown, light]);
  useEffect(() => {
    if (kind !== "box" || stage !== "shut" || still) return;
    rock.value = 0;
    rock.value = withDelay(500, withRepeat(withTiming(1, { duration: 1700, easing: Easing.linear }), -1, false));
    return () => {
      cancelAnimation(rock);
      rock.value = 0;
    };
  }, [kind, stage, still, rock]);

  const burst = useRef(onBurst);
  burst.current = onBurst;
  useEffect(() => {
    if (stage !== "opening") return;
    if (still) {
      open.value = 1;
      return burst.current();
    }
    open.value = withTiming(1, { duration: BOX_OPEN_MS, easing: Easing.linear });
    const timer = setTimeout(() => burst.current(), BOX_BURST_MS);
    return () => clearTimeout(timer);
  }, [stage, still, open]);

  const whole = useAnimatedStyle(() => {
    const b = boxAt(open.value);
    return {
      transform: [
        { translateY: (1 - enter.value) * -layout.wheel * 0.28 },
        { rotate: `${rockAt(rock.value) + b.shake}deg` },
        { scaleX: enter.value * b.wide },
        { scaleY: enter.value * b.tall },
      ],
    };
  });
  const lid = useAnimatedStyle(() => {
    const b = boxAt(open.value);
    return { opacity: b.lid.opacity, transform: [{ translateX: b.lid.x * size }, { translateY: b.lid.y * size }, { rotate: `${b.lid.turn}deg` }] };
  });
  const flash = useAnimatedStyle(() => {
    const f = boxAt(open.value).flash;
    return { opacity: f > 0 ? 1 - f : 0, transform: [{ scale: 0.3 + 1.2 * f }] };
  });
  const beams = useAnimatedStyle(() => ({ opacity: light.value, transform: [{ rotate: `${turn.value}deg` }] }));

  const beamsSide = Math.hypot(layout.width, layout.wheel) * 1.05;
  const rays = useMemo(() => {
    const c = beamsSide / 2;
    const at = (a: number) => `${c + c * Math.sin(a)} ${c - c * Math.cos(a)}`;
    const beam = (i: number) => `M${c} ${c}L${at(((i - 0.25) * 2 * Math.PI) / BEAMS)}L${at(((i + 0.25) * 2 * Math.PI) / BEAMS)}Z`;
    return Skia.Path.MakeFromSVGString(Array.from({ length: BEAMS }, (_, i) => beam(i)).join(""));
  }, [beamsSide]);

  const middle = { x: layout.width / 2, y: layout.wheelTop + layout.wheel / 2 };
  const square = (side: number) => ({ position: "absolute" as const, left: middle.x - side / 2, top: middle.y - side / 2, width: side, height: side });
  const c = beamsSide / 2;
  const title = t(kind === "box" ? "spin.boxTitle" : kind === "avatar" ? "spin.newAvatar" : "spin.newDice");

  return (
    <Animated.View
      entering={arrive(FadeIn.duration(180))}
      accessibilityLiveRegion="polite"
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,5,42,0.9)", overflow: "hidden" }}
    >
      <Animated.View pointerEvents="none" style={[square(beamsSide), beams]}>
        <Canvas style={{ width: beamsSide, height: beamsSide }}>
          {rays ? (
            <Path path={rays}>
              <RadialGradient c={vec(c, c)} r={c} colors={["rgba(255,214,92,0.62)", "rgba(255,170,40,0.22)", "rgba(255,150,30,0)"]} positions={[0, 0.5, 1]} />
            </Path>
          ) : null}
          <Circle cx={c} cy={c} r={size * 0.78}>
            <RadialGradient c={vec(c, c)} r={size * 0.78} colors={["rgba(255,226,140,0.7)", "rgba(255,190,70,0.25)", "rgba(255,170,40,0)"]} positions={[0, 0.5, 1]} />
          </Circle>
        </Canvas>
      </Animated.View>
      <SpinTitle layout={layout} title={title} wheel="" metal="gold" />
      <Animated.View style={[square(size), whole]}>
        {kind === "box" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("spin.open")} disabled={stage !== "shut"} onPress={onOpen} style={{ width: size, height: size }}>
            <Image source={BASE} fadeDuration={0} style={{ position: "absolute", width: size, height: size }} />
            <Animated.Image source={LID} fadeDuration={0} style={[{ position: "absolute", width: size, height: size }, lid]} />
          </Pressable>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            {item?.category === "avatar" ? (
              <AvatarGlyph id={item.item.id} size={size * 0.74} />
            ) : item ? (
              <PrizeDie skin={resolveDiceSkin(item.item.id)} size={Math.round(size * 1.08)} turning={tier === "full"} />
            ) : (
              <Image source={PRIZE_PICTURE[kind]} style={{ width: size * 0.74, height: size * 0.74 }} />
            )}
          </View>
        )}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[square(size), flash]}>
        <Canvas style={{ width: size, height: size }}>
          <Circle cx={size / 2} cy={size / 2} r={size / 2}>
            <RadialGradient c={vec(size / 2, size / 2)} r={size / 2} colors={["#FFFFFF", "rgba(255,232,150,0.9)", "rgba(255,190,60,0)"]} positions={[0, 0.35, 1]} />
          </Circle>
        </Canvas>
      </Animated.View>
      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: layout.side, right: layout.side, top: layout.lampsTop, height: layout.noteTop + layout.noteHeight - layout.lampsTop, alignItems: "center", justifyContent: "center", gap: 6 }}
      >
        {shown ? <SpinNote key="won" bright big={won} small={small} /> : null}
        {kind !== "box" && item && stage === "shut" ? (
          <Pressable accessibilityRole="button" onPress={onLater} hitSlop={10} style={({ pressed }) => ({ paddingHorizontal: 18, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ fontFamily: font.semibold, fontSize: 15, color: "#D8C6FA" }}>{t("notify.promptNo")}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}
