/**
 * The thick white key: PLAY, Start game, Join. The one thing on a screen to press, so
 * nothing else is white and this tall. Pressing sinks it without changing its height.
 */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { WorkingSheen } from "./WorkingSheen";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { depth, font, palette } from "../theme";

/** Its under-edge. */
export const KEY_EDGE = 7;

interface WhiteKeyProps {
  /** Face and under-edge together. */
  height: number;
  onPress: () => void;
  /** What a screen reader says, and what the key says unless it has children. */
  label: string;
  textSize?: number;
  /** Not yet: grey, and it takes no press. */
  disabled?: boolean;
  /** Its request is on the way: keeps its colour, takes no second press. */
  working?: boolean;
  rad?: number;
  edge?: number;
  /** A picture before the words. */
  icon?: ReactNode;
  children?: ReactNode;
}

export function WhiteKey({ height, onPress, label, textSize = 19, disabled = false, working = false, rad = 20, edge = KEY_EDGE, icon, children }: WhiteKeyProps) {
  const inert = disabled || working;
  const grey = disabled && !working;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inert, busy: working }}
      disabled={inert}
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
    >
      {({ pressed }) => {
        const down = pressed && !inert;
        return (
          <View
            style={{
              borderRadius: rad,
              backgroundColor: grey ? "#0D1117" : "#97A0B0",
              paddingBottom: down ? 1 : edge,
              marginTop: down ? edge - 1 : 0,
              ...(grey ? null : depth.shadow),
            }}
          >
            <View
              style={{
                height: height - edge,
                borderRadius: rad,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: grey ? palette.liftedSlate : palette.porcelain,
                backgroundImage: grey ? "linear-gradient(#39414F, #2B323E)" : "linear-gradient(#FFFFFF, #E9EDF3)",
                borderTopWidth: 1,
                borderTopColor: grey ? depth.highlight : "rgba(255,255,255,0.6)",
                paddingHorizontal: 10,
                gap: 2,
                overflow: "hidden",
              }}
            >
              {working ? <WorkingSheen color={palette.feltCharcoal} /> : null}
              {children ?? (
                <View style={{ maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 9 }}>
                  {icon}
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.65}
                    maxFontSizeMultiplier={1.2}
                    style={{ flexShrink: 1, fontFamily: font.display, fontSize: textSize, color: grey ? palette.mutedSteel : palette.feltCharcoal }}
                  >
                    {label}
                  </Text>
                </View>
              )}
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}
