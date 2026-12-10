/**
 * The offline-play tally: counts only, one report per finished day, retries
 * deduplicated by a per-day random id, nothing kept past what the server takes.
 */
import { describe, expect, it } from "vitest";
import { countGame, dropDay, dueReports, localDay, newReportId, pruneOld, type Ledger } from "../src/lib/offlinePlay";

const ai2 = { kind: "ai" as const, variant: "classic" as const, players: 2 };
const pass4 = { kind: "pass" as const, variant: "frenzy" as const, players: 4 };
let n = 0;
const id = () => `id-${++n}`;

describe("offline play tally", () => {
  it("counts starts and finishes per bucket and per day", () => {
    let l: Ledger = {};
    l = countGame(l, "2026-12-09", ai2, "started", id);
    l = countGame(l, "2026-12-09", ai2, "started", id);
    l = countGame(l, "2026-12-09", ai2, "finished", id);
    l = countGame(l, "2026-12-09", pass4, "started", id);
    expect(l["2026-12-09"]!.buckets).toEqual({
      "ai:classic:2": { started: 2, finished: 1 },
      "pass:frenzy:4": { started: 1, finished: 0 },
    });
  });

  it("draws one report id per day, and a new one the next day", () => {
    let l: Ledger = {};
    l = countGame(l, "2026-12-09", ai2, "started", id);
    l = countGame(l, "2026-12-09", pass4, "started", id);
    l = countGame(l, "2026-12-10", ai2, "started", id);
    expect(l["2026-12-09"]!.reportId).not.toBe(l["2026-12-10"]!.reportId);
    const first = l["2026-12-09"]!.reportId;
    l = countGame(l, "2026-12-09", ai2, "finished", id);
    expect(l["2026-12-09"]!.reportId).toBe(first);
  });

  it("only whole days before today are due, oldest first; today is still counting", () => {
    let l: Ledger = {};
    l = countGame(l, "2026-12-10", ai2, "started", id);
    l = countGame(l, "2026-12-08", ai2, "started", id);
    l = countGame(l, "2026-12-09", pass4, "finished", id);
    const due = dueReports(l, "2026-12-10");
    expect(due.map((d) => d.day)).toEqual(["2026-12-08", "2026-12-09"]);
    expect(due[1]!.rows).toEqual([{ kind: "pass", variant: "frenzy", players: 4, started: 0, finished: 1 }]);
  });

  it("a report row carries counts and nothing else", () => {
    const l = countGame({}, "2026-12-09", ai2, "started", id);
    const row = dueReports(l, "2026-12-10")[0]!.rows[0]!;
    expect(Object.keys(row).sort()).toEqual(["finished", "kind", "players", "started", "variant"]);
  });

  it("a sent day is dropped; days too old for the server are forgotten", () => {
    let l: Ledger = {};
    l = countGame(l, "2026-12-09", ai2, "started", id);
    l = countGame(l, "2026-11-01", ai2, "started", id);
    l = dropDay(l, "2026-12-09");
    expect(Object.keys(l)).toEqual(["2026-11-01"]);
    l = pruneOld(l, new Date(2026, 11, 10, 12).getTime());
    expect(l).toEqual({});
  });

  it("ignores seat counts the server would refuse", () => {
    expect(countGame({}, "2026-12-09", { ...ai2, players: 5 }, "started", id)).toEqual({});
  });

  it("caps a bucket at the server's limit", () => {
    let l: Ledger = {};
    for (let i = 0; i < 510; i++) l = countGame(l, "2026-12-09", ai2, "started", id);
    expect(l["2026-12-09"]!.buckets["ai:classic:2"]!.started).toBe(500);
  });

  it("report ids are UUID-shaped, and the day is the device's local date", () => {
    expect(newReportId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(localDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe("2026-01-05");
  });
});
