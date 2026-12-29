import { describe, expect, it } from "vitest";
import { EMOJI_COLUMNS, EMOJI_FRAMES, EMOJI_LOOP_MS, EMOJI_ROWS, frameAt, frameShift } from "../src/lib/emojiFrames";

describe("frameAt", () => {
  it("runs from the first frame to the last and never past it", () => {
    expect(frameAt(0)).toBe(0);
    expect(frameAt(0.5)).toBe(15);
    expect(frameAt(0.999)).toBe(29);
    expect(frameAt(1)).toBe(29);
  });

  it("shows every frame once a loop, twenty a second", () => {
    const seen = new Set(Array.from({ length: 300 }, (_, i) => frameAt(i / 300)));
    expect([...seen]).toEqual(Array.from({ length: EMOJI_FRAMES }, (_, i) => i));
    expect(EMOJI_FRAMES).toBe(EMOJI_COLUMNS * EMOJI_ROWS);
    expect(EMOJI_FRAMES / (EMOJI_LOOP_MS / 1000)).toBe(20);
  });
});

describe("frameShift", () => {
  it("brings each cell of the sheet under the window", () => {
    expect(frameShift(0, 76)).toEqual({ x: 0, y: 0 });
    expect(frameShift(5, 76)).toEqual({ x: -380, y: 0 });
    expect(frameShift(6, 76)).toEqual({ x: 0, y: -76 });
    expect(frameShift(29, 76)).toEqual({ x: -380, y: -304 });
  });
});
