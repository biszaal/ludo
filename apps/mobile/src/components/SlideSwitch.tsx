/** Two or three choices in a groove, with a blue key that slides to the one picked. */

import { useEffect, type ReactNode } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useEffectsTier } from "../lib/useMotion";
import { font, palette } from "../theme";

interface SlideSwitchProps<K extends string> {
  options: { key: K; label: string; picture?: ReactNode }[];
  chosen: K;
  /** Of the whole groove. */
  width: number;
  scale: number;
  onChoose: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}

export function SlideSwitch<K extends string>({ options, chosen, width, scale, onChoose, style }: SlideSwitchProps<K>) {
  const still = useEffectsTier() === "still";
  const at = options.findIndex((o) => o.key === chosen);
  const each = (width - 8) / options.length;
  const slide = useSharedValue(at);
  useEffect(() => {
    slide.value = still ? at : withTiming(at, { duration: 280, easing: Easing.bezier(0.3, 1.35, 0.5, 1) });
  }, [at, still, slide]);
  const key = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value * each }] }));
  return (
    <View
      accessibilityRole="tablist"
      style={[{ width, height: 46 * scale, borderRadius: 16, backgroundColor: "#0F1318", borderTopWidth: 1.5, borderTopColor: "#080A0E", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" }, style]}
    >
      <Animated.View style={[{ position: "absolute", left: 4, top: 3, bottom: 3, width: each, borderRadius: 12, backgroundColor: "#1A2963", paddingBottom: 3 }, key]}>
        <View style={{ flex: 1, borderRadius: 12, backgroundImage: "linear-gradient(#5B7BF0, #3551BE)", borderTopWidth: 1.5, borderTopColor: "rgba(255,255,255,0.35)" }} />
      </Animated.View>
      <View style={{ flex: 1, flexDirection: "row", paddingHorizontal: 4, paddingBottom: 3 }}>
        {options.map(({ key: k, label, picture }) => (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: k === chosen }}
            onPress={() => onChoose(k)}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 3 }}
          >
            {picture}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              maxFontSizeMultiplier={1.15}
              style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: (picture ? 13.5 : 15) * scale, color: k === chosen ? palette.porcelain : palette.mutedSteel }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
