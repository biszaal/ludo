/**
 * A die at rest, drawn as a composable Skia group — the still-life shared by
 * the hero diorama (and formerly ModeCard's card art). Flat colors only: a
 * still die never tumbles, so shaped pips/gradients/glow would be wasted here.
 */

import { Circle, Group, RoundedRect } from "@shopify/react-native-skia";
import type { BoardTheme } from "../render/boardThemes";
import { DEFAULT_DIE, hexRGB, type DiceSkin } from "../render/diceSkins";

/** Pip centers on a unit face for a rolled 6 (mirrors Dice.tsx PIP_XY). */
const SIX_PIPS: [number, number][] = [
  [0.26, 0.22], [0.74, 0.22], [0.26, 0.5], [0.74, 0.5], [0.26, 0.78], [0.74, 0.78],
];

/** Flat face/pip colors for a still die: the equipped skin's colors when set,
 *  else the default die. Deliberately independent of the board theme — see
 *  DEFAULT_DIE. `theme` is kept in the signature so callers reading a themed
 *  surface don't have to change; it no longer affects the die. A clear skin's
 *  face comes back translucent (DiceSkin.clarity) — a glass die drawn solid
 *  would be a white block with white pips on it. */
export function stillDieColors(
  diceSkin: DiceSkin | undefined,
  _theme?: BoardTheme,
): { face: string; pip: string } {
  // One flat colour has to stand for the whole die. For glass and metal that is
  // the middle of the gradient: the light end is a highlight, not the material.
  const middle = diceSkin?.clarity || diceSkin?.metal ? 1 : 0;
  const face = diceSkin?.face
    ? diceSkin.face.type === "solid"
      ? diceSkin.face.color
      : diceSkin.face.colors[middle]!
    : DEFAULT_DIE.face;
  const pip = diceSkin?.pip?.color ?? DEFAULT_DIE.pip;
  if (diceSkin?.clarity) {
    const [r, g, b] = hexRGB(face);
    return { face: `rgba(${r},${g},${b},${1 - diceSkin.clarity})`, pip };
  }
  return { face, pip };
}

/** The die itself, centered on (0,0) — position it with a wrapping Group. */
export function DieStill({ size, face, pip }: { size: number; face: string; pip: string }) {
  return (
    <Group>
      <Group transform={[{ translateY: size * 0.62 }, { scaleY: 0.35 }]}>
        <Circle cx={0} cy={0} r={size * 0.58} color="rgba(0,0,0,0.28)" />
      </Group>
      <RoundedRect x={-size / 2} y={-size / 2} width={size} height={size} r={size * 0.24} color={face} />
      <RoundedRect
        x={-size / 2}
        y={-size / 2}
        width={size}
        height={size}
        r={size * 0.24}
        color="rgba(0,0,0,0.22)"
        style="stroke"
        strokeWidth={1.2}
      />
      {SIX_PIPS.map(([px, py], i) => (
        <Circle key={i} cx={(px - 0.5) * size} cy={(py - 0.5) * size} r={size * 0.09} color={pip} />
      ))}
    </Group>
  );
}
