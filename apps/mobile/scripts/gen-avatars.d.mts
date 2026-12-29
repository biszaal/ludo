/** Types for gen-avatars.mjs, so the Node test suite can import the catalog. */

export type ChipTone = "pearl" | "slate" | "lilac" | "violet";

export interface AvatarArt {
  id: string;
  /** Display name, for the shop; AVATAR_NAMES must say the same. */
  name: string;
  /** The chip this character sits on. */
  tone: ChipTone;
}

export const CHIP_TONES: Record<ChipTone, string>;
export const AVATARS: AvatarArt[];
export const OUT_DIR: string;
export const OUT_SIZE: number;
export function modelName(id: string): string;
export function shaderSource(): string;
