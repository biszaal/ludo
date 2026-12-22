/**
 * Pure layout for the win fireworks: where each burst goes off, when, and where
 * each spark ends up. Kept free of react-native so it is testable in Node (the
 * same split as motionTier.ts / useMotion.ts).
 */

export interface Spark {
  /** Direction, radians. */
  angle: number;
  /** Travel distance as a share of the burst radius (0.55–1). */
  reach: number;
  size: number;
  colorIndex: number;
}

export interface Burst {
  x: number;
  y: number;
  /** Start / end of this burst within the overall 0–1 timeline. */
  start: number;
  end: number;
  radius: number;
  sparks: Spark[];
}

export const FIREWORKS_MS = 2600;
export const BURST_COUNT = 4;
export const SPARKS_PER_BURST = 16;

/** Fixed (not random) so the show is identical every time and under test. */
const SLOTS: ReadonlyArray<{ x: number; y: number; start: number }> = [
  { x: 0.5, y: 0.22, start: 0 },
  { x: 0.3, y: 0.32, start: 0.18 },
  { x: 0.7, y: 0.3, start: 0.32 },
  { x: 0.5, y: 0.4, start: 0.5 },
];

export function planFireworks(width: number, height: number, colorCount: number, rand: () => number = Math.random): Burst[] {
  // Radius follows the short side so a tablet's burst is not stretched, and a
  // phone's is not wider than the screen.
  const radius = Math.min(width, height) * 0.22;
  return SLOTS.slice(0, BURST_COUNT).map((slot, b) => ({
    x: slot.x * width,
    y: slot.y * height,
    start: slot.start,
    end: Math.min(1, slot.start + 0.5),
    radius,
    sparks: Array.from({ length: SPARKS_PER_BURST }, (_u, i) => ({
      angle: (i / SPARKS_PER_BURST) * Math.PI * 2 + (rand() - 0.5) * 0.2,
      reach: 0.55 + rand() * 0.45,
      size: 2.5 + rand() * 2,
      colorIndex: (i + b) % Math.max(1, colorCount),
    })),
  }));
}

/** 0 before the burst, 0→1 while it expands, 1 after. */
export function burstProgress(t: number, burst: Pick<Burst, "start" | "end">): number {
  if (t <= burst.start) return 0;
  if (t >= burst.end) return 1;
  return (t - burst.start) / (burst.end - burst.start);
}
