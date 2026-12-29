/**
 * What a six does to the die: a small pop as it stops turning, and one gold
 * ring running out from behind it. lib/sixCue.ts decides whether it plays.
 *
 * It wraps the die, like RollCue, so both halves are plain view transforms on
 * the compositor and the die's own Skia picture is not touched. The die says
 * when it starts to land and how long that takes; nothing here re-renders the
 * game screen.
 *
 * The ring is the light half and plays everywhere. The pop is for phones that
 * have not asked for stillness; there the ring holds its place and fades.
 */

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { soundLeadMs } from "../lib/moveTiming";
import type { SixCue as Cue } from "../lib/sixCue";
import { playSound } from "../lib/sound";
import { useEffectsTier } from "../lib/useMotion";
import { DIE_SHAPE } from "../render/dieRoll";
import { useSettings } from "../store/settingsStore";

const RING_MS = 520;
/** How much bigger the ring gets as it runs out. */
const RING_REACH = 0.55;
const POP = 0.12;
const GOLD = "#F5C542";
const NEVER = ReduceMotion.Never;

interface SixCueProps {
  size: number;
  /** Whether this landing is worth celebrating, asked as the die starts to land. */
  cueFor: (value: number) => Cue;
  /** Hands the die its `onLanding`; the same function on every render. */
  children: (onLanding: (value: number, ms: number) => void) => ReactNode;
}

export function SixCue({ size, cueFor, children }: SixCueProps) {
  const tier = useEffectsTier();
  const shape = DIE_SHAPE[useSettings((s) => s.diceStyle)];
  const ring = useSharedValue(0);
  const pop = useSharedValue(0);
  const still = tier === "still";

  // Read when the die lands, not when it was rendered.
  const latest = useRef({ cueFor, still });
  latest.current = { cueFor, still };
  const chime = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (chime.current) clearTimeout(chime.current);
  }, []);

  const onLanding = useCallback(
    (value: number, ms: number) => {
      const cue = latest.current.cueFor(value);
      if (!cue.show) return;
      ring.value = 0;
      ring.value = withDelay(ms, withTiming(1, { duration: RING_MS, easing: Easing.linear, reduceMotion: NEVER }), NEVER);
      if (!latest.current.still) {
        pop.value = withDelay(
          ms,
          withSequence(
            withTiming(1, { duration: 110, easing: Easing.out(Easing.quad), reduceMotion: NEVER }),
            withTiming(0, { duration: 200, easing: Easing.inOut(Easing.quad), reduceMotion: NEVER }),
          ),
          NEVER,
        );
      }
      // Asked for early so it is HEARD as the die stops (lib/moveTiming).
      if (cue.sound) {
        if (chime.current) clearTimeout(chime.current);
        chime.current = setTimeout(() => playSound("six"), Math.max(0, ms - soundLeadMs()));
      }
    },
    [ring, pop],
  );

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + POP * pop.value }] }));
  const ringStyle = useAnimatedStyle(() => {
    const t = ring.value;
    if (t <= 0 || t >= 1) return { opacity: 0, transform: [{ scale: 1 }] };
    if (still) return { opacity: Math.sin(Math.PI * t), transform: [{ scale: shape.ringStill }] };
    return { opacity: 1 - t * t, transform: [{ scale: 1 + RING_REACH * (1 - Math.pow(1 - t, 3)) }] };
  });

  const across = Math.round(size * shape.ring);
  return (
    <Animated.View style={[{ width: size, height: size }, popStyle]}>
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
            borderWidth: Math.max(2, Math.round(size * 0.07)),
            borderColor: GOLD,
          },
          ringStyle,
        ]}
      />
      {children(onLanding)}
    </Animated.View>
  );
}
