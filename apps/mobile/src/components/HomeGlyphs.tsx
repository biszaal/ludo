/**
 * Drawn glyphs for rows and sheets — pure Skia shapes. No icon fonts, no emojis.
 * (The Home hub's own pieces are pictures: HomePiece.tsx.)
 * They take a `size` in points.
 */

import { Canvas, Group, Path } from "@shopify/react-native-skia";
import { palette } from "../theme";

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
