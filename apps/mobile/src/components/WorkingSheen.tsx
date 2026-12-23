/**
 * "Your tap was taken, the server is on it." A soft sheen that breathes over
 * the face of the button or row that was pressed, for as long as its request
 * is in flight.
 *
 * This is the Doherty threshold answered honestly: the screen responds within
 * a frame, but the result (coins, a name, a sign-in) is never shown before the
 * server confirms it. It replaces greying the pressed button out, which read
 * as "you can't", the opposite of "working on it".
 *
 * Not a spinner (DESIGN.md §7 bans those): an opacity loop only, the same
 * vocabulary as the skeleton sheen. On reduced motion it holds still at a
 * steady tint; the button's label ("Claiming…") still says what is happening.
 *
 * Absolutely positioned: the parent must clip it (overflow hidden, as
 * Surface3D's face and Button's face do) and render it before its content so
 * it sits under the label.
 */

import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";

const CYCLE_MS = 900;
const LOW = 0.04;
const HIGH = 0.18;
const STILL = 0.1;

export function WorkingSheen({ color }: { color: string }) {
  const full = useFullMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    if (!full) return;
    t.value = withRepeat(withTiming(1, { duration: CYCLE_MS, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(t);
  }, [full, t]);

  const style = useAnimatedStyle(() => ({ opacity: full ? LOW + (HIGH - LOW) * t.value : STILL }));

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]}
    />
  );
}
