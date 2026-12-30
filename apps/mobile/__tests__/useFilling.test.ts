import { describe, expect, it } from "vitest";
import { filled } from "../src/lib/useFilling";

const drawn = (total: number, start: number, first: number, more: number) =>
  Array.from({ length: total }, (_, i) => i).filter((i) => filled(i, start, first, more));

describe("filling a grid", () => {
  it("starts with the first rows", () => {
    expect(drawn(22, 0, 6, 0)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("starts where the grid opens and grows both ways", () => {
    expect(drawn(22, 12, 4, 0)).toEqual([12, 13, 14, 15]);
    expect(drawn(22, 12, 4, 4)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it("ends with every tile", () => {
    expect(drawn(22, 12, 4, 12)).toHaveLength(22);
  });
});
