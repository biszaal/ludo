/**
 * A short fireworks show (~2.6s) behind the winner celebration: four radial
 * bursts, 16 sparks each, driven by one shared value. Skia + Reanimated, no
 * loop, never takes touches (the parent listens for the tap that skips it).
 *
 * A weak phone gets a small show, two bursts of 8 sparks, because the win is
 * the one moment worth paying for there. With the OS / in-app reduce motion
 * setting on it renders nothing: the confetti already carries the win.
 */

import { useEffect, useMemo } from "react";
import { Canvas, Circle, Group } from "@shopify/react-native-skia";
import { Easing, useDerivedValue, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { useEffectsTier } from "../lib/useMotion";
import { FIREWORKS_MS, FULL_SHOW, LIGHT_SHOW, burstProgress, planFireworks, type Burst, type ShowSize } from "../lib/fireworks";

interface FireworksProps {
  width: number;
  height: number;
  colors: string[];
  /** Hold the first burst until the parent is on screen: the celebration fades
   *  in after a delay, and a show that starts at mount is half over by then. */
  delayMs?: number;
}

export function Fireworks({ width, height, colors, delayMs = 0 }: FireworksProps) {
  const tier = useEffectsTier();
  if (tier === "still") return null;
  return <Show width={width} height={height} colors={colors} delayMs={delayMs} show={tier === "full" ? FULL_SHOW : LIGHT_SHOW} />;
}

function Show({ width, height, colors, delayMs = 0, show }: FireworksProps & { show: ShowSize }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(delayMs, withTiming(1, { duration: FIREWORKS_MS, easing: Easing.linear }));
  }, [progress, delayMs]);
  const bursts = useMemo(() => planFireworks(width, height, colors.length, Math.random, show), [width, height, colors.length, show]);

  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
      {bursts.map((b, i) => (
        <BurstView key={i} burst={b} progress={progress} colors={colors} />
      ))}
    </Canvas>
  );
}

function BurstView({ burst, progress, colors }: { burst: Burst; progress: SharedValue<number>; colors: string[] }) {
  const p = useDerivedValue(() => burstProgress(progress.value, burst));
  // Sparks race out then slow down; the whole burst fades over its last half.
  const scale = useDerivedValue(() => 1 - Math.pow(1 - p.value, 3));
  const opacity = useDerivedValue(() => (p.value <= 0 ? 0 : 1 - Math.max(0, (p.value - 0.5) / 0.5)));
  const transform = useDerivedValue(() => [{ translateX: burst.x }, { translateY: burst.y }, { scale: scale.value }]);

  return (
    <Group transform={transform} opacity={opacity}>
      {burst.sparks.map((s, i) => (
        <Circle
          key={i}
          cx={Math.cos(s.angle) * burst.radius * s.reach}
          cy={Math.sin(s.angle) * burst.radius * s.reach}
          r={s.size}
          color={colors[s.colorIndex % colors.length]!}
        />
      ))}
    </Group>
  );
}
