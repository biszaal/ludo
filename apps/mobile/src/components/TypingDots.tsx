/**
 * Three dots that bounce beside a player's avatar while they type in the room
 * chat. Sits where a chat bubble would (board side of the chip) and never takes
 * a touch. With reduced motion the dots stay still.
 */

import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { palette } from "../theme";

/** Clear of the avatar's frame, over the name, for a chip that shows below. */
const BELOW_AVATAR = 66;
const DOT = 7;

function Dot({ index, animate, color = palette.mutedSteel }: { index: number; animate: boolean; color?: string }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    if (!animate) {
      lift.value = 0;
      return;
    }
    lift.value = withDelay(
      index * 140,
      withRepeat(
        withSequence(
          withTiming(-4, { duration: 260, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
          withTiming(0, { duration: 260 }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(lift);
  }, [animate, index, lift]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  return (
    <Animated.View
      style={[{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: color }, style]}
    />
  );
}

/** The dots alone, in flow: for a row that has room for them (the waiting room). */
export function TypingDotsRow({ color = palette.mutedSteel }: { color?: string }) {
  const full = useFullMotion();
  return (
    <View style={{ flexDirection: "row", gap: 5, alignItems: "center", height: 18 }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} animate={full} color={color} />
      ))}
    </View>
  );
}

export function TypingDots({
  align,
  vAlign,
}: {
  /** Which side of the screen the chip sits on; the pill hugs it. */
  align: "left" | "right";
  /** Bottom chips show it above, top chips below, like the chat bubbles. */
  vAlign: "above" | "below";
}) {
  const full = useFullMotion();
  const above = vAlign === "above";
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      entering={FadeIn.duration(120)}
      exiting={FadeOut.duration(160)}
      style={{
        position: "absolute",
        ...(above ? { bottom: "100%", marginBottom: 2 } : { top: BELOW_AVATAR }),
        ...(align === "left" ? { left: 0 } : { right: 0 }),
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 14,
        backgroundColor: "#FFFFFF",
        zIndex: 5,
      }}
    >
      <View style={{ flexDirection: "row", gap: 5 }}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} index={i} animate={full} />
        ))}
      </View>
    </Animated.View>
  );
}
