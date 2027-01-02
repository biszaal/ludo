/**
 * How big everything is in a waiting room and in the quick match search. Pure, so the
 * promise that a normal phone shows all of it without scrolling is kept by a test
 * (__tests__/roomFit.test.ts).
 *
 * The table gets what the fullest foot leaves. Keys come and go as friends arrive, and a
 * table that changes its size each time is worse than one a little smaller than it could be.
 */

/** The size the table was drawn at. */
export const TABLE = { width: 402, height: 330 } as const;
/** The page's title with the space round it (PageHead). */
export const HEAD = 55;
/** Shorter screens than this get the slim keys, as in the windows. */
const SHORT = 700;
/** Smaller than this, a face can't be made out. Then everything scrolls. */
const SMALLEST = 0.46;
/** Quick match has an ad below it, and its table is only looked at. */
const SMALLEST_QUICK = 0.34;

interface Rows {
  /** Between the keys. */
  gap: number;
  /** Heights, under-edge included: the code, the bots switch, the message bar, the dark keys, the white key. */
  code: number;
  bots: number;
  talk: number;
  low: number;
  key: number;
  /** One line under the table. */
  note: number;
  /** The words under the table in quick match: two lines of text, the bar, and a headline. */
  words: number;
}
const FULL: Rows = { gap: 10, code: 68, bots: 59, talk: 53, low: 59, key: 69, note: 26, words: 108 };
const SLIM: Rows = { gap: 8, code: 60, bots: 50, talk: 48, low: 53, key: 63, note: 24, words: 88 };

export interface Screen {
  width: number;
  height: number;
  /** The safe area. */
  top: number;
  bottom: number;
  /** The widest the page gets. */
  maxWidth: number | undefined;
  /** Tablets draw everything larger. */
  scale: number;
}

export interface RoomFit extends Rows {
  slim: boolean;
  /** Below the last key. */
  below: number;
  /** How much of its drawn size the table gets. */
  k: number;
  /** All of it shows without scrolling. */
  fits: boolean;
}

function rowsFor({ height, scale }: Screen): Rows & { slim: boolean } {
  const slim = height < SHORT;
  const rows = slim ? SLIM : FULL;
  return { slim, ...(Object.fromEntries(Object.entries(rows).map(([name, v]) => [name, Math.round(v * scale)])) as unknown as Rows) };
}

/** Clear of the home bar, and never at the very edge. */
const under = (bottom: number) => Math.max(16, bottom + 10);

function size(screen: Screen, left: number, smallest: number): { k: number; fits: boolean } {
  const wide = Math.min(screen.width, screen.maxWidth ?? Infinity) / TABLE.width;
  const tall = left / TABLE.height;
  const k = Math.max(smallest, Math.min(screen.scale, wide, tall));
  // Rounded down, so the table is never a hair too tall for its place.
  return { k: Math.floor(k * 1000) / 1000, fits: tall >= smallest };
}

/** `bots`: this room can have the switch. `mode`: a line over the table says what is played. */
export function roomFit(screen: Screen, { bots, mode }: { bots: boolean; mode: boolean }): RoomFit {
  const rows = rowsFor(screen);
  const below = under(screen.bottom);
  const foot = (bots ? rows.bots + rows.gap : 0) + rows.talk + rows.gap + rows.low + rows.gap + rows.key;
  const left = screen.height - screen.top - HEAD * screen.scale - rows.code - foot - below - rows.note * (mode ? 2 : 1);
  return { ...rows, below, ...size(screen, left, SMALLEST) };
}

/** `ad`: the height the ad holds, 0 without one. */
export function quickFit(screen: Screen, { ad, mode }: { ad: number; mode: boolean }): RoomFit {
  const rows = rowsFor(screen);
  const below = screen.bottom + 16;
  const left = screen.height - screen.top - HEAD * screen.scale - (ad > 0 ? ad + 12 : 0) - below - rows.words - rows.gap - (mode ? rows.note : 0);
  return { ...rows, below, ...size(screen, left, SMALLEST_QUICK) };
}

/** From the middle of a seat, how far its name may go: to the edge of the screen, and to the middle of the table. */
export interface NameRoom {
  out: number;
  in: number;
}

/** `edge`: from the middle of the seat to the edge of the screen. A name keeps its size when the table is small. */
export function nameRoom(k: number, edge: number): NameRoom {
  const long = 140 * Math.max(1, k);
  const out = Math.min(long / 2, edge - 4);
  return { out, in: Math.min(long - out, 138 * k) };
}

/** How far a name of this width moves towards the table. */
export function nameShift(width: number, room: NameRoom): number {
  return Math.max(0, width / 2 - room.out) - Math.max(0, width / 2 - room.in);
}

/** Kept clear above and below the table while the chat is open. */
const AIR = 8;

/**
 * How much the table shrinks, and where its middle goes, to stand between `from` and `to`.
 * It moves no further from where it rests than it has to.
 */
export function talkingFit({ from, to, tall, rest }: { from: number; to: number; tall: number; rest: number }): { zoom: number; middle: number } {
  "worklet";
  const room = Math.max(0, to - from - 2 * AIR);
  const zoom = tall > 0 ? Math.min(1, room / tall) : 1;
  const half = (tall * zoom) / 2 + AIR;
  return { zoom, middle: Math.max(from + half, Math.min(to - half, rest)) };
}
