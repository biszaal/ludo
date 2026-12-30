/**
 * How big everything is in the four windows that start a game: Quick match, Play
 * with friends, Vs AI, Pass & play. Pure, so it is tested in Node
 * (__tests__/setupWindow.test.ts).
 *
 * Each window should show all of itself. Full size where that fits, a smaller picture
 * on top or slimmer tiles where it doesn't, then both, and only then does it scroll.
 * Settled when the window opens: the keyboard and the house rules are not asked
 * about, because a tile that changes size under a finger is worse than scrolling.
 */

import { contentMaxWidth, layoutTier } from "./layout";

export type SetupWindow = "quick" | "room" | "ai" | "pass";

/** Between the card and the screen's edges, and inside the card. */
export const CARD_MARGIN = 18;
export const CARD_PAD = 16;
/** Kept clear above the picture and below the card, together. */
export const WINDOW_AIR = 8;
/** The card's under-edge. */
export const CARD_EDGE = 8;

/** The picture on top: its size, and how much of it stands above the card. */
export const ART: Record<SetupWindow, { w: number; h: number; up: number }> = {
  quick: { w: 196, h: 142, up: 92 },
  room: { w: 135, h: 132, up: 86 },
  ai: { w: 146, h: 124, up: 80 },
  pass: { w: 140, h: 125, up: 80 },
};

interface Sizes {
  gap: number;
  /** Label to its tiles. */
  under: number;
  /** The heights of tiles and keys, under-edge included. */
  tile: { modeWide: number; modeTall: number; table: number; stake: number; roomStake: number; who: number };
  code: number;
  key: number;
  /** "Create a room". */
  plain: number;
  padBottom: number;
}

const FULL: Sizes = {
  gap: 9,
  under: 6,
  tile: { modeWide: 64, modeTall: 100, table: 136, stake: 118, roomStake: 86, who: 102 },
  code: 60,
  key: 69,
  plain: 59,
  padBottom: 18,
};
const SLIM: Sizes = {
  gap: 6,
  under: 4,
  tile: { modeWide: 52, modeTall: 86, table: 100, stake: 86, roomStake: 72, who: 88 },
  code: 56,
  key: 62,
  plain: 54,
  padBottom: 12,
};

/** Fixed lines, in points before the tablet scale. */
export const LINE = { title: 28, label: 18, note: 17, rules: 44, ad: 71, link: 32 } as const;

export interface SetupInput {
  window: SetupWindow;
  /** How many modes there are to pick from: one takes no row. */
  modes: number;
  /** Too few coins for the cheapest entry, which adds the ad row to Quick match. */
  broke: boolean;
  width: number;
  height: number;
  top: number;
  bottom: number;
  scale: number;
}

export interface SetupFit extends Sizes {
  slim: boolean;
  scale: number;
  /** The picture's size against ART. */
  art: number;
  /** The width the tiles share. */
  inner: number;
  /** The window's height, picture included, and what the screen has for it. */
  estimate: number;
  room: number;
}

function scaled(s: Sizes, by: number): Sizes {
  const n = (v: number) => Math.round(v * by);
  const t = s.tile;
  return {
    gap: n(s.gap),
    under: n(s.under),
    tile: { modeWide: n(t.modeWide), modeTall: n(t.modeTall), table: n(t.table), stake: n(t.stake), roomStake: n(t.roomStake), who: n(t.who) },
    code: n(s.code),
    key: n(s.key),
    plain: n(s.plain),
    padBottom: n(s.padBottom),
  };
}

/** Card padding above the title: the part of the picture that hangs into it, and a little air. */
export const artInside = (window: SetupWindow, art: number, scale: number) =>
  Math.round((ART[window].h - ART[window].up) * art * scale);
export const ART_AIR = 6;

function heightOf({ window, modes, broke, scale }: SetupInput, s: Sizes, art: number): number {
  const line = (v: number) => Math.round(v * scale);
  const labelled = (h: number) => line(LINE.label) + s.under + h;
  const modeRows = modes < 2 ? [] : modes > 2 ? [labelled(s.tile.modeTall), line(LINE.note)] : [labelled(s.tile.modeWide)];
  const rows = {
    quick: [...modeRows, labelled(s.tile.table), labelled(s.tile.stake), ...(broke ? [line(LINE.ad)] : []), s.key],
    room: [
      labelled(s.code), line(LINE.note), line(LINE.note), ...modeRows, labelled(s.tile.roomStake),
      // The longest note takes two lines.
      line(LINE.note) * 2, s.plain, line(LINE.link),
    ],
    ai: [...modeRows, labelled(s.tile.who), line(LINE.rules), s.key],
    pass: [...modeRows, labelled(s.tile.who), line(LINE.rules), s.key],
  }[window];
  const card = artInside(window, art, scale) + ART_AIR + line(LINE.title) + rows.reduce((sum, h) => sum + s.gap + h, 0) + s.padBottom;
  return Math.round(ART[window].up * art * scale) + card;
}

export function setupFit(input: SetupInput): SetupFit {
  const { width, height, top, bottom, scale } = input;
  const room = height - top - bottom - WINDOW_AIR - CARD_EDGE;
  const inner = Math.min(width - 2 * CARD_MARGIN, contentMaxWidth(layoutTier(width, height)) ?? width) - 2 * CARD_PAD;
  const tries = [[FULL, 1], [FULL, 0.8], [SLIM, 1], [SLIM, 0.8], [SLIM, 0.6]] as const;
  let last!: SetupFit;
  for (const [sizes, art] of tries) {
    const s = scaled(sizes, scale);
    last = { ...s, slim: sizes === SLIM, scale, art, inner, estimate: heightOf(input, s, art), room };
    if (last.estimate <= room) break;
  }
  return last;
}

/** One of `count` tiles sharing a row. */
export const tileWidth = (inner: number, count: number, gap: number) => (inner - gap * (count - 1)) / count;

/** Join is never narrower than this. */
const JOIN_MIN = 84;

/** The four code boxes and Join beside them. */
export function codeRow(inner: number, scale: number): { box: number; gap: number; space: number; join: number } {
  const gap = 6;
  const space = 10;
  const box = Math.floor(Math.min(50 * scale, (inner - space - gap * 3 - JOIN_MIN) / 4));
  return { box, gap, space, join: inner - space - gap * 3 - box * 4 };
}
