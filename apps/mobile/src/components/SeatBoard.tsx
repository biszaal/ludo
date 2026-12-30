/**
 * The player's own board, small, with a pawn on every seat that plays. Drawn by the
 * game's own code, so it is the board they will sit down to.
 */

import { useDeferredValue } from "react";
import { BlurMask, Canvas, Group, RoundedRect } from "@shopify/react-native-skia";
import { BoardSurface, PawnShape, plateRadius } from "./Board";
import { YARD_BLOCKS } from "../render/boardLayout";
import type { BoardTheme } from "../render/boardThemes";
import { seatColors } from "@ludo/engine";

const TILT = -0.05;
/** The cells stop a little short of the plate's edge. */
const INSET = 0.94;

export function SeatBoard({ size, seats, theme }: { size: number; seats: 2 | 4; theme: BoardTheme }) {
  // A board is the slowest thing in the window to draw. So the window comes first, and
  // the boards fill in while it is still growing onto the screen.
  const drawn = useDeferredValue(true, false);
  if (size <= 0 || !drawn) return null;
  const n = size * 0.92;
  const at = (cell: number) => n / 2 + ((cell / 15) * n - n / 2) * INSET;
  const pawns = seatColors(seats)
    .map((color) => ({ color, x: at(YARD_BLOCKS[color].col + 3), y: at(YARD_BLOCKS[color].row + 3) }))
    .sort((a, b) => a.y - b.y);
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group transform={[{ translateX: size / 2 }, { translateY: size * 0.52 }, { rotate: TILT }, { translateX: -n / 2 }, { translateY: -n / 2 }]}>
        <RoundedRect x={1} y={n * 0.045} width={n - 2} height={n * 0.98} r={plateRadius(n)} color="rgba(3,6,24,0.55)">
          <BlurMask blur={n * 0.04} style="normal" />
        </RoundedRect>
        <BoardSurface size={n} theme={theme} />
        {pawns.map((p) => (
          <Group key={p.color} transform={[{ translateX: p.x }, { translateY: p.y }]}>
            <PawnShape r={n * 0.125} color={theme.team[p.color]} />
          </Group>
        ))}
      </Group>
    </Canvas>
  );
}
