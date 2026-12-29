/**
 * The reward wheel's colours, and where each prize is written on its wedge.
 * Pure: render/wheelLabels.ts does the drawing, render/wheelShader.ts the light.
 *
 * Purple, pink, violet and orange are the wheel's own; the board's four team
 * colours stay on the board (DESIGN.md §2).
 */

import type { RimMetal, Segment, WedgeItem } from "../lib/spin";
import { linearRGB } from "./pawnShader";
import { DIGITS } from "./wheelDigits";
import { MAX_WEDGES } from "./wheelShader";

const COLORS = ["#8A1FE0", "#F0147E", "#5A22D8", "#FF5A1F"] as const;
export const TOP_COLOR = "#FFB515";

/** What the ribs, pegs and hub are made of, in linear light. */
export const METAL: Record<RimMetal, readonly [number, number, number]> = {
  bronze: [0.9, 0.36, 0.13],
  silver: [0.9, 0.93, 0.98],
  gold: [1, 0.6, 0.075],
};

/** The wedge with the best coin prize (the first, if two tie), or -1. */
export function topWedge(segments: readonly Segment[]): number {
  let top = -1;
  let best = 0;
  segments.forEach((s, i) => {
    if ("coins" in s && s.coins > best) {
      best = s.coins;
      top = i;
    }
  });
  return top;
}

/** The top prize is gold; the rest take turns, and no two neighbours match. */
export function wedgeColors(segments: readonly Segment[]): string[] {
  const top = topWedge(segments);
  const out: string[] = [];
  let turn = 0;
  segments.forEach((_, i) => {
    if (i === top) return void out.push(TOP_COLOR);
    const taken = [out[i - 1], i === segments.length - 1 ? out[0] : undefined];
    let c = COLORS[turn++ % COLORS.length]!;
    while (taken.includes(c)) c = COLORS[(COLORS.indexOf(c) + 1) % COLORS.length]!;
    out.push(c);
  });
  return out;
}

/** The same as the live face wants them: linear, one after another, all of them. */
export function wedgePaint(segments: readonly Segment[]): number[] {
  const flat = wedgeColors(segments).flatMap(linearRGB);
  while (flat.length < MAX_WEDGES * 3) flat.push(0);
  return flat.slice(0, MAX_WEDGES * 3);
}

/** One wedge's writing, as if the wedge pointed straight up from the middle.
 *  Every length is in half-widths of the label picture, which is the face's
 *  radius: 1 is the face's edge. */
export interface WedgeLabel {
  /** Empty on a wedge that is only a picture: a box, an avatar, a die. */
  text: string;
  /** Font size, and how far out the middle of the amount sits. */
  size: number;
  textR: number;
  icon: "coin" | "gem" | WedgeItem;
  iconR: number;
  /** From its middle to its edge. */
  iconSize: number;
  /** The "Very rare" tag's middle, height and widest width, or null. */
  tag: { r: number; height: number; width: number } | null;
  ink: string;
  edge: string;
}

const textWidth = (text: string) => [...text].reduce((w, c) => w + (DIGITS[c]?.advance ?? 0), 0) / 1000;
/** How much of a wedge's width, at the amount's distance, the amount may fill. */
const FILL = 0.84;

export function wedgeLabels(segments: readonly Segment[]): WedgeLabel[] {
  const n = Math.max(1, segments.length);
  const half = Math.tan(Math.PI / Math.max(3, n));
  const wide = n < 7;
  const top = topWedge(segments);
  return segments.map((s, i) => {
    if ("item" in s) {
      // As large as the wedge is wide where it stands, clear of the ribs.
      const iconR = 0.64;
      return { text: "", size: 0, textR: iconR, icon: s.item, iconR, iconSize: Math.min(0.23, iconR * Math.sin(Math.PI / Math.max(3, n)) - 0.008), tag: null, ink: "#FFFFFF", edge: "#3B0A5E" };
    }
    const amount = "gems" in s ? s.gems : s.coins;
    const text = String(amount).replace(/\B(?=(\d{3})+$)/g, ",");
    const textR = s.jackpot ? 0.655 : 0.735;
    return {
      text,
      size: Math.min(wide ? 0.18 : 0.16, (2 * textR * half * FILL) / textWidth(text)),
      textR,
      icon: "gems" in s ? "gem" : "coin",
      iconR: s.jackpot ? 0.435 : 0.5,
      iconSize: wide ? 0.115 : 0.094,
      tag: s.jackpot ? { r: 0.835, height: 0.088, width: 2 * 0.835 * half * 0.8 } : null,
      ink: i === top ? "#5B2A00" : "#FFFFFF",
      edge: i === top ? "#FFE9A8" : "#3B0A5E",
    };
  });
}
