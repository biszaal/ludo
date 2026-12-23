import { beforeEach, describe, expect, it } from "vitest";
import { reportBoardShown, resetBoardShownForTests } from "../src/lib/boardShown";

describe("reportBoardShown", () => {
  beforeEach(() => resetBoardShownForTests());

  it("sends once per game for the session", () => {
    const sent: string[] = [];
    const send = (id: string) => sent.push(id);
    expect(reportBoardShown("g1", send)).toBe(true);
    expect(reportBoardShown("g1", send)).toBe(false);
    expect(reportBoardShown("g2", send)).toBe(true);
    expect(sent).toEqual(["g1", "g2"]);
  });

  it("re-renders of the same game send nothing more", () => {
    let calls = 0;
    const send = () => {
      calls++;
    };
    reportBoardShown("g1", send);
    reportBoardShown("g1", send);
    expect(calls).toBe(1);
  });
});
