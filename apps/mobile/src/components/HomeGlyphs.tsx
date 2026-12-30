/**
 * Drawn glyphs for rows and sheets — pure Skia shapes. No icon fonts, no emojis.
 * (The Home hub's own pieces are pictures: HomePiece.tsx.)
 * They take a `size` in points.
 */

import { Canvas, Circle, Group, Path } from "@shopify/react-native-skia";
import { palette } from "../theme";

/** Friends: two pawn silhouettes, the rear one a step back and dimmer. */
export function PeopleGlyph({ size, color = palette.mutedSteel }: { size: number; color?: string }) {
  const s = size;
  // Children take their fill from the wrapping Group's paint.
  const pawn = (cx: number, cy: number, r: number) => (
    <>
      <Circle cx={cx} cy={cy - r * 1.35} r={r * 0.62} />
      <Path
        path={`M ${cx - r} ${cy + r * 0.9} Q ${cx - r * 0.5} ${cy - r * 0.9} ${cx} ${cy - r * 0.9} Q ${cx + r * 0.5} ${cy - r * 0.9} ${cx + r} ${cy + r * 0.9} Z`}
      />
    </>
  );
  return (
    <Canvas style={{ width: s, height: s }}>
      <Group color={color} opacity={0.55}>{pawn(s * 0.66, s * 0.6, s * 0.24)}</Group>
      <Group color={color}>{pawn(s * 0.38, s * 0.66, s * 0.3)}</Group>
    </Canvas>
  );
}

/** A pencil: this can be changed. */
export function PenGlyph({ size, color = palette.porcelain }: { size: number; color?: string }) {
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group transform={[{ scale: size / 16 }]}>
        <Path path="M10.5 2.5L13.5 5.5L6 13L2.2 13.8L3 10Z" style="stroke" strokeWidth={2.2} strokeJoin="round" strokeCap="round" color={color} />
      </Group>
    </Canvas>
  );
}
