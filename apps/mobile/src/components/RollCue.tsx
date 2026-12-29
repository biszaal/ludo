/**
 * The first-roll cue around a die: a ring that pulses out from behind it while
 * a player who has never rolled is looking at their own turn (lib/rollCue.ts).
 *
 * It wraps the die rather than living inside Dice: the ring is a plain view
 * transform on the compositor, so it costs the die's Skia picture nothing, and
 * Dice keeps its one job. The ring sits behind the die and takes no touches,
 * so the tap still lands on the die.
 *
 * Reduced motion (the OS setting, the player's choice, or a phone on the
 * reduced budget) gets a still ring: the cue matters most on exactly the
 * budget Androids that run reduced, so it must not vanish there.
 */

import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { DIE_SHAPE } from "../render/dieRoll";
import { useSettings } from "../store/settingsStore";
import { palette } from "../theme";

/** One pulse, edge to fade, in ms. Slow enough to read as "here", not alarm. */
const PULSE_MS = 1100;
/** How much bigger the ring gets as it runs out. */
const PULSE_REACH = 0.45;

export function RollCue({ active, size, children }: { active: boolean; size: number; children: ReactNode }) {
  const fullMotion = useFullMotion();
  const shape = DIE_SHAPE[useSettings((s) => s.diceStyle)];
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!active || !fullMotion) {
      cancelAnimation(pulse);
      pulse.value = 0;
      return;
    }
    pulse.value = 0;
    // Never: useFullMotion has already weighed the phone's Reduce Motion, and a
    // player who turned animation on in the app has overruled it. Left to
    // follow the phone, the pulse would jump to its end, where the ring is
    // fully faded, and they would see no ring at all.
    pulse.value = withRepeat(
      withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
      -1,
      false,
      undefined,
      ReduceMotion.Never,
    );
    return () => cancelAnimation(pulse);
  }, [active, fullMotion, pulse]);

  const ringStyle = useAnimatedStyle(() =>
    fullMotion
      ? // Squared fade: the ring stays bright through most of its travel, so
        // the eye catches it moving out rather than only at the die's edge,
        // where it blends into a white die.
        { opacity: 0.95 * (1 - pulse.value * pulse.value), transform: [{ scale: 1 + PULSE_REACH * pulse.value }] }
      : { opacity: 0.85, transform: [{ scale: shape.ringStill }] },
  );

  const across = Math.round(size * shape.ring);
  return (
    <View style={{ width: size, height: size }}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: (size - across) / 2,
              top: (size - across) / 2,
              width: across,
              height: across,
              borderRadius: across * shape.ringCorner,
              borderWidth: Math.max(2, Math.round(size * 0.05)),
              borderColor: palette.porcelain,
            },
            ringStyle,
          ]}
        />
      ) : null}
      {children}
    </View>
  );
}
