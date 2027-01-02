/** The second thing a window or a page can do, under or beside the white key. */

import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { Slab } from "./Slab";
import { WorkingSheen } from "./WorkingSheen";
import { font, palette } from "../theme";

/** For what can't be undone: red that can be read on a dark key. */
export const DANGER = "#FF9C93";

interface DarkKeyProps {
  label: string;
  /** What a screen reader says, when it is more than the key has room for. */
  spoken?: string;
  /** Face and under-edge together. */
  height: number;
  scale: number;
  color?: string;
  /** Red to leave a game that goes on without you. */
  tone?: "tile" | "red";
  /** A mark before the words. */
  icon?: ReactNode;
  disabled?: boolean;
  /** Its request is on the way. */
  working?: boolean;
  onPress: () => void;
}

export function DarkKey({ label, spoken = label, height, scale, color = palette.porcelain, tone = "tile", icon, disabled = false, working = false, onPress }: DarkKeyProps) {
  const inert = disabled || working;
  const edge = 5;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ disabled: inert, busy: working }} disabled={inert} onPress={onPress}>
      {({ pressed }) => (
        <Slab rad={18} edge={edge} tone={tone} pressed={pressed} faceStyle={{ minHeight: height - edge, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, overflow: "hidden" }}>
          {working ? <WorkingSheen color={color} /> : null}
          {icon}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.3} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 16 * scale, color, opacity: disabled && !working ? 0.5 : 1 }}>
            {label}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}
