/**
 * The player's pawn on the daily road. Given a new place to stand it hops there, as a
 * pawn does on the board; with reduced motion it is simply there.
 */

import { useEffect, useRef } from "react";
import { Canvas, Group } from "@shopify/react-native-skia";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { PawnShape } from "./Board";

/** The pawn's red, like the road's, is not the board's. */
const RED = "#FF6B8A";

const HOP_MS = 560;
/** It is in the air for this part of the hop, and squashes a little before and after. */
const UP = 0.16;
const DOWN = 0.86;
const LIFT = 46;

/** The box the pawn is drawn in, against its width, and how far down it the foot is. */
const TALL = 130 / 90;
const FOOT = 80 / 90;
/** Room at each side for its shadow, against its width. */
const SIDE = 0.35;

export interface Stand {
  /** The pawn's foot. */
  x: number;
  y: number;
  /** Its size against `width`. */
  scale: number;
}

interface RoadPawnProps {
  width: number;
  at: Stand;
  /** False to go there at once. */
  hops: boolean;
  /** Drawn, but waiting out of sight. */
  hidden?: boolean;
  /** Its foot is down, and then: it has stopped moving. */
  onLand?: () => void;
  onRest?: () => void;
}

export function RoadPawn({ width, at, hops, hidden = false, onLand, onRest }: RoadPawnProps) {
  const from = useSharedValue(at);
  const to = useSharedValue(at);
  const go = useSharedValue(1);
  const was = useRef(at);
  const calls = useRef({ onLand, onRest });
  calls.current = { onLand, onRest };

  useEffect(() => {
    const left = was.current;
    was.current = at;
    if (left.x === at.x && left.y === at.y && left.scale === at.scale) return;
    from.value = left;
    to.value = at;
    if (!hops) {
      go.value = 1;
      calls.current.onLand?.();
      calls.current.onRest?.();
      return;
    }
    go.value = 0;
    go.value = withTiming(1, { duration: HOP_MS, easing: Easing.linear });
    const timers = [setTimeout(() => calls.current.onLand?.(), HOP_MS * DOWN), setTimeout(() => calls.current.onRest?.(), HOP_MS)];
    return () => timers.forEach(clearTimeout);
    // Only a new place makes it hop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.x, at.y, at.scale]);

  const height = width * TALL;
  const lift = (LIFT * width) / 46;
  const style = useAnimatedStyle(() => {
    const t = go.value;
    const u = Math.min(1, Math.max(0, (t - UP) / (DOWN - UP)));
    const [a, b] = [from.value, to.value];
    const scale = a.scale + (b.scale - a.scale) * u;
    return {
      transform: [
        { translateX: a.x + (b.x - a.x) * u - width / 2 },
        { translateY: a.y + (b.y - a.y) * u - 4 * lift * u * (1 - u) - width * FOOT },
        { scaleX: scale * interpolate(t, [0, UP, 0.5, DOWN, 1], [1, 1.08, 0.96, 1.1, 1]) },
        { scaleY: scale * interpolate(t, [0, UP, 0.5, DOWN, 1], [1, 0.9, 1.06, 0.88, 1]) },
      ],
    };
  });

  return (
    // collapsable: a flattened parent leaves a Skia canvas inside it blank.
    <Animated.View
      collapsable={false}
      pointerEvents="none"
      style={[
        { position: "absolute", left: 0, top: 0, width, height, elevation: 8, opacity: hidden ? 0 : 1, transformOrigin: ["50%", width * FOOT, 0] },
        style,
      ]}
    >
      <Canvas style={{ position: "absolute", left: -width * SIDE, width: width * (1 + 2 * SIDE), height }}>
        <Group transform={[{ translateX: width * (0.5 + SIDE) }, { translateY: width * FOOT }]}>
          <PawnShape r={width * 0.4} color={RED} />
        </Group>
      </Canvas>
    </Animated.View>
  );
}
