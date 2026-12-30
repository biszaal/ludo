/**
 * What each die sounds like, and which dice may hold sounds at once. Pure, so it
 * tests in Node; lib/sound.ts owns the players.
 *
 * A roll is a rattle as the die leaves the hand and a landing as it hits the
 * table, in two files, because an online die stays in the air until the server
 * answers. scripts/mix-dice-sounds.py makes them.
 */

import type { DiceSkinId } from "../render/diceSkins";

export type DiceTone = "wood" | "metal" | "glass" | "stone" | "plastic";
export type DiceClip = `${DiceTone}-${"rattle" | "land1" | "land2"}`;

/** What a skin is made of, to the ear. Ceramic counts as stone. */
export const DICE_TONES: Record<DiceSkinId, DiceTone> = {
  walnut: "wood",
  voyager: "wood",
  oxblood: "wood",
  urushi: "wood",

  sovereign: "metal",
  gold: "metal",
  bullion: "metal",
  titanium: "metal",
  bloom: "metal",

  glacier: "glass",
  diamond: "glass",
  prism: "glass",
  "obsidian-king": "glass",
  galaxy: "glass",

  riverstone: "stone",
  marble: "stone",
  celadon: "stone",
  jade: "stone",
  lapis: "stone",
  ivory: "stone",
  ember: "stone",

  classic: "plastic",
  cherry: "plastic",
  mint: "plastic",
  midnight: "plastic",
  bubblegum: "plastic",
  neon: "plastic",
  carbon: "plastic",
  herbarium: "plastic",
  amber: "plastic",
};

/** One for each seat. */
export const MAX_TONES = 4;

/** Mark a material as the newest in use, oldest first, letting go of the one
 *  unused longest when there are too many. */
export function touchTone(kept: readonly DiceTone[], tone: DiceTone): DiceTone[] {
  return [...kept.filter((k) => k !== tone), tone].slice(-MAX_TONES);
}

/**
 * The files to hold a player for. Each player is work for Android's main thread
 * and one of the 40 audio tracks an app gets (see lib/soundPool), so this stays
 * at eight or fewer: with three or four materials at the table the second landing
 * goes, because the dice already sound different from each other.
 */
export function clipsFor(kept: readonly DiceTone[]): DiceClip[] {
  return kept.flatMap((tone): DiceClip[] =>
    kept.length > 2 ? [`${tone}-rattle`, `${tone}-land1`] : [`${tone}-rattle`, `${tone}-land1`, `${tone}-land2`],
  );
}

/** How long after a landing begins to ask for its sound, so that it is heard as
 *  the die hits. `hitAt` is the share of the landing at which it does. */
export function dieHitDelayMs(ms: number, hitAt: number, leadMs: number): number {
  return Math.max(0, ms * hitAt - leadMs);
}
