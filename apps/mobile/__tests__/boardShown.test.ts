import { beforeEach, describe, expect, it } from "vitest";
import { isForeground, reportBoardShown, resetBoardShownForTests } from "../src/lib/boardShown";

describe("reportBoardShown", () => {
  beforeEach(() => resetBoardShownForTests());

  it("sends once per game for the session", () => {
    const sent: string[] = [];
    const send = (id: string) => sent.push(id);
    expect(reportBoardShown("g1", true, send)).toBe(true);
    expect(reportBoardShown("g1", true, send)).toBe(false);
    expect(reportBoardShown("g2", true, send)).toBe(true);
    expect(sent).toEqual(["g1", "g2"]);
  });

  it("re-renders of the same game send nothing more", () => {
    let calls = 0;
    const send = () => {
      calls++;
    };
    reportBoardShown("g1", true, send);
    reportBoardShown("g1", true, send);
    expect(calls).toBe(1);
  });

  it("sends nothing while the board is behind another app, and does not use up the report", () => {
    const sent: string[] = [];
    const send = (id: string) => sent.push(id);
    expect(reportBoardShown("g1", false, send)).toBe(false);
    expect(sent).toEqual([]);
    // Back in front with the board still up: the report is still owed.
    expect(reportBoardShown("g1", true, send)).toBe(true);
    expect(sent).toEqual(["g1"]);
  });
});

describe("isForeground", () => {
  it("is false only for background and inactive", () => {
    expect(isForeground("active")).toBe(true);
    expect(isForeground("unknown")).toBe(true);
    expect(isForeground(null)).toBe(true);
    expect(isForeground("background")).toBe(false);
    expect(isForeground("inactive")).toBe(false);
  });
});
