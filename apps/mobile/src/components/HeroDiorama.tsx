/**
 * The hub's centerpiece: the player's EQUIPPED board, pawns and die staged in the
 * table's lamplight — a showcase of real cosmetics, never stock art. The board and
 * pawns are a still-life on one Canvas; the die on the near corner is the game's
 * own, lying on a 6, so it is the one this player rolls (2D, if they chose that).
 * The parent measures and passes the box; lib/homeArt.ts says where things stand.
 */

import { View } from "react-native";
import { BlurMask, Canvas, Group, RoundedRect } from "@shopify/react-native-skia";
import { BoardSurface, PawnShape, plateRadius } from "./Board";
import { Dice } from "./Dice";
import { heroLayout, type HeroLayout } from "../lib/homeArt";
import type { BoardTheme } from "../render/boardThemes";
import type { DiceSkin } from "../render/diceSkins";

/** The casual angle the board was put down at. */
const TILT = -0.05;

interface HeroDioramaProps {
  theme: BoardTheme;
  diceSkin: DiceSkin;
  width: number;
  height: number;
  /** >1 on tablets, where the board fills more of the box. */
  scale?: number;
}

export function HeroDiorama({ theme, diceSkin, width, height, scale = 1 }: HeroDioramaProps) {
  // Skia canvases at zero size on the first frame are a known trap.
  if (width <= 0 || height <= 0) return null;

  const layout = heroLayout(width, height, scale > 1);
  const { die } = layout;
  return (
    // Decoration: nothing here is pressed, and the die would read as a button.
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height }}>
      <BoardScene theme={theme} width={width} height={height} layout={layout} />
      <View style={{ position: "absolute", left: die.x - die.size / 2, top: die.y - die.size / 2 }}>
        <Dice value={6} size={die.size} theme={theme} skin={diceSkin} still muted />
      </View>
    </View>
  );
}

/** The board and the pawns round it, without the die: Preview rolls and moves its own. */
export function BoardScene({ theme, width, height, layout }: { theme: BoardTheme; width: number; height: number; layout: HeroLayout }) {
  const { board, cx, cy, pawns } = layout;
  const r = plateRadius(board);
  const soft = board / 262; // the shadow was drawn for a board this size
  return (
    <Canvas style={{ width, height }}>
      <Group transform={[{ translateX: cx }, { translateY: cy }, { rotate: TILT }, { translateX: -board / 2 }, { translateY: -board / 2 }]}>
        <RoundedRect x={2 * soft} y={10 * soft} width={board - 4 * soft} height={board - 2 * soft} r={r} color="rgba(3,6,24,0.62)">
          <BlurMask blur={11 * soft} style="normal" />
        </RoundedRect>
        <BoardSurface size={board} theme={theme} />
      </Group>
      {pawns.map((p) => (
        <Group key={p.team} transform={[{ translateX: p.x }, { translateY: p.y }]}>
          <PawnShape r={p.r} color={theme.team[p.team]} />
        </Group>
      ))}
    </Canvas>
  );
}
