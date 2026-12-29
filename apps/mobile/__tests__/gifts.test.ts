/**
 * Gift notes (0104): which letters this phone shows, what happens when the
 * report that one was read gets lost, and that a new account never sees the
 * last one's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/net/api", () => ({ getGiftNotes: vi.fn(), markGiftSeen: vi.fn() }));

import * as api from "../src/net/api";
import { FLIGHT_COUNT, FLIGHT_MS, flightMs, sortNotes, takeOffMs, type GiftNote } from "../src/lib/gifts";
import { useGifts } from "../src/store/giftStore";

const getGiftNotes = vi.mocked(api.getGiftNotes);
const markGiftSeen = vi.mocked(api.markGiftSeen);
const note = (id: string, over: Partial<GiftNote> = {}): GiftNote => ({ id, title: "T", message: "M", signature: null, coins: 10, gems: 0, ...over });
const ids = () => useGifts.getState().notes.map((n) => n.id);
/** Let the store ask again without waiting out its throttle. */
const loadAgain = () => {
  useGifts.setState({ loadedAt: 0 });
  return useGifts.getState().load();
};

beforeEach(() => {
  vi.resetAllMocks();
  markGiftSeen.mockResolvedValue();
  useGifts.setState({ notes: [], closed: [], loadedAt: 0 });
});

describe("sortNotes", () => {
  it("keeps the server's order and splits off what was already closed here", () => {
    expect(sortNotes([note("a"), note("b"), note("c")], ["b"])).toEqual({ show: [note("a"), note("c")], report: ["b"] });
  });
});

describe("gift store", () => {
  it("shows a note's own words and amounts, untouched", async () => {
    const mine = note("a", { title: "धन्यवाद", message: "Line one\nLine two", signature: "Bishal", coins: 0, gems: 7 });
    getGiftNotes.mockResolvedValue([mine]);
    await useGifts.getState().load();
    expect(useGifts.getState().notes).toEqual([mine]);
  });

  it("closing a note removes it and reports it once; the next one is up", async () => {
    getGiftNotes.mockResolvedValue([note("a"), note("b")]);
    await useGifts.getState().load();
    useGifts.getState().close("a");
    expect(ids()).toEqual(["b"]);
    expect(markGiftSeen.mock.calls).toEqual([["a"]]);
  });

  it("a lost report never brings the note back, and is sent again", async () => {
    getGiftNotes.mockResolvedValue([note("a")]);
    markGiftSeen.mockRejectedValueOnce(new Error("offline"));
    await useGifts.getState().load();
    useGifts.getState().close("a");
    await loadAgain();
    expect(ids()).toEqual([]);
    expect(markGiftSeen).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when the server can't answer, and keeps what it had", async () => {
    getGiftNotes.mockResolvedValueOnce([note("a")]).mockRejectedValueOnce(new Error("no such table"));
    await useGifts.getState().load();
    await loadAgain();
    expect(ids()).toEqual(["a"]);
  });

  it("asks at most once a minute", async () => {
    getGiftNotes.mockResolvedValue([]);
    await useGifts.getState().load();
    await useGifts.getState().load();
    expect(getGiftNotes).toHaveBeenCalledTimes(1);
  });

  it("asks again at once when there was no account to ask for", async () => {
    getGiftNotes.mockResolvedValueOnce(null).mockResolvedValueOnce([note("a")]);
    await useGifts.getState().load();
    await useGifts.getState().load();
    expect(ids()).toEqual(["a"]);
  });

  it("drops an answer that arrives after the account changed, and lets the new one ask at once", async () => {
    let answer: (n: GiftNote[]) => void = () => {};
    getGiftNotes.mockReturnValueOnce(new Promise((r) => (answer = r))).mockResolvedValueOnce([note("new")]);
    const old = useGifts.getState().load();
    useGifts.getState().reset();
    answer([note("old")]);
    await old;
    expect(ids()).toEqual([]);
    await useGifts.getState().load();
    expect(ids()).toEqual(["new"]);
  });
});

describe("the flight to the wallet", () => {
  it("lasts until the last piece is down, for one currency or both", () => {
    expect(flightMs([])).toBe(0);
    expect(flightMs(["coin"])).toBe(takeOffMs("coin", FLIGHT_COUNT.coin - 1) + FLIGHT_MS);
    expect(flightMs(["coin", "gem"])).toBeGreaterThanOrEqual(flightMs(["gem"]));
  });
});
