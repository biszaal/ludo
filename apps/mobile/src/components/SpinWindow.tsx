/**
 * The full-screen stage the reward wheel stands on: a purple room lit from
 * behind the wheel, the balances the prize flies to, the streak lamps, and one
 * gold button. SpinSheet decides what is in it and what happens.
 *
 * Published to store/sheetHost like every other sheet, so it draws above the
 * screens and the tab dock, and Android's Back closes it.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { PixelRatio, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { Canvas, Circle, drawAsPicture, Fill, Group, LinearGradient, RadialGradient, RoundedRect, Skia, vec } from "@shopify/react-native-skia";
import { CoinGlyph } from "./CoinsPill";
import { showerSample } from "./CoinShower";
import { GemGlyph } from "./GemGlyph";
import { CloseGlyph } from "./Sheet";
import { useWalletPulse } from "./WalletPulse";
import { arrive } from "../lib/arrive";
import { formatCompact } from "../lib/format";
import { STREAK_METALS, type RimMetal, type Streak } from "../lib/spin";
import { LAMPS, spinLayout, type SpinLayout } from "../lib/spinLayout";
import { SLOW_FILL, useEffectsTier } from "../lib/useMotion";
import { drawAhead, prepareWheel, wheelIsReady } from "../render/wheelReady";
import { useSheetHost } from "../store/sheetHost";
import { font } from "../theme";
import { useT } from "../i18n";

const INK = "#4A2300";
const LILAC = "#D8C6FA";

/** Hosts the window. `children` is laid out by the caller from `useSpinLayout`. */
export function SpinWindow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const id = useId();
  const present = useSheetHost((s) => s.present);
  const dismiss = useSheetHost((s) => s.dismiss);
  const stage = useSpinLayout();
  const { width, height } = stage;
  const window = (
    <Animated.View
      onAccessibilityEscape={onClose}
      entering={arrive(FadeIn.duration(200).easing(Easing.out(Easing.quad)))}
      exiting={FadeOut.duration(170)}
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#12062D", overflow: "hidden" }}
    >
      <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
        {roomGlow(stage)}
      </Canvas>
      {children}
    </Animated.View>
  );
  // Republished on every render, before paint: see Sheet.
  useLayoutEffect(() => {
    present(id, window, onClose);
  });
  useEffect(() => () => dismiss(id), [id, dismiss]);
  return null;
}

/** From the app's own frame, not useWindowDimensions: on Android that height
 *  leaves out the system bars, which the insets then take off a second time. */
export function useSpinLayout(): SpinLayout {
  const { width, height } = useSafeAreaFrame();
  const { top, bottom } = useSafeAreaInsets();
  return useMemo(() => spinLayout(width, height, top, bottom), [width, height, top, bottom]);
}

/** The light behind the wheel. */
function roomGlow({ width, height, wheelTop, wheel }: SpinLayout) {
  const y = wheelTop + wheel / 2;
  return (
    <Fill>
      <RadialGradient c={vec(width / 2, y)} r={Math.max(y, height - y) * 1.08} colors={["#7A2FE0", "#4A1899", "#260B59", "#12062D"]} positions={[0, 0.32, 0.62, 1]} />
    </Fill>
  );
}

/** Home's own pictures and movements come first. */
const READY_AFTER_MS = 2500;
/** On a phone that is slow to draw something for the first time, draw all this
 *  out of sight while Home is on screen and a spin is waiting, so that the window
 *  opens with nothing left to build. */
export function useSpinWindowReady(owed: boolean): void {
  const slow = useEffectsTier() === "light" || SLOW_FILL;
  const stage = useSpinLayout();
  useEffect(() => {
    if (!owed || !slow || wheelIsReady()) return;
    const timer = setTimeout(() => {
      const density = PixelRatio.get();
      prepareWheel(density, () => {
        const width = Math.max(LAMPS.width * stage.lampScale, stage.width);
        const height = Math.max(LAMPS.height * stage.lampScale, stage.button);
        const area = Skia.XYWHRect(0, 0, width, height);
        const drawings = [roomGlow(stage), lamps(3, stage.lampScale), buttonFace(stage.width - 2 * stage.buttonSide, stage.button, false)];
        Promise.all(drawings.map((drawing) => drawAsPicture(drawing, area)))
          .then((pictures) => drawAhead([...pictures, showerSample(area)], width, height, density))
          .catch(() => {}); // Then each is built when it is first shown.
      });
    }, READY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [owed, slow, stage]);
}

export type Balances = Partial<Record<"coin" | "gem", { x: number; y: number }>>;

/** The two balances and the way out. `onPlaced` says where each balance's own
 *  coin or gem is, in the window, for the prize to fly to. */
export function SpinTopBar({ top, side, coins, gems, onClose, onPlaced }: {
  top: number;
  side: number;
  coins: number | null;
  gems: number | null;
  onClose: () => void;
  onPlaced: (kind: "coin" | "gem", at: { x: number; y: number }) => void;
}) {
  const t = useT();
  const placed = (kind: "coin" | "gem") => (e: LayoutChangeEvent) => {
    const { x, y, height } = e.nativeEvent.layout;
    onPlaced(kind, { x: side + x + 16, y: top + y + height / 2 });
  };
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: side, right: side, top, height: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
      {coins !== null ? <Balance kind="coin" value={coins} onLayout={placed("coin")} /> : null}
      {gems !== null ? <Balance kind="gem" value={gems} onLayout={placed("gem")} /> : null}
      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.close")}
        onPress={onClose}
        hitSlop={6}
        style={({ pressed }) => ({ width: 44, height: 44, transform: [{ translateY: pressed ? 2 : 0 }] })}
      >
        <View style={{ position: "absolute", left: 1, top: 4, width: 42, height: 42, borderRadius: 21, backgroundColor: "#8F5200" }} />
        <View style={{ position: "absolute", left: 1, top: 1, width: 42, height: 42, borderRadius: 21, backgroundColor: "#FFD65C" }} />
        <View style={{ position: "absolute", left: 4, top: 4, width: 36, height: 36, borderRadius: 18, backgroundColor: "#D91C78", borderTopWidth: 2, borderTopColor: "#FF7DBB", alignItems: "center", justifyContent: "center" }}>
          <CloseGlyph size={16} color="#FFFFFF" />
        </View>
      </Pressable>
    </View>
  );
}

function Balance({ kind, value, onLayout }: { kind: "coin" | "gem"; value: number; onLayout: (e: LayoutChangeEvent) => void }) {
  const t = useT();
  const pulse = useWalletPulse(value);
  return (
    <Animated.View
      onLayout={onLayout}
      accessible
      accessibilityLabel={`${value} ${t(kind === "coin" ? "firstGame.coinsA11y" : "firstGame.gemsA11y")}`}
      style={[
        { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingLeft: 7, paddingRight: 12, borderRadius: 16, backgroundColor: "rgba(14,5,34,0.62)", borderWidth: 1, borderColor: "rgba(255,214,120,0.28)" },
        pulse.style,
      ]}
    >
      {kind === "coin" ? <CoinGlyph size={18} /> : <GemGlyph size={18} />}
      <Text style={{ fontFamily: font.display, fontSize: 15, color: "#FFFFFF" }}>{formatCompact(pulse.shown ?? value)}</Text>
    </Animated.View>
  );
}

const CHIP: Record<RimMetal, { face: string; ink: string }> = {
  bronze: { face: "#F0AA72", ink: "#3A1C00" },
  silver: { face: "#DDE4EC", ink: "#1E2632" },
  gold: { face: "#FFD04A", ink: "#3A1C00" },
};

/** The window's name, and which wheel this is. */
export function SpinTitle({ layout, title, wheel, metal }: { layout: SpinLayout; title: string; wheel: string; metal: RimMetal }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: layout.side, right: layout.side, top: layout.titleTop, alignItems: "center", gap: layout.tight ? 4 : 8 }}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{ fontFamily: font.display, fontSize: layout.tight ? 27 : 35, color: "#FFFFFF", textAlign: "center", textShadowColor: "#2A0B5E", textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0.01 }}
      >
        {title}
      </Text>
      {wheel ? (
        <View style={{ height: 27, paddingHorizontal: 14, borderRadius: 14, justifyContent: "center", backgroundColor: CHIP[metal].face, borderTopWidth: 1.5, borderTopColor: "rgba(255,255,255,0.6)" }}>
          <Text numberOfLines={1} style={{ fontFamily: font.display, fontSize: 14, color: CHIP[metal].ink }}>{wheel}</Text>
        </View>
      ) : null}
    </View>
  );
}

const LAMP: Record<RimMetal, { colors: [string, string, string]; ring: string; glow: string }> = {
  bronze: { colors: ["#FFE3C6", "#E58A46", "#8A4B22"], ring: "#FFD9B4", glow: "rgba(229,138,70,0.6)" },
  silver: { colors: ["#FFFFFF", "#CBD6E4", "#77828F"], ring: "#FFFFFF", glow: "rgba(203,214,228,0.6)" },
  gold: { colors: ["#FFF8D0", "#FFC21A", "#A86A00"], ring: "#FFF1A8", glow: "rgba(255,194,26,0.8)" },
};
const LAMP_GAP = 41;
/** From the canvas's edge to the middle of the first lamp: room for its light. */
const LAMP_SIDE = (LAMPS.width - LAMP_GAP * 6) / 2;

/** `day` of the seven lit. */
function lamps(day: number, scale: number) {
  const y = LAMPS.height / 2;
  return (
    <Group transform={[{ scale }]}>
      <RoundedRect x={LAMP_SIDE} y={y - 2.5} width={LAMP_GAP * 6} height={5} r={2.5} color="#1A0838" />
      {STREAK_METALS.map((metal, i) => {
        const x = LAMP_SIDE + i * LAMP_GAP;
        const r = i === 2 || i === 6 ? 14.5 : 11.5;
        const l = LAMP[metal];
        return i < day ? (
          <Group key={i}>
            <Circle cx={x} cy={y} r={r + 8}>
              <RadialGradient c={vec(x, y)} r={r + 8} colors={[l.glow, "rgba(0,0,0,0)"]} positions={[0.55, 1]} />
            </Circle>
            <Circle cx={x} cy={y} r={r + 1.5} color={l.ring} />
            <Circle cx={x} cy={y} r={r}>
              <RadialGradient c={vec(x - r * 0.32, y - r * 0.42)} r={r * 1.5} colors={l.colors} positions={[0, 0.45, 1]} />
            </Circle>
          </Group>
        ) : (
          <Group key={i}>
            <Circle cx={x} cy={y} r={r + 1.5} color="#4B2C86" />
            <Circle cx={x} cy={y} r={r}>
              <LinearGradient start={vec(x, y - r)} end={vec(x, y + r)} colors={["#0C0420", "#241046"]} />
            </Circle>
          </Group>
        );
      })}
    </Group>
  );
}

/** Seven lamps, one a day: how close the player is to the silver and gold wheels.
 *  Those two days have bigger lamps. */
export function StreakLamps({ streak, layout }: { streak: Streak; layout: SpinLayout }) {
  const t = useT();
  const { day, next } = streak;
  const words = !next
    ? t("spin.streakDone", { day })
    : next.wheel === "silver"
      ? t(next.days === 1 ? "spin.streakSilverNext" : "spin.streakSilver", { day, n: next.days })
      : t(next.days === 1 ? "spin.streakGoldNext" : "spin.streakGold", { day, n: next.days });
  return (
    <View accessible accessibilityLabel={words} style={{ alignItems: "center" }}>
      <Canvas style={{ width: LAMPS.width * layout.lampScale, height: LAMPS.height * layout.lampScale }}>
        {lamps(day, layout.lampScale)}
      </Canvas>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.2}
        style={{ marginTop: 3, fontFamily: font.semibold, fontSize: layout.streakText, color: "#FFFFFF" }}
      >
        {words}
      </Text>
    </View>
  );
}

function buttonFace(width: number, height: number, disabled: boolean) {
  return (
    <>
      <RoundedRect x={0} y={0} width={width} height={height} r={20}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={disabled ? ["#7B58C9", "#57349B"] : ["#FFF0A6", "#FFD03A", "#FFAE12"]} positions={disabled ? [0, 1] : [0, 0.38, 1]} />
      </RoundedRect>
      <RoundedRect x={1} y={1} width={width - 2} height={height - 2} r={19} style="stroke" strokeWidth={2}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height * 0.4)} colors={[disabled ? "rgba(255,255,255,0.22)" : "#FFFBE0", "rgba(255,255,255,0)"]} />
      </RoundedRect>
    </>
  );
}

/** The one thing to press. Purple and flat while there is nothing to press. */
export function GoldButton({ label, onPress, disabled = false, height }: { label: string; onPress: () => void; disabled?: boolean; height: number }) {
  const [width, setWidth] = useState(0);
  const EDGE = 5;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: height + EDGE }}>
      {({ pressed }) => (
        <>
          <View style={{ position: "absolute", left: 0, right: 0, top: EDGE, height, borderRadius: 20, backgroundColor: disabled ? "#2E165C" : "#A85C00" }} />
          <View style={{ height, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center", transform: [{ translateY: pressed ? EDGE - 1 : 0 }], backgroundColor: disabled ? "#654299" : "#FFC02A" }}>
            {width > 0 ? (
              <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
                {buttonFace(width, height, disabled)}
              </Canvas>
            ) : null}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: font.display, fontSize: height > 56 ? 26 : 22, color: disabled ? "rgba(255,255,255,0.55)" : INK, paddingHorizontal: 16 }}>
              {label}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

/** One line in the middle, and a quieter one under it. A `bright` one is a prize
 *  and pops in; a `huge` one is the jackpot. */
export function SpinNote({ big, small, bright = false, huge = false }: { big?: string; small?: string; bright?: boolean; huge?: boolean }) {
  const pops = useEffectsTier() !== "still" && bright;
  // Never from nothing: iOS draws text once at its first size and stretches it.
  const scale = useSharedValue(pops ? 0.4 : 1);
  useEffect(() => {
    scale.value = pops ? withSpring(1, { mass: 1, stiffness: 320, damping: 14 }) : 1;
  }, [pops, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      {big ? (
        <Animated.View style={pop}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={{ fontFamily: font.display, fontSize: huge ? 33 : bright ? 27 : 19, color: bright ? "#FFE06A" : "#FFFFFF", textAlign: "center", ...(bright && { textShadowColor: "#8A4300", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 0.01 }) }}
          >
            {big}
          </Text>
        </Animated.View>
      ) : null}
      {/* No lineHeight on any of these: with one, Android drops the last word of a
          Hindi, Nepali or Bengali line. */}
      {small ? (
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: font.medium, fontSize: 14, color: LILAC, textAlign: "center" }}>
          {small}
        </Text>
      ) : null}
    </View>
  );
}
