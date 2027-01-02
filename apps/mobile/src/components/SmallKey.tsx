/** A small key at the end of a row or beside a title. White is what the row is for. */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { WorkingSheen } from "./WorkingSheen";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { depth, font, palette } from "../theme";

const EDGE = 4;
/** Face, under-edge, words. */
const TONES = {
  white: ["linear-gradient(#FFFFFF, #E9EDF3)", "#97A0B0", palette.feltCharcoal],
  /** White on a gold row, whose light its edge picks up. */
  onGold: ["linear-gradient(#FFFFFF, #E9EDF3)", "#A9741A", palette.feltCharcoal],
  dark: ["linear-gradient(#4B566B, #343D4C)", "#10141B", "#E3E8F0"],
} as const;

interface SmallKeyProps {
  label: string;
  /** What a screen reader says, when the word alone doesn't tell which row it is for. */
  spoken?: string;
  tone?: keyof typeof TONES;
  icon?: ReactNode;
  /** The face's height, before the tablet scale. */
  height?: number;
  textSize?: number;
  scale: number;
  disabled?: boolean;
  /** Its request is on the way. */
  working?: boolean;
  onPress: () => void;
}

export function SmallKey({ label, spoken = label, tone = "white", icon, height = 32, textSize = 13.5, scale, disabled = false, working = false, onPress }: SmallKeyProps) {
  const [face, under, color] = TONES[tone];
  const inert = disabled || working;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: inert, busy: working }}
      disabled={inert}
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      hitSlop={6}
      style={{ opacity: disabled && !working ? 0.5 : 1 }}
    >
      {({ pressed }) => (
        <View style={{ borderRadius: 12, backgroundColor: under, paddingBottom: pressed ? 1 : EDGE, marginTop: pressed ? EDGE - 1 : 0, ...depth.shadow }}>
          <View
            style={{
              minHeight: height * scale,
              minWidth: 44,
              borderRadius: 12,
              backgroundImage: face,
              borderTopWidth: 1.5,
              borderTopColor: tone === "dark" ? "rgba(255,255,255,0.2)" : "#FFFFFF",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingHorizontal: 11 * scale,
              overflow: "hidden",
            }}
          >
            {working ? <WorkingSheen color={color} /> : null}
            {icon}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.display, fontSize: textSize * scale, color }}>
              {label}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

/** The plus on "Add". */
export function PlusGlyph({ size, color = "#1F9A55" }: { size: number; color?: string }) {
  const thick = Math.max(2, Math.round(size * 0.24));
  const bar = { position: "absolute" as const, borderRadius: 1, backgroundColor: color };
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ ...bar, left: 0, right: 0, top: (size - thick) / 2, height: thick }} />
      <View style={{ ...bar, top: 0, bottom: 0, left: (size - thick) / 2, width: thick }} />
    </View>
  );
}
