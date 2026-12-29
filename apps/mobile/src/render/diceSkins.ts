/**
 * Purchasable dice skins — a per-player cosmetic worn on the profile (see
 * profileStore.diceSkinId / profiles.dice_skin) and shown to every player at
 * the table when its owner rolls, not just its owner. "classic" is the only
 * skin without its own face/pip colors: it inherits the viewer's board theme
 * (render/boardThemes.ts), exactly matching the die's pre-cosmetics look, so
 * a player who never buys anything sees no change at all.
 *
 * Every field here is purely visual, by the same rule the catalog migration
 * states for the coin-shop schema: if a skin ever needs a gameplay property,
 * that's a design smell, not a schema change (guarded mechanically by
 * __tests__/diceSkins.test.ts's key-allowlist check).
 *
 * Prices mirror supabase/migrations/0014_dice_skins.sql — keep them in sync;
 * a test parses that file and cross-checks every id/price pair both ways.
 */

import type { BoardTheme } from "./boardThemes";
import type { MotifKind } from "./faceMotifs";
import type { FaceMark, OverlayKind } from "./pipShapes";

export type DiceSkinId =
  | "classic"
  | "cherry"
  | "mint"
  | "midnight"
  | "bubblegum"
  | "walnut"
  | "carbon"
  | "celadon"
  | "riverstone"
  | "voyager"
  | "marble"
  | "neon"
  | "gold"
  | "galaxy"
  | "ember"
  | "diamond"
  | "obsidian-king"
  | "prism"
  | "ivory"
  | "jade"
  | "oxblood"
  | "titanium"
  | "herbarium"
  | "urushi"
  | "amber"
  | "glacier"
  | "bullion"
  | "bloom"
  | "lapis"
  | "sovereign";

export type DiceFaceSpec =
  | null // the default die (classic only) — see DEFAULT_DIE
  | { type: "solid"; color: string }
  | { type: "linear"; colors: string[]; stops?: number[] };

export type DicePipSpec =
  | null // the default die, dot shape (classic only)
  | { color: string; shape: FaceMark; glow?: string };

/**
 * What "classic" actually looks like: the original pre-cosmetics die.
 *
 * This used to be resolved from the VIEWER's board theme, which made a die's
 * appearance depend on who was looking at it. On a Walnut board, every
 * opponent who had never bought a skin appeared to be rolling a Walnut die —
 * so the one thing a skin is for, being recognisably yours, broke for the
 * default. A die belongs to its owner, not to the table it lands on, so the
 * default is now a constant like every other skin.
 *
 * Same literals as BOARD_THEMES.classic.dice, which is what the die looked
 * like before themes existed.
 */
export const DEFAULT_DIE = { face: "#FFFFFF", pip: "#17181C" } as const;

export interface DiceSkin {
  id: DiceSkinId;
  label: string;
  /** Cost to unlock; 0 = free. Must match the seeded `dice.<id>` catalog row. */
  price: number;
  /** Which wallet the price charges. Omitted = coins (the default tier). */
  currency?: "gems";
  face: DiceFaceSpec;
  /**
   * A different treatment for the face that points UP in a preview cube
   * (components/DieCube.tsx), where a skin is being advertised rather than
   * played with.
   *
   * Not lighting — the cube already shades its three faces by their normals.
   * This is for a die whose lid is a different material from its body, which
   * is a real object: a lacquered die with a vermilion top on a black cube.
   * Omitted, and for every skin whose top is just its face lit, the cube's own
   * shading does the work.
   *
   * The rolling die ignores it on purpose. Which face lands up is whichever
   * one the roll gave you, so a colour tied to "the top" would mean the die
   * changed material depending on the number — and it would have to be
   * resolved inside the tumble's cached paints, which is the one place in this
   * app with a measured judder regression behind it.
   */
  faceTop?: DiceFaceSpec;
  pip: DicePipSpec;
  /** Tumble core / landed under-layer. Omitted = derive from the face (today's look). */
  edge?: string;
  /** Rim stroke on the landed face — reserved for the top prestige tier. */
  frame?: string;
  /** A cheap deterministic decorative pass over the landed face. */
  overlay?: OverlayKind;
  /**
   * Polished-finish strength, 0..1. Omitted = matte.
   *
   * A gloss sweep across the face and a lit edge along the top of the mark —
   * the difference between a color printed on a cube and a surface with
   * something over it. It is the tier's tell: gems are the wallet you reach
   * for with money rather than play time, so a gem-priced die is lacquered
   * and a coin-priced one is not, and you can see which is which across the
   * table without reading a label. Purely a finish; it says nothing about the
   * roll (see the header).
   */
  sheen?: number;
  /**
   * Ornament struck into the face, behind the numeral — a petal rosette,
   * engine-turned guilloché, a Deco sunburst (render/faceMotifs.ts).
   *
   * Distinct from `overlay`, which is a texture saying what the face is MADE
   * of. A motif is a figure saying the face was DECORATED, and it is what
   * separates the top of the tier from a well-chosen color: material alone
   * runs out of ways to look more expensive, ornament does not.
   *
   * `scale` is the ornament's radius as a fraction of the die's width (so
   * 0.44 very nearly fills the face); `alpha` keeps it behind the numeral
   * rather than competing with it.
   */
  motif?: { kind: MotifKind; color: string; alpha: number; scale: number };
  /**
   * A clear body, 0..1: how much of the table shows through the die. Omitted =
   * opaque, which is every die but glass.
   *
   * Only the BODY clears — the face, its lip and the tumbling cube's core are
   * drawn opaque into one layer and that layer is laid down translucent, so the
   * faces overlapping mid-roll never stack into darker seams. Everything that
   * says "polished glass" rather than "tinted plastic" goes on top at full
   * strength: the sheen's light sweep, the lit rim, the frame, and the numeral,
   * which has to stay readable over whatever table it lands on.
   */
  clarity?: number;
  /**
   * Gold. The 3D die then shades it warm and gives it a gold gleam, not a white
   * one (render/dieShader.ts): yellow shaded like paint goes olive.
   */
  metal?: true;
}

// Declared cheap → prestige; __tests__/diceSkins.test.ts asserts this order
// matches ascending price.
export const DICE_SKINS: Record<DiceSkinId, DiceSkin> = {
  classic: {
    id: "classic",
    label: "Classic",
    price: 0,
    face: null,
    pip: null,
  },
  cherry: {
    id: "cherry",
    label: "Cherry",
    price: 400,
    face: { type: "solid", color: "#D8443C" },
    pip: { color: "#FFF7F2", shape: "dot" },
    edge: "#A32C26",
  },
  mint: {
    id: "mint",
    label: "Mint",
    price: 400,
    face: { type: "solid", color: "#6FD3AE" },
    pip: { color: "#0F4636", shape: "dot" },
    edge: "#46A583",
  },
  midnight: {
    id: "midnight",
    label: "Midnight",
    price: 600,
    face: { type: "solid", color: "#1E2430" },
    pip: { color: "#6FE3FF", shape: "dot" },
    edge: "#10141C",
  },
  bubblegum: {
    id: "bubblegum",
    label: "Bubblegum",
    price: 800,
    face: { type: "linear", colors: ["#FF9AC4", "#F26BA4"] },
    pip: { color: "#FFFFFF", shape: "heart" },
    edge: "#C94E85",
  },
  walnut: {
    id: "walnut",
    label: "Walnut Wood",
    price: 1500,
    face: { type: "linear", colors: ["#9A6B3F", "#6B4526"] },
    pip: { color: "#F3E9D7", shape: "dot" },
    edge: "#4A2E17",
    overlay: "grain",
  },
  marble: {
    id: "marble",
    label: "Marble",
    price: 2000,
    // Warm stone, on a three-stop sweep. The old two-stop run ended on a
    // lavender grey, which put it in the same pastel family as the gem tier's
    // pale skins — marble is not a pastel, it is a white rock that goes to
    // shadow. The veining it needed was a fix in the overlay, not here: see
    // pipShapes.ts's `veins`.
    face: { type: "linear", colors: ["#FBF9F5", "#DDD9D2", "#A8A49C"], stops: [0, 0.5, 1] },
    pip: { color: "#35332E", shape: "dot" },
    edge: "#7E7A72",
    overlay: "veins",
  },
  neon: {
    id: "neon",
    label: "Neon Pulse",
    price: 2500,
    face: { type: "solid", color: "#14161C" },
    pip: { color: "#39FF88", shape: "dot", glow: "#39FF88" },
    edge: "#05070B",
  },
  gold: {
    id: "gold",
    label: "Royal Gold",
    price: 8000,
    face: { type: "linear", colors: ["#F6D97C", "#D4A83B", "#B8862B"], stops: [0, 0.55, 1] },
    pip: { color: "#5C3A12", shape: "crown" },
    edge: "#8A6420",
    // A rim and no metal: the most expensive plain face on the coin ladder,
    // named for a material it never showed. Burnished gold is worked, not cast.
    overlay: "grain",
    frame: "#FFF0BE",
  },
  galaxy: {
    id: "galaxy",
    label: "Galaxy",
    price: 10000,
    face: { type: "linear", colors: ["#2B2560", "#4B2E83", "#121233"] },
    pip: { color: "#E8E6FF", shape: "star", glow: "#8F7BFF" },
    edge: "#0B0B22",
    overlay: "stars",
  },
  ember: {
    id: "ember",
    label: "Dragon Ember",
    price: 12000,
    face: { type: "linear", colors: ["#2B2320", "#6E1F14", "#A93415"], stops: [0, 0.6, 1] },
    pip: { color: "#FF9E3D", shape: "flame", glow: "#FF5A26" },
    edge: "#1A120E",
    // Cracks in a cooling surface — "Dragon Ember" was a gradient and a glow.
    overlay: "veins",
  },
  carbon: {
    id: "carbon",
    label: "Carbon Monocoque",
    price: 22000,
    face: { type: "linear", colors: ["#25292E", "#15181B"] },
    pip: { color: "#9BE83C", shape: "dot", glow: "#9BE83C" },
    edge: "#0B0C0E",
    // Woven, matching the board of the same name (boardThemes.carbon, which
    // has used `twill` since it shipped). This wore `grain` — the WOOD
    // overlay — so a set sold as one material was carbon on the board and
    // timber on the die, in the lime of the tracer.
    overlay: "twill",
  },
  diamond: {
    id: "diamond",
    label: "Diamond",
    price: 40000,
    face: { type: "linear", colors: ["#F0F8FF", "#BADDF5", "#5FA8DE"] },
    pip: { color: "#1E5C8C", shape: "diamond", glow: "#FFFFFF" },
    edge: "#3D7FB3",
    overlay: "facets",
  },
  celadon: {
    id: "celadon",
    label: "Celadon Porcelain",
    price: 45000,
    face: { type: "linear", colors: ["#FAFCF8", "#D9E5DD"] },
    pip: { color: "#27459A", shape: "dot" },
    edge: "#B9C7BF",
    overlay: "veins",
  },
  riverstone: {
    id: "riverstone",
    label: "Moss & River Stone",
    price: 55000,
    face: { type: "linear", colors: ["#8A938F", "#5A6260"] },
    pip: { color: "#171B1A", shape: "dot" },
    edge: "#3A4240",
    overlay: "grain",
  },
  voyager: {
    id: "voyager",
    label: "Voyager Travel Set",
    price: 70000,
    face: { type: "linear", colors: ["#F6ECD8", "#DCC9A6"] },
    pip: { color: "#33200C", shape: "dot" },
    edge: "#8A6A3C",
    overlay: "grain",
  },
  "obsidian-king": {
    id: "obsidian-king",
    label: "Obsidian King",
    price: 75000,
    face: { type: "linear", colors: ["#16161A", "#000000"] },
    pip: { color: "#F2D272", shape: "crown", glow: "#FFDF8E" },
    edge: "#000000",
    frame: "#E9C464",
    overlay: "facets",
  },
  // The gem tier (0018 seed). Declared after the coin ladder — the ascending-
  // price check applies to coin skins only; gem prices are a separate scale.
  // ---------------------------------------------------------------------
  // The Numerals line (0044 seed). Four gem-priced skins that ink a single
  // figure on each face instead of a pip cluster — shape: "numeral", drawn by
  // render/dieNumerals.ts. Purely a change of marking: a 4 is still a 4, and
  // nothing here touches the roll (see the header's cosmetic-only rule).
  //
  // Deliberately one light, two jewel tones and one dark flagship, so no two
  // read alike across a board, and none reads as the free classic white die
  // at a glance. All four stay well under the "premium" trap of a neon or
  // fully-saturated face — the tier sells material, not brightness.
  // ---------------------------------------------------------------------
  prism: {
    id: "prism",
    label: "Prism",
    price: 150,
    currency: "gems",
    face: { type: "linear", colors: ["#B9A6FF", "#7BD7E8", "#F6A6D2"], stops: [0, 0.5, 1] },
    pip: { color: "#FFFFFF", shape: "diamond", glow: "#C9C2FF" },
    edge: "#6E5BD6",
    frame: "#E8E2FF",
    overlay: "facets",
    sheen: 0.5,
  },
  ivory: {
    id: "ivory",
    label: "Ivory Atelier",
    price: 180,
    currency: "gems",
    face: { type: "linear", colors: ["#FBF7EF", "#E7DAC3"] },
    pip: { color: "#2A231B", shape: "numeral" },
    edge: "#C4B49A",
    frame: "#C6A664",
    overlay: "grain", // the tooth of pressed ivory, not wood
    sheen: 0.3,
  },
  jade: {
    id: "jade",
    label: "Imperial Jade",
    price: 260,
    currency: "gems",
    face: { type: "linear", colors: ["#356254", "#16302A"] },
    pip: { color: "#EFE7D2", shape: "numeral" },
    edge: "#0E2019",
    overlay: "veins", // pale mineral veining, which is what makes it stone
    sheen: 0.45,
  },
  oxblood: {
    id: "oxblood",
    label: "Oxblood Lacquer",
    price: 320,
    currency: "gems",
    face: { type: "linear", colors: ["#5E1F26", "#331016"] },
    pip: { color: "#EBB98E", shape: "numeral" },
    edge: "#1E0A0E",
    frame: "#C98B5E",
    // No overlay on purpose: lacquer is a flawless surface. Texturing it
    // would read as a scratch, not as a finish.
    sheen: 0.6,
  },
  titanium: {
    id: "titanium",
    label: "Titanium & Bronze",
    price: 340,
    currency: "gems",
    face: { type: "linear", colors: ["#6A6F78", "#3C4048"] },
    pip: { color: "#1A1C20", shape: "dot" },
    edge: "#2A2D33",
    frame: "#C9A870",
    // Machined, not sawn. This wore "grain" — the wood overlay, four wavy
    // lines down the face — so the one die in the catalog that is a milled
    // metal billet was the one wearing timber. `brushed` is the finish the
    // matching board deck has always had (boardThemes.titanium's texture).
    overlay: "brushed",
    sheen: 0.35,
  },
  herbarium: {
    id: "herbarium",
    label: "Pressed Herbarium",
    price: 380,
    currency: "gems",
    face: { type: "linear", colors: ["#FBF4E3", "#E6D9BC"] },
    pip: { color: "#43602C", shape: "dot" },
    edge: "#C7B98E",
    sheen: 0.3,
  },
  bullion: {
    id: "bullion",
    label: "Bullion",
    price: 420,
    currency: "gems",
    face: { type: "linear", colors: ["#24252C", "#101116"] },
    pip: { color: "#E8C77A", shape: "numeral", glow: "#F2D89A" },
    edge: "#0C0D11",
    frame: "#C9A227",
    // "Brushed striations, in the numeral's own gold" is what this always
    // meant to be and what `grain` could never draw — same wood-on-metal slip
    // as titanium above.
    overlay: "brushed",
    sheen: 0.55,
  },
  // The ornamented top of the line. Material alone runs out of ways to look
  // more expensive somewhere around a polished lacquer, so these three carry a
  // struck figure as well as a finish — a bloom, a sunburst, engine turning.
  urushi: {
    id: "urushi",
    label: "Urushi Vermilion",
    price: 420,
    currency: "gems",
    face: { type: "linear", colors: ["#1C100B", "#0C0605"] },
    // Twenty coats of black, and a vermilion lid. The one die in the catalog
    // that is two materials rather than one material lit two ways.
    faceTop: { type: "linear", colors: ["#D9412C", "#8E2416"] },
    pip: { color: "#C9973F", shape: "dot", glow: "#C9973F" },
    edge: "#0C0705",
    frame: "#C9973F",
    sheen: 0.6,
  },
  amber: {
    id: "amber",
    label: "Amber Inclusion",
    price: 440,
    currency: "gems",
    face: { type: "linear", colors: ["#FFCE6E", "#BE6E1C"] },
    pip: { color: "#2E1804", shape: "dot" },
    edge: "#8A4A10",
    sheen: 0.5,
  },
  bloom: {
    id: "bloom",
    label: "Cloisonné Bloom",
    price: 460,
    currency: "gems",
    face: { type: "linear", colors: ["#1F5A57", "#0C2B2C"] },
    pip: { color: "#F6EDD8", shape: "numeral" },
    edge: "#08191A",
    frame: "#E0BC79",
    sheen: 0.5,
    motif: { kind: "rosette", color: "#EBC886", alpha: 0.66, scale: 0.42 },
  },
  lapis: {
    id: "lapis",
    label: "Lapis Deco",
    price: 520,
    currency: "gems",
    face: { type: "linear", colors: ["#2E52A0", "#111F45"] },
    pip: { color: "#F7E3AC", shape: "numeral" },
    edge: "#0A1128",
    frame: "#D4AC33",
    sheen: 0.5,
    motif: { kind: "deco", color: "#F0D08A", alpha: 0.78, scale: 0.46 },
  },
  /**
   * Optic glass, near clear — the table shows through the die.
   *
   * Asked for on 2026-10-09 as "almost clear glass, like the liquid glass
   * design", with numbers instead of dots. It was a thick blue slab with
   * glowing diamond pips, which at die size read as dots, under an `ice`
   * fracture texture. Liquid glass is the opposite of fractured: a clean body
   * that is mostly whatever is behind it, given its shape by light on its
   * edges. So the body is a cold tint laid down at part strength
   * (`clarity`), and the sheen, the lit rim and a white frame do the rest.
   *
   * The numeral is white over a cold glow: on a dark table the white carries
   * it, on a pale one the keyline and glow do.
   *
   * Tint (2026-12-23): a clear body shows whatever is behind it, and the shop
   * plate and most tables are dark, so the old near-white tint read as a grey
   * tile there, not ice. The tint is now a deeper cold blue at 60% clarity,
   * picked from a side-by-side mock-up on the shop plate and the table, so the
   * die reads as blue glass on a dark background and still lets it through.
   */
  glacier: {
    id: "glacier",
    label: "Glacier Optic",
    price: 560,
    currency: "gems",
    face: { type: "linear", colors: ["#D2EEFF", "#6FC0FF", "#2A86EA"], stops: [0, 0.4, 1] },
    pip: { color: "#FFFFFF", shape: "numeral", glow: "#5FA8F0" },
    edge: "#3F8EDC",
    frame: "#F4FAFF",
    sheen: 0.55,
    clarity: 0.6,
  },
  sovereign: {
    id: "sovereign",
    label: "Pure Gold",
    price: 600,
    currency: "gems",
    face: { type: "linear", colors: ["#FFE978", "#FFC91C", "#EBA400"], stops: [0, 0.55, 1] },
    pip: { color: "#422E0C", shape: "numeral" },
    edge: "#94660A",
    frame: "#FFE882",
    sheen: 0.8,
    metal: true,
    // Cut lines rather than inlay: the ornament is the same metal as the face,
    // which is exactly what engine turning is.
    motif: { kind: "guilloche", color: "#94660A", alpha: 0.45, scale: 0.44 },
  },
};

export const DEFAULT_DICE_SKIN = DICE_SKINS.classic;

const DICE_SKIN_LIST = Object.values(DICE_SKINS);

/** Unknown/missing ids (a stale client, a not-yet-seeded skin, or a bogus
 *  network value) always resolve to classic rather than throwing — cosmetics
 *  must never be able to break a render. Looked up by value over the list
 *  (not a bracket index into DICE_SKINS) so a wire value like "__proto__" or
 *  "constructor" can't resolve to anything but classic. */
export function resolveDiceSkin(id: string | null | undefined): DiceSkin {
  if (!id) return DEFAULT_DICE_SKIN;
  return DICE_SKIN_LIST.find((s) => s.id === id) ?? DEFAULT_DICE_SKIN;
}

/** "#RRGGBB" → [r, g, b] for the worklet color mixer (moved from Dice.tsx so
 *  the skin→color mapping is unit-testable without importing Skia). */
export function hexRGB(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** [r, g, b] → "#rrggbb", the way back. */
export function rgbHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Plain-data render inputs for Dice.tsx — everything the picture worklet
 *  needs, pre-resolved on the JS thread so only serializable values cross
 *  into the worklet closure (see Dice.tsx's single `sp` memo). */
export interface DiceRenderParams {
  faceRGB: [number, number, number];
  pipRGB: [number, number, number];
  gradient: { colors: string[]; stops: number[] | null } | null;
  /** The up-facing preview face, when the skin gives it its own treatment. */
  topFaceRGB: [number, number, number] | null;
  topGradient: { colors: string[]; stops: number[] | null } | null;
  pipShape: FaceMark;
  glow: string | null;
  edgeRGB: [number, number, number] | null;
  frame: string | null;
  overlay: OverlayKind | null;
  /** Polished-finish strength, 0 when the skin is matte. */
  sheen: number;
  /** Face ornament, or null when the skin carries none. */
  motif: { kind: MotifKind; color: string; alpha: number; scale: number } | null;
  /** Stable per-skin seed for the deterministic overlay pass — independent of
   *  the viewer's board theme, so the same skin always textures the same way. */
  overlaySeed: number;
  /** How much of the table shows through the body; 0 for every opaque die.
   *  See DiceSkin.clarity. */
  clarity: number;
  /** Which of the 3D die's programs draws it (render/dieShader.ts). */
  material: "solid" | "glass" | "metal";
}

/** FNV-1a string hash — deterministic, tiny, no collisions that matter for a
 *  catalog this size, used only to seed a decorative pattern. */
function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Resolves a skin (classic's nulls included) against the viewer's board
 *  theme into plain render data. `skin` undefined behaves exactly like
 *  classic with no theme — the original Dice.tsx literals. */
export function diceRenderParams(skin: DiceSkin | undefined, _theme?: BoardTheme): DiceRenderParams {
  const face = skin?.face ?? null;
  const faceTop = skin?.faceTop ?? null;
  const faceTopHex = faceTop ? (faceTop.type === "solid" ? faceTop.color : faceTop.colors[0]!) : null;
  const pip = skin?.pip ?? null;
  const faceHex = face ? (face.type === "solid" ? face.color : face.colors[0]!) : DEFAULT_DIE.face;
  const pipHex = pip ? pip.color : DEFAULT_DIE.pip;
  return {
    faceRGB: hexRGB(faceHex),
    pipRGB: hexRGB(pipHex),
    gradient: face?.type === "linear" ? { colors: face.colors, stops: face.stops ?? null } : null,
    topFaceRGB: faceTopHex ? hexRGB(faceTopHex) : null,
    topGradient: faceTop?.type === "linear" ? { colors: faceTop.colors, stops: faceTop.stops ?? null } : null,
    pipShape: pip?.shape ?? "dot",
    glow: pip?.glow ?? null,
    edgeRGB: skin?.edge ? hexRGB(skin.edge) : null,
    frame: skin?.frame ?? null,
    overlay: skin?.overlay ?? null,
    sheen: skin?.sheen ?? 0,
    motif: skin?.motif ?? null,
    overlaySeed: skin ? hashSeed(skin.id) : 0,
    clarity: skin?.clarity ?? 0,
    material: skin?.clarity ? "glass" : skin?.metal ? "metal" : "solid",
  };
}
