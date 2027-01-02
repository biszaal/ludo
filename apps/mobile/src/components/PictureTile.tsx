/**
 * One choice in a window that starts a game: a small picture of what it is, and its
 * name. The chosen one turns blue with a white edge, and its picture hops once.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { Pressable, Text, View, type AccessibilityRole } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { HomePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { useEffectsTier } from "../lib/useMotion";
import { font, palette } from "../theme";

const EDGE = 5;
const RAD = 18;
/** Text a line of it takes, against its size. */
const LEADING = 1.25;

interface PictureTileProps {
  /** Drawn to fit the box it is given. */
  picture: (box: { width: number; height: number }) => ReactNode;
  label: string;
  /** A quieter second line. */
  detail?: string;
  /** The tile's size, under-edge included. */
  width: number;
  height: number;
  /** Picture beside the words instead of above them. */
  wide?: boolean;
  /** The label is a number. */
  mono?: boolean;
  /** Tablets draw everything larger. */
  scale: number;
  selected: boolean;
  /** Can't be had right now, though pressing it may say how. */
  dimmed?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
}

export function PictureTile(props: PictureTileProps) {
  const { picture, label, detail, width, height, wide = false, mono = false, scale, selected, dimmed = false, onPress } = props;
  const face = height - EDGE;
  const text = (mono ? 16 : 14.5) * scale;
  const small = 12 * scale;
  // The words keep their size; the picture takes what they leave.
  const words = text * LEADING + (detail ? small * LEADING : 0);
  const pad = Math.round(Math.min(10 * scale, face * 0.085));
  const box = wide
    ? { width: Math.min(face - 6, width * 0.34), height: face - 6 }
    : { width: width - 10, height: Math.floor(face - words - pad - Math.max(4, pad * 0.7) - 2) };
  return (
    <Pressable
      accessibilityRole={props.accessibilityRole ?? "radio"}
      accessibilityLabel={props.accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flex: 1, opacity: dimmed ? 0.55 : 1 }}
    >
      {({ pressed }) => (
        <Slab
          rad={RAD}
          edge={EDGE}
          tone={selected ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{
            height: face,
            flexDirection: wide ? "row" : "column",
            alignItems: "center",
            justifyContent: wide ? "flex-start" : "flex-end",
            paddingBottom: wide ? 0 : pad,
            paddingHorizontal: wide ? 7 : 3,
            gap: wide ? 7 : 2,
          }}
        >
          <Hop on={selected} style={{ width: box.width, height: box.height, alignItems: "center", justifyContent: "flex-end" }}>
            {picture(box)}
          </Hop>
          <View style={wide ? { flex: 1 } : { alignSelf: "stretch", alignItems: "center" }}>
            <Line size={text} family={mono ? font.mono : font.semibold} color={palette.porcelain}>{label}</Line>
            {detail ? <Line size={small} family={font.medium} color={selected ? "#E6ECFF" : palette.mutedSteel}>{detail}</Line> : null}
          </View>
          {selected ? <ChosenRim rad={RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
}

/** Long words in other languages shrink a little before they are cut. */
function Line({ size, family, color, children }: { size: number; family: string; color: string; children: string }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: family, fontSize: size, color }}>
      {children}
    </Text>
  );
}

/** The white edge of the chosen one. Goes last on the piece's face. */
export function ChosenRim({ rad }: { rad: number }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, right: 0, top: -1.5, bottom: 0, borderRadius: rad, borderWidth: 2, borderColor: palette.porcelain }}
    />
  );
}

/** A small jump when `on` turns true, not when it starts that way. */
export function Hop({ on, style, children }: { on: boolean; style: object; children: ReactNode }) {
  const lift = useSharedValue(0);
  const still = useEffectsTier() === "still";
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current && !still) lift.value = withSequence(withTiming(1, { duration: 120 }), withTiming(0, { duration: 170 }));
    was.current = on;
  }, [on, still, lift]);
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: -9 * lift.value }, { scale: 1 + 0.06 * lift.value }] }));
  return (
    // collapsable: a flattened parent leaves a Skia canvas inside it blank.
    <Animated.View collapsable={false} pointerEvents="none" style={[style, moved]}>
      {children}
    </Animated.View>
  );
}

/** A ready-made picture, as large as fits the box. */
export function FitPiece({ name, box, width: most = Infinity }: { name: HomePicture; box: { width: number; height: number }; width?: number }) {
  const [w, h] = PICTURE_SIZE[name];
  return <HomePiece name={name} width={Math.min(box.width, (box.height * w) / h, most)} />;
}

/** A pile of coins, at the scale the largest pile fits the box: one coin is the same size in every tile. */
export function CoinPile({ name, box }: { name: "coins1" | "coins2" | "coins3"; box: { width: number; height: number } }) {
  const [w, h] = PICTURE_SIZE.coins3;
  return <HomePiece name={name} width={PICTURE_SIZE[name][0] * Math.min(box.width / w, box.height / h)} />;
}
