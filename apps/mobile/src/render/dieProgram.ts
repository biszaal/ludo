/**
 * The 3D die's programs, compiled, and what each skin hands them.
 *
 * Shared by the die in play (components/Dice.tsx) and the one held up as a prize
 * (components/PrizeDie.tsx), so a die looks the same before and after getting it.
 */

import { Skia, type SkRuntimeEffect } from "@shopify/react-native-skia";
import { hexRGB, type DiceRenderParams } from "./diceSkins";
import { DIE_PROGRAMS, type DieMaterial } from "./dieShader";

const compiled: Partial<Record<DieMaterial, SkRuntimeEffect | null>> = {};

/** Compiled the first time a die of that kind is seen. */
export function dieProgram(material: DieMaterial): SkRuntimeEffect | null {
  return (compiled[material] ??= Skia.RuntimeEffect.Make(DIE_PROGRAMS[material]));
}

/** A polished die glints a little harder than a matte one. */
export const diePolish = (sp: DiceRenderParams) => (sp.sheen > 0 ? 0.95 : 0.8);

/** What only this material asks for: glass wants its two colours, the ends of
 *  the skin's own gradient, deep first. */
export function materialUniforms(sp: DiceRenderParams): number[] {
  if (sp.material !== "glass") return [];
  const ends = sp.gradient ? [sp.gradient.colors.at(-1)!, sp.gradient.colors[0]!].map(hexRGB) : [sp.faceRGB, sp.faceRGB];
  return ends.flat().map((v) => v / 255);
}
