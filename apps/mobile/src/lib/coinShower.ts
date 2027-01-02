/**
 * The coin shower: the winning wedge throws coins (or gems) up, they fall, turn,
 * and then fly to the balance. Pure sums off one clock, so the whole shower is
 * one picture a frame however many pieces are in the air.
 */

export type Currency = "coin" | "gem";

export interface Piece {
  /** Milliseconds before it is thrown, and how long it is in the air on its own. */
  wait: number;
  free: number;
  /** Where it starts, how fast it goes (points per ms), how big it is. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Its turn at the start, and how fast it turns (radians, per ms). */
  turn: number;
  spin: number;
}

/** A slip of confetti: falls past on its own and is not caught by anything. */
export interface Slip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  side: number;
  turn: number;
  spin: number;
  color: string;
}

const GRAVITY = 0.00085;
/** The flight to the balance. */
export const HOME_MS = 430;

/** More for a bigger prize: 14 for 25 coins, up to 34; a jackpot throws 90. */
export function pieceCount(prize: { coins?: number; gems?: number }, jackpot: boolean, light: boolean): number {
  const n = jackpot ? 90 : prize.gems ? 12 : Math.min(34, 14 + Math.round(Math.log2(Math.max(1, (prize.coins ?? 0) / 25)) * 4));
  return light ? Math.min(24, Math.ceil(n * 0.6)) : n;
}

export function throwPieces(n: number, from: { x: number; y: number }, jackpot: boolean, random: () => number = Math.random): Piece[] {
  return Array.from({ length: n }, () => {
    const a = (random() - 0.5) * (jackpot ? 2.6 : 1.7);
    const v = (jackpot ? 0.62 : 0.46) * (0.55 + random() * 0.6);
    return {
      wait: random() * (jackpot ? 700 : 160),
      free: 620 + random() * 520,
      x: from.x + (random() - 0.5) * 30,
      y: from.y,
      vx: Math.sin(a) * v,
      vy: -Math.cos(a) * v,
      r: 9 * (0.8 + random() * 0.5),
      turn: random() * 6,
      spin: 0.006 + random() * 0.012,
    };
  });
}

export function throwSlips(n: number, width: number, colors: readonly string[], random: () => number = Math.random): Slip[] {
  return Array.from({ length: n }, (_, i) => ({
    x: random() * width,
    y: -20 - random() * 160,
    vx: (random() - 0.5) * 0.08,
    vy: 0.1 + random() * 0.12,
    side: 4 + random() * 4,
    turn: random() * 6,
    spin: 0.004 + random() * 0.01,
    color: colors[i % colors.length]!,
  }));
}

/** Where a piece is `t` ms into the shower; null before it is thrown and once it
 *  has reached the balance. `turn` is how far round it is. */
export function pieceAt(p: Piece, t: number, home: { x: number; y: number }): { x: number; y: number; turn: number } | null {
  "worklet";
  const u = t - p.wait;
  if (u < 0 || u >= p.free + HOME_MS) return null;
  const a = Math.min(u, p.free);
  const x = p.x + p.vx * a;
  const y = p.y + p.vy * a + 0.5 * GRAVITY * a * a;
  const turn = p.turn + p.spin * u;
  if (u < p.free) return { x, y, turn };
  const k = (u - p.free) / HOME_MS;
  const e = k * k * (3 - 2 * k);
  return { x: x + (home.x - x) * e + Math.sin(k * Math.PI) * 26, y: y + (home.y - y) * e, turn };
}

/** When the first piece reaches the balance, and when the last one has. */
export function showerTimes(pieces: readonly Piece[]): { first: number; last: number } {
  const ends = pieces.map((p) => p.wait + p.free + HOME_MS);
  return { first: Math.min(...ends), last: Math.max(...ends) };
}
