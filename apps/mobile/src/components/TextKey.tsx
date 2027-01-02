/** Words that can be pressed: the quietest thing a page or a window offers. */

import { Pressable, Text } from "react-native";
import { font } from "../theme";

interface TextKeyProps {
  label: string;
  scale: number;
  color?: string;
  disabled?: boolean;
  onPress: () => void;
}

export function TextKey({ label, scale, color = "#C3CBD8", disabled = false, onPress }: TextKeyProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ alignSelf: "center", paddingVertical: 7, paddingHorizontal: 6, opacity: pressed ? 0.6 : 1 })}
    >
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14 * scale, color, textAlign: "center" }}>
        {label}
      </Text>
    </Pressable>
  );
}
