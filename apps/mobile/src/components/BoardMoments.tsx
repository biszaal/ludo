/**
 * The board's celebrations, drawn: a ring where a pawn lands or is captured, a
 * few sparks, the centre lighting up when a pawn gets home, and your yard
 * brightening when your turn comes round. render/boardMoments.ts decides which
 * and when; this only draws.
 *
 * Everything here goes inside the pawn layer's own Skia canvas, in two passes:
 * "under" the pawns (rings and washes, so a pawn stands on its ring) and "over"
 * them (sparks). A canvas of its own would be simpler to place and is exactly
 * what a weak phone cannot take in the middle of a hop.
 *
 * What moves depends on the tier: full gets everything, light keeps the rings,
 * the washes and a few sparks, and still only fades — nothing on it travels.
 */

import { memo, useEffect, useState } from "react";
import { Circle, Group, RadialGradient, RoundedRect, vec } from "@shopify/react-native-skia";
import {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { Color, GameState } from "@ludo/engine";
import type { EffectsTier } from "../lib/motionTier";
import {
  MOMENT_MS,
  advanceTrail,
  sparksFor,
  startTrail,
  type LiveMoment,
  type MomentTrail,
} from "../render/boardMoments";
import { YARD_BLOCKS, tokenCenterPx, yardGeometry } from "../render/boardLayout";
import type { BoardTheme } from "../render/boardThemes";
import { palette, shade } from "../theme";

/** The board's moments for `state`. Derived while rendering, so an effect and
 *  the hop it belongs to are mounted by the same commit and start together. */
export function useBoardMoments(state: GameState, me: Color | undefined): MomentTrail {
  const [trail, setTrail] = useState(() => startTrail(state));
  if (trail.state === state) return trail;
  const next = advanceTrail(trail, state, me, Date.now());
  setTrail(next);
  return next;
}

type Point = { x: number; y: number };

interface BoardMomentsProps {
  layer: "under" | "over";
  moments: readonly LiveMoment[];
  tier: EffectsTier;
  theme: BoardTheme;
  /** One cell, before the board's inset. */
  cell: number;
  /** The board's inset, for lengths; `toScreen` already applies it to points. */
  scale: number;
  /** A logical board point as drawn: turned to the player's view, and inset. */
  toScreen: (x: number, y: number) => Point;
}

export const BoardMoments = memo(function BoardMoments({ layer, moments, ...rest }: BoardMomentsProps) {
  return (
    <Group>
      {moments.map((m) =>
        layer === "under" ? <Under key={m.id} moment={m} {...rest} /> : <Over key={m.id} moment={m} {...rest} />,
      )}
    </Group>
  );
});

type MomentProps = Omit<BoardMomentsProps, "layer" | "moments"> & { moment: LiveMoment };

/** 0 until the pawn lands, then 0 to 1 across the effect. */
function useProgress(moment: LiveMoment): SharedValue<number> {
  const t = useSharedValue(0);
  const { delayMs, kind } = moment;
  useEffect(() => {
    // Never: the tier has already weighed the phone's Reduce Motion, and on
    // "still" what is left is a fade. Following the phone here would jump to
    // the end and show nothing.
    t.value = withDelay(
      delayMs,
      withTiming(1, { duration: MOMENT_MS[kind], easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      ReduceMotion.Never,
    );
    return () => cancelAnimation(t);
  }, [t, delayMs, kind]);
  return t;
}

function Under({ moment, tier, theme, cell, scale, toScreen }: MomentProps) {
  const color = theme.team[moment.color];
  if (moment.kind === "turn") {
    const { col, row, size } = YARD_BLOCKS[moment.color];
    const c = toScreen((col + size / 2) * cell, (row + size / 2) * cell);
    const yard = yardGeometry(cell, size);
    return (
      <YardWash moment={moment} c={c} w={yard.w * scale} r={yard.r * scale} round={theme.yardStyle === "disc"} line={cell * 0.14} />
    );
  }
  if (moment.kind === "home") {
    return <CentreWash moment={moment} c={toScreen(7.5 * cell, 7.5 * cell)} w={3 * cell * scale} color={color} />;
  }
  const at = tokenCenterPx(moment.color, moment.position, 0, cell);
  return <Ring moment={moment} c={toScreen(at.x, at.y)} color={color} cell={cell * scale} tier={tier} />;
}

/** A ring running out from under the pawn. On "still" it stays put and fades. */
function Ring({ moment, c, color, cell, tier }: { moment: LiveMoment; c: Point; color: string; cell: number; tier: EffectsTier }) {
  const t = useProgress(moment);
  const still = tier === "still";
  const from = cell * 0.45;
  const reach = cell * (moment.kind === "capture" ? 0.85 : 0.6);
  const r = useDerivedValue(() => (still ? from + reach * 0.35 : from + reach * (1 - Math.pow(1 - t.value, 3))));
  const opacity = useDerivedValue(() => {
    if (t.value <= 0) return 0;
    return still ? Math.sin(Math.PI * t.value) : 1 - t.value * t.value;
  });
  return (
    <Group opacity={opacity}>
      {/* A dark edge first: the seat's colour alone disappears on its own start
          square, and a pale ring disappears on a pale track. */}
      {tier === "full" ? <Circle cx={c.x} cy={c.y} r={r} color={shade(color, -0.45)} style="stroke" strokeWidth={cell * 0.24} /> : null}
      <Circle cx={c.x} cy={c.y} r={r} color={shade(color, 0.35)} style="stroke" strokeWidth={cell * 0.14} />
    </Group>
  );
}

/** The centre filling with the seat's colour as one of its pawns gets home. */
function CentreWash({ moment, c, w, color }: { moment: LiveMoment; c: Point; w: number; color: string }) {
  const t = useProgress(moment);
  // Up fast as the pawn lands, held a moment, then a slow fall: a light coming
  // on, not a flash. Solid at the top, or the other three seats' colours show
  // through and turn it to mud.
  const opacity = useDerivedValue(() => (t.value < 0.15 ? t.value / 0.15 : Math.min(1, (1 - t.value) / 0.55)));
  return (
    <Group opacity={opacity}>
      <RoundedRect x={c.x - w / 2} y={c.y - w / 2} width={w} height={w} r={w * 0.06}>
        <RadialGradient c={vec(c.x, c.y)} r={w * 0.7} colors={[shade(color, 0.22), color]} />
      </RoundedRect>
      <RoundedRect
        x={c.x - w / 2}
        y={c.y - w / 2}
        width={w}
        height={w}
        r={w * 0.06}
        color={palette.porcelain}
        style="stroke"
        strokeWidth={w * 0.03}
      />
    </Group>
  );
}

/** One soft brightening of the whole yard: a line of light just inside its edge.
 *  Mostly line and little fill, because a yard washed in white reads as faded,
 *  which is how a game says "not you". */
function YardWash({ moment, c, w, r, round, line }: { moment: LiveMoment; c: Point; w: number; r: number; round: boolean; line: number }) {
  const t = useProgress(moment);
  const opacity = useDerivedValue(() => Math.sin(Math.PI * t.value));
  const inner = w - line * 3;
  const inset = w * 0.47 - line * 1.5;
  return (
    <Group opacity={opacity}>
      {round ? (
        <>
          <Circle cx={c.x} cy={c.y} r={w * 0.47} color={palette.porcelain} opacity={0.14} />
          <Circle cx={c.x} cy={c.y} r={inset} color={palette.porcelain} style="stroke" strokeWidth={line} />
        </>
      ) : (
        <>
          <RoundedRect x={c.x - w / 2} y={c.y - w / 2} width={w} height={w} r={r} color={palette.porcelain} opacity={0.14} />
          <RoundedRect
            x={c.x - inner / 2}
            y={c.y - inner / 2}
            width={inner}
            height={inner}
            r={Math.max(0, r - line)}
            color={palette.porcelain}
            style="stroke"
            strokeWidth={line}
          />
        </>
      )}
    </Group>
  );
}

function Over({ moment, tier, theme, cell, scale, toScreen }: MomentProps) {
  const sparks = sparksFor(moment.kind, tier);
  if (sparks.length === 0) return null;
  const at = moment.kind === "home" ? { x: 7.5 * cell, y: 7.5 * cell } : tokenCenterPx(moment.color, moment.position, 0, cell);
  const reach = cell * scale * (moment.kind === "home" ? 3 : 2.5);
  return <Sparks moment={moment} c={toScreen(at.x, at.y)} reach={reach} color={theme.team[moment.color]} tier={tier} />;
}

function Sparks({ moment, c, reach, color, tier }: { moment: LiveMoment; c: Point; reach: number; color: string; tier: EffectsTier }) {
  const t = useProgress(moment);
  const transform = useDerivedValue(() => [
    { translateX: c.x },
    { translateY: c.y },
    { scale: 1 - Math.pow(1 - t.value, 3) },
  ]);
  const opacity = useDerivedValue(() => (t.value <= 0 ? 0 : 1 - Math.max(0, (t.value - 0.45) / 0.55)));
  const light = shade(color, 0.45);
  return (
    <Group transform={transform} opacity={opacity}>
      {sparksFor(moment.kind, tier).map((s, i) => (
        <Circle key={i} cx={s.x * reach} cy={s.y * reach} r={s.r * reach} color={i % 3 === 0 ? light : color} />
      ))}
    </Group>
  );
}
