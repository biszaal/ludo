import { describe, expect, it } from "vitest";

import { chatSheetHeight, ROOM_SHARE } from "../src/lib/chatLayout";
import { contentMaxWidth, layoutTier, uiScale } from "../src/lib/layout";
import { nameRoom, nameShift, quickFit, roomFit, TABLE, talkingFit, type Screen } from "../src/lib/roomFit";

const screen = (width: number, height: number, top: number, bottom: number): Screen => {
  const tier = layoutTier(width, height);
  return { width, height, top, bottom, maxWidth: contentMaxWidth(tier), scale: uiScale(tier) };
};
/** Upright: the small iPhone, two cheap Androids with the three buttons, two iPhones, two tablets. */
const PHONES: [string, Screen][] = [
  ["iPhone SE", screen(375, 667, 20, 0)],
  ["Android 360x640", screen(360, 640, 24, 48)],
  ["Android 360x800", screen(360, 800, 24, 48)],
  ["iPhone 17 Pro", screen(402, 874, 62, 34)],
  ["iPhone Pro Max", screen(440, 956, 62, 34)],
  ["iPad mini", screen(744, 1133, 24, 20)],
  ["iPad Pro", screen(1024, 1366, 24, 20)],
];

describe("roomFit", () => {
  it.each(PHONES)("shows the table and every key at once on %s", (_, s) => {
    const f = roomFit(s, { bots: true, mode: true });
    expect(f.fits).toBe(true);
    const foot = f.bots + f.talk + f.low + f.key + 3 * f.gap + f.below;
    expect(s.top + 55 * s.scale + f.code + TABLE.height * f.k + 2 * f.note + foot).toBeLessThanOrEqual(s.height);
    expect(TABLE.width * f.k).toBeLessThanOrEqual(Math.min(s.width, s.maxWidth ?? Infinity));
  });

  it("has the size of the preview on a normal iPhone", () => {
    expect(roomFit(PHONES[3]![1], { bots: true, mode: false }).k).toBe(1);
  });

  it("gives the table of a coin room the place the bots switch doesn't need", () => {
    const se = PHONES[0]![1];
    expect(roomFit(se, { bots: false, mode: false }).k).toBeGreaterThan(roomFit(se, { bots: true, mode: false }).k);
  });

  it("scrolls when the screen is too low for it, as on its side", () => {
    expect(roomFit(screen(874, 402, 0, 21), { bots: true, mode: false }).fits).toBe(false);
  });
});

describe("quickFit", () => {
  it.each(PHONES)("keeps the ad and everything over it on %s", (_, s) => {
    const f = quickFit(s, { ad: 250, mode: true });
    expect(f.fits).toBe(true);
    expect(s.top + 55 * s.scale + f.note + TABLE.height * f.k + f.gap + f.words + 12 + 250 + f.below).toBeLessThanOrEqual(s.height);
  });
});

describe("nameRoom", () => {
  it.each(PHONES)("keeps a long name on the screen, and clear of the one across the table, on %s", (_, s) => {
    for (const mode of [true, false]) {
      const { k } = roomFit(s, { bots: true, mode });
      const edge = (s.width - TABLE.width * k) / 2 + 60 * k;
      const room = nameRoom(k, edge);
      expect(room.out).toBeLessThan(edge);
      expect(room.in * 2).toBeLessThan((TABLE.width - 120) * k);
      // "Anfitrião" beside a first name takes 111.
      expect(room.out + room.in).toBeGreaterThanOrEqual(111 * Math.min(1, s.scale));
    }
  });
});

describe("nameShift", () => {
  it("leaves a short name in the middle of its seat, and moves a long one in by what sticks out", () => {
    const room = { out: 56, in: 84 };
    expect(nameShift(60, room)).toBe(0);
    expect(nameShift(112, room)).toBe(0);
    expect(nameShift(140, room)).toBe(14);
  });
});

describe("talkingFit", () => {
  it.each(PHONES)("keeps the faces in sight above the chat and the keyboard on %s", (_, s) => {
    const f = roomFit(s, { bots: true, mode: false });
    const keyboard = s.scale > 1 ? 380 : s.height < 700 ? 260 : 336;
    const sheet = chatSheetHeight({ windowHeight: s.height, insetTop: s.top, insetBottom: s.bottom, keyboardHeight: keyboard, share: ROOM_SHARE });
    const to = s.height - keyboard - sheet;
    const from = s.top + (f.slim ? 0 : 55 * s.scale);
    const { zoom, middle } = talkingFit({ from, to, tall: TABLE.height * f.k, rest: s.height / 2 });
    const tall = TABLE.height * f.k * zoom;
    expect(middle - tall / 2).toBeGreaterThanOrEqual(from);
    expect(middle + tall / 2).toBeLessThanOrEqual(to);
    // A face is 78 of the table's 330.
    expect((tall * 78) / TABLE.height).toBeGreaterThanOrEqual(24);
  });

  it("never makes the table larger than it was", () => {
    expect(talkingFit({ from: 0, to: 900, tall: 330, rest: 450 })).toEqual({ zoom: 1, middle: 450 });
  });

  it("moves it only as far as it has to", () => {
    // 100 to 265 with the air round it: up, and not to the middle of a large free space.
    expect(talkingFit({ from: 0, to: 400, tall: 330, rest: 300 })).toEqual({ zoom: 1, middle: 227 });
    expect(talkingFit({ from: 200, to: 900, tall: 330, rest: 300 })).toEqual({ zoom: 1, middle: 373 });
  });
});
