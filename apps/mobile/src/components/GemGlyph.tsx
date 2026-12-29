/**
 * The gem, wherever one is shown: blue-violet, so it cannot be taken for the gold
 * coin even at 11 points.
 */

import { SquarePiece } from "./HomePiece";

export function GemGlyph({ size = 16 }: { size?: number }) {
  return <SquarePiece name="gem" size={size} />;
}
