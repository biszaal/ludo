/**
 * Collected coins and gems flying up to the wallet pills. Drawn by Home over
 * itself, once the card they came from is closing.
 *
 * One clock drives every piece; each reads its own slice of it. Full motion
 * only: Home skips straight to the pills' pulse otherwise.
 */

import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { CoinGlyph } from "./CoinsPill";
import { GemGlyph } from "./GemGlyph";
import type { Point, PrizePoints, ViewRef } from "./GiftNoteSheet";
import { FLIGHT_COUNT, FLIGHT_MS, flightMs, takeOffMs, type Currency } from "../lib/gifts";

const SIZE = 24;

export interface Flight {
  from: PrizePoints;
  to: PrizePoints;
}

/** The currencies this flight can draw: it needs both ends. */
export function flying(f: Flight): Currency[] {
  return (["coin", "gem"] as const).filter((k) => f.from[k] && f.to[k]);
}

export function RewardFlight({ flight, onLand, onDone }: { flight: Flight; onLand: (kind: Currency) => void; onDone: () => void }) {
  const root = useRef<ViewRef>(null);
  // The points are window coordinates; this view may not start at the window's corner.
  const [origin, setOrigin] = useState<Point | null>(null);
  const clock = useSharedValue(0);
  const handlers = useRef({ onLand, onDone });
  handlers.current = { onLand, onDone };

  useEffect(() => {
    if (!origin) return;
    const kinds = flying(flight);
    const total = flightMs(kinds);
    clock.value = withTiming(total, { duration: total, easing: Easing.linear });
    const timers = kinds.map((k) => setTimeout(() => handlers.current.onLand(k), takeOffMs(k, 0) + FLIGHT_MS));
    timers.push(setTimeout(() => handlers.current.onDone(), total));
    return () => timers.forEach(clearTimeout);
  }, [origin, flight, clock]);

  return (
    <View
      ref={root}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={() => {
        const r = root.current?.getBoundingClientRect();
        if (r) setOrigin((o) => o ?? { x: r.x, y: r.y });
      }}
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
    >
      {origin
        ? flying(flight).flatMap((kind) =>
            Array.from({ length: FLIGHT_COUNT[kind] }, (_, i) => (
              <Piece key={`${kind}${i}`} kind={kind} index={i} from={flight.from[kind]!} to={flight.to[kind]!} origin={origin} clock={clock} />
            )),
          )
        : null}
    </View>
  );
}

function Piece({ kind, index, from, to, origin, clock }: { kind: Currency; index: number; from: Point; to: Point; origin: Point; clock: SharedValue<number> }) {
  // Scattered at the start and bowed on the way, fixed for this piece's life.
  const [path] = useState(() => {
    const x0 = from.x - origin.x + (Math.random() - 0.5) * 60;
    const y0 = from.y - origin.y + (Math.random() - 0.5) * 40;
    const x1 = to.x - origin.x;
    const y1 = to.y - origin.y;
    return { x0, y0, x1, y1, bend: (x0 + x1) / 2 + (Math.random() - 0.3) * 120, start: takeOffMs(kind, index) };
  });
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (clock.value - path.start) / FLIGHT_MS));
    const u = t * t * (1.6 - 0.6 * t); // gathers speed towards the wallet
    const a = (1 - u) * (1 - u);
    const b = 2 * u * (1 - u);
    const c = u * u;
    return {
      opacity: t >= 1 ? 0 : 1,
      transform: [
        { translateX: a * path.x0 + b * path.bend + c * path.x1 - SIZE / 2 },
        { translateY: a * path.y0 + b * ((path.y0 + path.y1) / 2) + c * path.y1 - SIZE / 2 },
        { scale: 1 - 0.35 * u },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, style]}>
      {kind === "coin" ? <CoinGlyph size={SIZE} /> : <GemGlyph size={SIZE} />}
    </Animated.View>
  );
}
