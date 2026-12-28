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

/** How big a show is. */
export interface ShowSize {
  bursts: number;
  sparks: number;
}
export const FULL_SHOW: ShowSize = { bursts: BURST_COUNT, sparks: SPARKS_PER_BURST };
/** Weak phones: a quarter of the circles, and over sooner. */
export const LIGHT_SHOW: ShowSize = { bursts: 2, sparks: 8 };

/** Fixed (not random) so the show is identical every time and under test. */
// Around the crown and avatar, never on the winner's name (about y 0.36) or
// the line under it: one above the crown, one each side, the finale top right.
// x stays within 0.22–0.78 so a burst (radius 0.22 of the short side) never
// leaves a portrait screen.
const SLOTS: ReadonlyArray<{ x: number; y: number; start: number }> = [
  { x: 0.5, y: 0.12, start: 0 },
  { x: 0.25, y: 0.25, start: 0.18 },
  { x: 0.75, y: 0.23, start: 0.32 },
  { x: 0.72, y: 0.1, start: 0.5 },
];

export function planFireworks(
  width: number,
  height: number,
  colorCount: number,
  rand: () => number = Math.random,
  show: ShowSize = FULL_SHOW,
): Burst[] {
  // Radius follows the short side so a tablet's burst is not stretched, and a
  // phone's is not wider than the screen.
  const radius = Math.min(width, height) * 0.22;
  return SLOTS.slice(0, show.bursts).map((slot, b) => ({
    x: slot.x * width,
    y: slot.y * height,
    start: slot.start,
    end: Math.min(1, slot.start + 0.5),
    radius,
    sparks: Array.from({ length: show.sparks }, (_u, i) => ({
      angle: (i / show.sparks) * Math.PI * 2 + (rand() - 0.5) * 0.2,
      reach: 0.55 + rand() * 0.45,
      size: 3.5 + rand() * 2.5,
      colorIndex: (i + b) % Math.max(1, colorCount),
    })),
  }));
}

/** 0 before the burst, 0→1 while it expands, 1 after. */
export function burstProgress(t: number, burst: Pick<Burst, "start" | "end">): number {
  // Called from useDerivedValue, which runs on the UI thread: without this
  // directive Reanimated throws there and the app aborts on the win screen.
  "worklet";
  if (t <= burst.start) return 0;
  if (t >= burst.end) return 1;
  return (t - burst.start) / (burst.end - burst.start);
}
