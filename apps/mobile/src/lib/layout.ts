/**
 * Responsive size tiers. Pure and dependency-light (no react-native import) so
 * the Node test suite can exercise the thresholds directly — the RN hook that
 * feeds these live dimensions lives in useLayout.ts.
 *
 * The tier keys off the SHORTER screen dimension, not width: an iPad in a
 * narrow split-view pane reports a small width and should behave like a phone,
 * and the tier must be the same in portrait or landscape.
 */

import { space } from "../theme";

export type LayoutTier = "phone" | "tablet";

/** Point below which the shorter side still reads as a phone. iPad's shortest
 *  side is 744–1024pt; a phone's is ≤430; 700 sits cleanly between, and a
 *  slid-over iPad pane (narrow) correctly falls back to phone. */
export const TABLET_MIN_SHORT_SIDE = 700;

export function layoutTier(width: number, height: number): LayoutTier {
  return Math.min(width, height) >= TABLET_MIN_SHORT_SIDE ? "tablet" : "phone";
}

/** Cap for centered page/sheet content. Phone is uncapped (undefined = a true
 *  no-op in RN styles, so phone layout is byte-identical); tablet clamps to a
 *  comfortable reading column instead of stretching edge to edge. */
export function contentMaxWidth(tier: LayoutTier): number | undefined {
  return tier === "tablet" ? 600 : undefined;
}

/** Multiplier for art and display type on larger screens. 1 on phone leaves
 *  every scaled constant exactly as it is today. */
export function uiScale(tier: LayoutTier): number {
  return tier === "tablet" ? 1.3 : 1;
}

/** Horizontal page padding by tier. */
export function contentPadding(tier: LayoutTier): number {
  return tier === "tablet" ? space.xl : space.lg;
}

/**
 * How the game screen arranges itself. Stacked is the portrait tower we have
 * always shipped: chip row, board, chip row, message, buttons. Railed is the
 * landscape answer — the board keeps the whole height, the four chips flank it
 * in two columns, and the die and action buttons move to a side rail.
 *
 * Stacking the chip rows in landscape is what forces this: two rows cost ~184pt
 * of the axis that is already scarce, which on a rotated phone leaves a board
 * barely half the size of the portrait one. Flanking spends width instead,
 * which landscape has to spare, and lands within a few points of portrait.
 */
export type GameShape = "stacked" | "railed";

export function gameShape(width: number, height: number): GameShape {
  return width > height ? "railed" : "stacked";
}

/** PlayerChip's width, and so the width of one flanking column in the railed
 *  layout. Lives here rather than in PlayerChip because railedBoardSize has to
 *  budget for it — if the two drifted, the board would be mis-sized. */
export const CHIP_COLUMN = 92;

/** Narrowest rail that still fits the die and a row of three 44pt buttons. */
export const GAME_RAIL_MIN = 176;

/** Cap for the game screen's own column. Portrait shares the app-wide reading
 *  column; landscape needs real width for board + chips + rail, so it takes the
 *  window (bounded so a desktop-class freeform window doesn't sprawl — 1400
 *  clears every iPad and foldable in landscape and only catches the genuinely
 *  huge ChromeOS / desktop ones). */
export const GAME_COLUMN_MAX = 1400;

export function gameColumnWidth(shape: GameShape, tier: LayoutTier, width: number): number {
  if (shape === "railed") return Math.min(width, GAME_COLUMN_MAX);
  return contentMaxWidth(tier) ?? width;
}

/** The emoji tray's own rows, in portrait: six keys to a row. */
export const TRAY_COLUMNS = 6;
/** As many as lib/emoji.ts has. */
export const TRAY_EMOJIS = 18;
/** Its padding, above and below the keys, and the edge it stands on. */
export const TRAY_PAD = 6;
export const TRAY_EDGE = 3;
/** From the bottom of the game's column to the tray: the buttons under it, and a gap. */
export const TRAY_BOTTOM = 44 + space.sm * 2;

/** How tall a key of the tray is. A short phone needs the height for the board. */
export function trayCell(height: number): number {
  return height < 700 ? 46 : 54;
}

export function trayHeight(cell: number, columns: number): number {
  return Math.ceil(TRAY_EMOJIS / columns) * cell + TRAY_PAD * 2 + TRAY_EDGE;
}

/** The game never draws smaller than this to make room. */
const TRAY_MIN_SCALE = 0.65;

/**
 * What the game does while the tray is open above the buttons, in portrait: it
 * slides up as far as it has to, and only what sliding can't give does it shrink
 * (from its top edge), so the board, every player and the die stay in sight.
 *
 * All measured. `areaTop` is from the top of the safe area to the room the game
 * stands in, `gameTop` from there to the game (below 0 when it is the taller),
 * `footer` the line and the buttons below that room, `gap` what stays above it.
 */
export function traySpace(p: {
  areaTop: number;
  areaHeight: number;
  gameTop: number;
  gameHeight: number;
  footer: number;
  tray: number;
  gap: number;
}): { up: number; scale: number } {
  if (p.gameHeight <= 0) return { up: 0, scale: 1 };
  const room = p.areaHeight + p.footer - TRAY_BOTTOM - p.tray - space.sm;
  const over = p.gameTop + p.gameHeight - room;
  const up = Math.min(Math.max(0, over), Math.max(0, p.areaTop + p.gameTop - p.gap));
  return { up, scale: Math.min(1, Math.max(TRAY_MIN_SCALE, (room - (p.gameTop - up)) / p.gameHeight)) };
}

/** In landscape the tray stands in the rail, over the buttons, and leaves the board
 *  and the die alone. `room` is from under the die to the bottom of the game. */
export function railTray(width: number, room: number): { columns: number; cell: number } {
  const fit = (columns: number) => {
    const cell = Math.floor((room - TRAY_PAD * 2 - TRAY_EDGE) / Math.ceil(TRAY_EMOJIS / columns));
    return { columns, cell: Math.min(54, cell), key: Math.min(54, cell, (width - space.sm * 2) / columns) };
  };
  const three = fit(3);
  const four = fit(4);
  const { columns, cell } = four.key > three.key ? four : three;
  return { columns, cell: Math.max(36, cell) };
}

/** Portrait: the board is capped by the column's width and by the slice of
 *  window height left once the chip rows, message and buttons take theirs.
 *  Unchanged from the portrait-only build — same numbers, same board. */
export function stackedBoardSize(columnWidth: number, height: number, tier: LayoutTier): number {
  return Math.floor(Math.min(columnWidth - space.xl * 2, height * (tier === "tablet" ? 0.5 : 0.44)));
}

/** Smallest a Frenzy die gets: still easy to read, and to tap. */
const FRENZY_DIE_MIN = 36;

/**
 * Portrait Frenzy puts a die beside every chip, so two of them share a row and
 * meet in the middle. On the narrowest phones they would touch: there each one
 * is as big as its half of the row lets it be. `ordinary` is the size the die
 * has everywhere else, and `dieWidth` how wide it is drawn (dieRoll's DIE_SHAPE).
 */
export function frenzyDieSize(columnWidth: number, ordinary: number, dieWidth: number): number {
  const half = (columnWidth - space.xl * 2) / 2 - CHIP_COLUMN - space.md - space.xs / 2;
  // The 3D die is seen at an angle, and centred on a place narrower than itself.
  return Math.max(FRENZY_DIE_MIN, Math.min(ordinary, Math.floor(half / ((1 + dieWidth) / 2))));
}

/** Landscape: height is the scarce axis, so the caps flip. The board takes the
 *  free height it is given, bounded by the width left over after the page
 *  padding, the two chip columns and the rail.
 *
 *  Both sizers take the column width *before* its horizontal padding, so the
 *  two agree on what `columnWidth` means. */
export function railedBoardSize(columnWidth: number, freeHeight: number): number {
  const widthForBoard = columnWidth - space.xl * 2 - CHIP_COLUMN * 2 - GAME_RAIL_MIN - space.md * 3;
  return Math.max(0, Math.floor(Math.min(widthForBoard, freeHeight)));
}

/**
 * The home hub's vertical budget.
 *
 * Home is a fixed tower — header, chest, still-life, PLAY, mode tiles, dock —
 * and it used to be laid out at one hard-coded size with a ScrollView behind it
 * as the escape hatch. That hatch fired on every short phone: the tower simply
 * did not fit, so the dock slid under the fold and the hub stopped being a hub.
 *
 * Instead, budget it. The furniture is elastic and the still-life takes what is
 * left, so the whole thing lands inside the window on any screen: full size
 * where there is room, and otherwise one compression factor across it, floored
 * per piece so nothing shrinks below a comfortable touch target.
 * A tall screen runs the same machinery in reverse, growing the furniture a
 * little rather than stranding acres of felt around a floating board.
 */

/** Natural (uncompressed) heights, in points, before the tier's uiScale. */
export const HOME_NATURAL = {
  /** Wallet pills / profile chip row — a tap target, so never compressed. */
  header: 44,
  headerPad: 12,
  /** Heights from here down include the piece's under-edge. */
  chest: 60,
  cta: 65,
  tile: 104,
  dock: 68,
  gap: 8,
} as const;

/** Gaps in the tower: the hero's top pad, chest to hero, hero to PLAY, the tiles'
 *  top pad, and the dock's top and bottom pads. */
const HOME_GAPS = 6;

/** Per-piece floors. Interactive rows stay at/above a comfortable target. */
const HOME_FLOOR = {
  headerPad: 6,
  chest: 36,
  cta: 48,
  tile: 62,
  dock: 46,
  gap: 4,
} as const;

/**
 * The guest strip's block in the tower — the card plus the gap above it.
 *
 * Not part of HOME_NATURAL because it is conditional: only a guest sees it, and
 * only until they dismiss it. Home subtracts it from the column before
 * budgeting, so the furniture compresses around the strip rather than the strip
 * floating over the dock.
 */
export const HOME_GUEST_STRIP = 60;

/** The Double Daily Bonus weekend banner's reserved height (0091), budgeted like the guest strip. */
export const HOME_EVENT_STRIP = 56;

/** Below this the still-life reads as a stamp, not a diorama. */
export const HERO_MIN = 150;

/** Past this the board is just floating in felt; spend the rest on furniture. */
export const HERO_MAX = 360;

/** How far the furniture may compress (short phone) or grow (tall phone). */
const K_MIN = 0.6;
const K_MAX = 1.12;

export interface HomeMetrics {
  headerPad: number;
  chest: number;
  cta: number;
  tile: number;
  dock: number;
  gap: number;
  /** What is left for the still-life once the furniture has taken its share. */
  hero: number;
}

/**
 * @param available height of the hub column: the window minus safe-area insets
 *   and minus the anchored ad strip (measure it — don't estimate the ad away).
 * @param scale the tier's uiScale.
 */
export function homeMetrics(available: number, scale = 1): HomeMetrics {
  const nat = {
    header: HOME_NATURAL.header,
    headerPad: HOME_NATURAL.headerPad * scale,
    chest: HOME_NATURAL.chest * scale,
    cta: HOME_NATURAL.cta * scale,
    tile: HOME_NATURAL.tile * scale,
    dock: HOME_NATURAL.dock * scale,
    gap: HOME_NATURAL.gap * scale,
  };
  const heroMin = HERO_MIN * scale;

  const sum = (k: number) =>
    nat.header +
    Math.max(HOME_FLOOR.headerPad, nat.headerPad * k) +
    HOME_GAPS * Math.max(HOME_FLOOR.gap, nat.gap * k) +
    Math.max(HOME_FLOOR.chest, nat.chest * k) +
    Math.max(HOME_FLOOR.cta, nat.cta * k) +
    Math.max(HOME_FLOOR.tile, nat.tile * k) +
    Math.max(HOME_FLOOR.dock, nat.dock * k);

  // Unmeasured (first frame): natural size, corrected on the layout pass.
  const room = Number.isFinite(available) && available > 0 ? available : sum(1) + heroMin;

  // The header row is left out of both sums: 44pt is a floor, not a preference.
  const springy = sum(1) - nat.header;
  const slack = room - sum(1);
  let k = 1;
  if (slack < heroMin) {
    // Too short: compress. Solved against the uncompressed springy total, then
    // re-summed, because the per-piece floors bend the result upward.
    k = Math.min(1, Math.max(K_MIN, (room - heroMin - nat.header) / springy));
  } else if (slack > HERO_MAX * scale) {
    // Room to spare: grow the furniture rather than the felt.
    k = Math.min(K_MAX, 1 + (slack - HERO_MAX * scale) / springy);
  }

  const m: HomeMetrics = {
    headerPad: Math.round(Math.max(HOME_FLOOR.headerPad, nat.headerPad * k)),
    chest: Math.round(Math.max(HOME_FLOOR.chest, nat.chest * k)),
    cta: Math.round(Math.max(HOME_FLOOR.cta, nat.cta * k)),
    tile: Math.round(Math.max(HOME_FLOOR.tile, nat.tile * k)),
    dock: Math.round(Math.max(HOME_FLOOR.dock, nat.dock * k)),
    gap: Math.round(Math.max(HOME_FLOOR.gap, nat.gap * k)),
    hero: 0,
  };
  m.hero = Math.max(0, Math.round(room - homeFurniture(m)));
  return m;
}

/** Everything in the tower except the still-life — what `hero` is the rest of. */
export function homeFurniture(m: HomeMetrics): number {
  return HOME_NATURAL.header + m.headerPad + HOME_GAPS * m.gap + m.chest + m.cta + m.tile + m.dock;
}
