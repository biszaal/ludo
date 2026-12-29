/**
 * Avatar catalog — the ids the app knows, and nothing about how they look.
 *
 * The characters are 3D models in scripts/avatar3d/shader.glsl, which
 * scripts/gen-avatars.mjs draws to assets/images/avatars/<id>.webp;
 * render/avatarImages.ts maps an id to its image. Splitting it that way keeps
 * this module dependency-free (like
 * boardThemes.ts and diceSkins.ts) so the cosmetics catalog and the Node unit
 * tests can read the id set without pulling in a binary asset.
 *
 * Avatar ids are stable slugs stored in the profile (and the Supabase profiles
 * table); LEGACY_IDS keeps profiles saved under the old geometric-motif ids
 * pointing at a stable face.
 */

/** In shop order: cheapest first, coins then gems. The new ones lead their price. */
export const AVATAR_IDS = [
  // Free
  "leo",
  "ribbit",
  "zara",
  "sunny",
  "coco",
  // 300 coins
  "bao",
  "chiku",
  "mochi",
  "rex",
  "nina",
  "milo",
  "ivy",
  // 500 coins
  "pip",
  "rusty",
  "gaju",
  "ace",
  "ruby",
  "bruno",
  "kito",
  // 800 to 12,000 coins
  "sheru",
  "hoot",
  "momo",
  "tashi",
  "yakku",
  "bolt",
  "rana",
  "laurel",
  "mira",
  "sylva",
  "saga",
  // 20,000 coins and up
  "prince-ribbit",
  "draco",
  "diya",
  "shadow",
  "pharo",
  "maharaja",
  "regis",
  "rani",
  "raja",
  // Gems
  "lotl",
  "nova",
  "onyx",
  "onyx-ii",
  "pixie",
  "frost",
  "astra",
  "vega",
  "selene",
  "mayur",
  "solis",
  "ember",
  "himal",
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

/** For an id this app does not know, or none. A new player gets a random face. */
export const DEFAULT_AVATAR_ID: AvatarId = "leo";

/** The ones that cost nothing (the test checks this against the catalog). */
export const FREE_AVATARS = ["leo", "ribbit", "zara", "sunny", "coco"] as const satisfies readonly AvatarId[];

/** A new player's first face. Everyone used to start as Leo, and 4 in 5 never changed. */
export function randomFreeAvatar(random: () => number = Math.random): AvatarId {
  return FREE_AVATARS[Math.floor(random() * FREE_AVATARS.length)]!;
}

/** Profiles saved before the cartoon set map to a stable face, not the default. */
const LEGACY_IDS: Record<string, AvatarId> = {
  "orbit-moss": "leo",
  "peak-dusk": "sunny",
  "quad-clay": "coco",
  "wave-teal": "zara",
  "ring-plum": "rex",
  "spark-sand": "nina",
  "orbit-plum": "milo",
  "peak-moss": "ivy",
  "quad-teal": "ace",
  "wave-dusk": "ruby",
  "ring-sand": "bruno",
  "spark-clay": "kito",
};

const KNOWN = new Set<string>(AVATAR_IDS);

/** Normalizes any stored id (legacy slug, unknown, null) to a real avatar. */
export function resolveAvatarId(id: string | null | undefined): AvatarId {
  if (!id) return DEFAULT_AVATAR_ID;
  const mapped = LEGACY_IDS[id] ?? id;
  return KNOWN.has(mapped) ? (mapped as AvatarId) : DEFAULT_AVATAR_ID;
}

/**
 * The name a player sees. Kept here rather than derived from the id, because
 * an id is a slug and a slug is not a name: "onyx-ii" title-cases to
 * "Onyx-Ii", and the twelve faces added in v2 have names worth spelling
 * ("Momo", "Rani") rather than lowercase ids worth hiding. Parity with the art
 * catalog's own `name` field is test-enforced, so the shop can never drift
 * from what the character is actually called.
 */
export const AVATAR_NAMES: Record<AvatarId, string> = {
  leo: "Leo",
  ribbit: "Ribbit",
  zara: "Zara",
  sunny: "Sunny",
  coco: "Coco",
  bao: "Bao",
  chiku: "Chiku",
  mochi: "Mochi",
  rex: "Rex",
  nina: "Nina",
  milo: "Milo",
  ivy: "Ivy",
  pip: "Pip",
  rusty: "Rusty",
  gaju: "Gaju",
  ace: "Ace",
  ruby: "Ruby",
  bruno: "Bruno",
  kito: "Kito",
  sheru: "Sheru",
  hoot: "Hoot",
  momo: "Momo",
  tashi: "Tashi",
  yakku: "Yakku",
  bolt: "Bolt",
  rana: "Rana",
  laurel: "Laurel",
  mira: "Mira",
  sylva: "Sylva",
  saga: "Saga",
  "prince-ribbit": "Prince Ribbit",
  draco: "Draco",
  diya: "Diya",
  shadow: "Shadow",
  pharo: "Pharo",
  maharaja: "Maharaja",
  regis: "Regis",
  rani: "Rani",
  raja: "Raja",
  lotl: "Lotl",
  nova: "Nova",
  onyx: "Onyx",
  "onyx-ii": "Onyx II",
  pixie: "Pixie",
  frost: "Frost",
  astra: "Astra",
  vega: "Vega",
  selene: "Selene",
  mayur: "Mayur",
  solis: "Solis",
  ember: "Ember",
  himal: "Himal",
};

/** The display name for any stored id, legacy slugs and unknowns included. */
export function avatarName(id: string | null | undefined): string {
  return AVATAR_NAMES[resolveAvatarId(id)];
}
