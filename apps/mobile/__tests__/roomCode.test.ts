import { describe, expect, it } from "vitest";

import { canJoin, cleanCode } from "../src/lib/roomCode";

describe("cleanCode", () => {
  it.each([
    ["ktr7", "KTR7"],
    ["ab-12x", "AB12"],
    ["  k t r 7 ", "KTR7"],
    ["Code: KTR7", "CODE"],
    ["é✓x", "X"],
    ["", ""],
  ])("%j becomes %j", (typed, code) => expect(cleanCode(typed)).toBe(code));
});

describe("canJoin", () => {
  it("opens at three characters, as the server has always allowed", () => {
    expect(["", "KT", "KTR", "KTR7"].map(canJoin)).toEqual([false, false, true, true]);
  });
});
