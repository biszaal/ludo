/** What says who came where: a face, the disc with a place, and the mark for a rematch.
 *  A screen reader skips the disc and the mark: the row they stand on says both. */

import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import type { Color } from "@ludo/engine";
import { Medal } from "./ItemPicture";
import { CloseGlyph } from "./Sheet";
import { Tick } from "./Tick";
import type { RematchVote } from "../lib/rematch";
import { font, palette, shade, teamColor } from "../theme";

/** A player's face, or their colour when nobody's name is on that seat. */
export function SeatFace({ avatar, color, size }: { avatar: string | null; color: Color; size: number }) {
  const inner = Math.round(size * 0.84);
  const team = teamColor[color];
  return (
    <Medal id={avatar} size={size}>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundImage: `linear-gradient(${shade(team, 0.28)}, ${team} 55%, ${shade(team, -0.22)})` }} />
    </Medal>
  );
}

/** Face, under-edge and figure for each place. The last one is for everybody without a medal. */
const DISCS = [
  ["linear-gradient(#FFE07E, #EFA71D)", "#9A6206", "#3A2300"],
  ["linear-gradient(#F2F5FA, #A9B3C4)", "#6A7385", "#1E2430"],
  ["linear-gradient(#EBAF7E, #B4713D)", "#6B3D1A", "#33190A"],
  ["linear-gradient(#5A6680, #39435A)", "#10141B", "#E3E8F0"],
] as const;

/** 1 to 4, or three dots for somebody who has no place yet. */
export function PlaceDisc({ place, size, style }: { place: number | null; size: number; style?: StyleProp<ViewStyle> }) {
  const [face, under, figure] = DISCS[Math.min(place ?? 4, 4) - 1]!;
  const edge = Math.max(3, Math.round(size * 0.085));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, borderRadius: size, backgroundColor: under, paddingBottom: edge, marginBottom: -edge }, style]}>
      <View style={{ width: size, height: size, borderRadius: size, alignItems: "center", justifyContent: "center", backgroundImage: face, borderTopWidth: 1.5, borderTopColor: place !== null && place < 4 ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)" }}>
        <Text maxFontSizeMultiplier={1} style={{ fontFamily: font.display, fontSize: size * 0.47, color: figure }}>
          {place ?? "…"}
        </Text>
      </View>
    </View>
  );
}

const VOTES = {
  yes: ["linear-gradient(#45D27D, #22985A)", "#14613A"],
  no: ["linear-gradient(#EE6A66, #BE3A38)", "#6B1A1C"],
  open: ["linear-gradient(#5A6680, #39435A)", "#10141B"],
} as const;

/** On the edge of a face: wants a rematch, doesn't, or has not said yet. */
export function VoteMark({ answer, size, style }: { answer: RematchVote | "open"; size: number; style?: StyleProp<ViewStyle> }) {
  const [face, under] = VOTES[answer];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, borderRadius: size, backgroundColor: under, paddingBottom: 2.5, boxShadow: "0 3px 6px rgba(0,3,14,0.45)" }, style]}>
      <View style={{ width: size, height: size, borderRadius: size, alignItems: "center", justifyContent: "center", backgroundImage: face, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.45)" }}>
        {answer === "yes" ? (
          <Tick size={size * 0.52} color={palette.porcelain} />
        ) : answer === "no" ? (
          <CloseGlyph size={size * 0.44} color={palette.porcelain} />
        ) : (
          <Text maxFontSizeMultiplier={1} style={{ fontFamily: font.display, fontSize: size * 0.54, color: palette.porcelain }}>
            ?
          </Text>
        )}
      </View>
    </View>
  );
}
