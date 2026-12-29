/**
 * The room code: one ordinary text field, unseen, over four boxes. Each letter typed
 * turns its box into a white key. Pasting, the keyboard and screen readers see only
 * the field.
 */

import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { CODE_LENGTH, cleanCode } from "../lib/roomCode";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const RAD = 14;
const EDGE = 4;

interface CodeFieldProps {
  value: string;
  onChange: (code: string) => void;
  /** One box's width, the space between two, and their height. */
  box: number;
  gap: number;
  height: number;
  scale: number;
}

export function CodeField({ value, onChange, box, gap, height, scale }: CodeFieldProps) {
  const t = useT();
  const [focused, setFocused] = useState(false);
  const next = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <View style={{ width: box * CODE_LENGTH + gap * (CODE_LENGTH - 1), height }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap }}>
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const letter = value[i];
          const here = focused && i === next;
          return (
            <View
              key={i}
              style={{
                width: box,
                height,
                borderRadius: RAD,
                // Typed: a key standing up. Empty: a well in the card.
                paddingBottom: letter ? EDGE : 0,
                backgroundColor: letter ? "#97A0B0" : "#11151B",
              }}
            >
              <View
                style={{
                  flex: 1,
                  borderRadius: RAD,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: letter ? 0 : here ? 2 : 1,
                  borderColor: here ? palette.porcelain : "rgba(255,255,255,0.10)",
                  ...(letter ? { backgroundImage: "linear-gradient(#FFFFFF, #E4E9F1)" } : { boxShadow: "inset 0 3px 6px rgba(0,0,0,0.55)" }),
                }}
              >
                <Text allowFontScaling={false} style={{ fontFamily: font.mono, fontSize: Math.min(25 * scale, box * 0.55), color: letter ? palette.feltCharcoal : "#5A6475" }}>
                  {letter ?? "CODE"[i]}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      {/* Its letters are all but clear. Not the whole field, because iOS gives no touches to
          a view at zero opacity, and not "transparent", which Android takes for no colour and
          draws in black. */}
      <TextInput
        accessibilityLabel={t("lobby.roomCode")}
        value={value}
        onChangeText={(text) => onChange(cleanCode(text))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="characters"
        autoCorrect={false}
        spellCheck={false}
        maxLength={CODE_LENGTH}
        caretHidden
        selectionColor="transparent"
        underlineColorAndroid="transparent"
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, padding: 0, color: "rgba(255,255,255,0.01)", backgroundColor: "transparent", fontSize: 16, letterSpacing: 0, textAlign: "center" }}
      />
    </View>
  );
}
