/**
 * Home's raised piece: thicker than Surface3D, with light falling down its face.
 * Tiles, chips and the bottom bar are made of it, and so are the choices in the
 * windows that start a game. Pressing sinks the face into the table without changing
 * the piece's height, so nothing around it moves.
 *
 * Unlike Surface3D the face does not cut off what leaves it, because the chest and
 * the wheel stand taller than their tile.
 */

import type { ReactNode } from "react";
import { View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { HOME_NATURAL } from "../lib/layout";
import { depth, font, palette, radius } from "../theme";

/** The under-edge of a full-size piece, in points. */
export const SLAB_EDGE = 6;

/** Face and under-edge: a piece on the table, a choice on a window, and the chosen one. */
const TONES = {
  table: ["linear-gradient(#2C333F, #1C2129)", "#0C0F14"],
  tile: ["linear-gradient(#3C4658, #28303D)", "#0D1117"],
  chosen: ["linear-gradient(#4E6CE0, #2F49B0)", "#1A2963"],
} as const;
export type SlabTone = keyof typeof TONES;

/** The flat bar that holds a line's place on a raised piece while it loads. */
export const LOADING_BAR = "#3D4654";
const LIT = "rgba(255,255,255,0.17)";

interface SlabProps {
  children: ReactNode;
  rad?: number;
  edge?: number;
  tone?: SlabTone;
  /** From a wrapping Pressable: sink the piece while held. */
  pressed?: boolean;
  /** Outer styles (margins, flex). */
  style?: StyleProp<ViewStyle>;
  /** Face styles (padding, row layout, height without the under-edge). */
  faceStyle?: StyleProp<ViewStyle>;
}

/** How far a held piece goes down. */
export const slabSink = (edge = SLAB_EDGE) => edge - 1;

export function Slab({ children, rad = radius.lg, edge = SLAB_EDGE, tone = "table", pressed = false, style, faceStyle }: SlabProps) {
  const [face, under] = TONES[tone];
  return (
    <View
      style={[
        {
          borderRadius: rad,
          backgroundColor: under,
          paddingBottom: pressed ? 1 : edge,
          marginTop: pressed ? slabSink(edge) : 0,
        },
        depth.shadow,
        style,
      ]}
    >
      <View style={[{ borderRadius: rad, backgroundImage: face, borderTopWidth: 1.5, borderTopColor: LIT }, faceStyle]}>{children}</View>
    </View>
  );
}

/**
 * The measures the chest and the spin share, since they stand side by side: the
 * piece takes the left 76 points of a full-size tile and the words the rest.
 */
export function rewardTile(height: number) {
  const k = height / HOME_NATURAL.chest;
  const edge = Math.round(SLAB_EDGE * Math.min(1, k));
  const face: ViewStyle = { height: height - edge, justifyContent: "center", gap: 1, paddingLeft: 76 * k, paddingRight: 10 };
  const title: TextStyle = { fontFamily: font.semibold, fontSize: Math.max(11.5, Math.min(16, 12.5 * k)), color: palette.porcelain };
  const detail: TextStyle = { fontFamily: font.medium, fontSize: Math.max(10.5, Math.min(14.5, 11.5 * k)), color: palette.mutedSteel };
  return { k, edge, rad: Math.round(17 * Math.min(1.3, k)), face, title, detail };
}
