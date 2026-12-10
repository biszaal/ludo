import { describe, expect, it } from "vitest";
import { cancelReport, searchPhase } from "../src/lib/quickSearch";

const search = { startedAt: 1_000, fillDueAt: 5_000, filling: false };

describe("quick-match cancel report (0095)", () => {
  it("reads waiting before the seat fill, filling while it is out, error over both", () => {
    expect(searchPhase(search, null)).toBe("waiting");
    expect(searchPhase({ ...search, filling: true }, null)).toBe("filling");
    expect(searchPhase({ ...search, filling: true }, "Network error")).toBe("error");
  });

  it("measures the search from the tap, never negative", () => {
    expect(cancelReport(search, null, 6_400)).toEqual({ searchMs: 5_400, phase: "waiting" });
    expect(cancelReport(search, null, 500)).toEqual({ searchMs: 0, phase: "waiting" });
  });

  it("sends nothing outside a search", () => {
    expect(cancelReport(null, null, 6_400)).toBeUndefined();
  });
});
