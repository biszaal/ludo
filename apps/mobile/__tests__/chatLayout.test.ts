/**
 * The in-game chat's arithmetic: how long a bubble stays, how tall the sheet
 * may be, how messages group, and what the turn clock in the header reads. The
 * components only draw what these say.
 */

import { describe, expect, it } from "vitest";
import {
  BUBBLE_REACTION_MS,
  CHAT_COMPOSER,
  CHAT_HEADER,
  CHAT_QUICK_ROW,
  ROOM_SHARE,
  bubbleHoldMs,
  bubbleLeftMs,
  chatSheetHeight,
  isLowOnTime,
  latestUnread,
  transcript,
  turnLeft,
} from "../src/lib/chatLayout";
import type { ChatEvent } from "../src/lib/chat";

const ev = (id: string, fromUserId: string, value: string, kind: ChatEvent["kind"] = "text"): ChatEvent => ({
  id,
  kind,
  value,
  fromUserId,
  at: 0,
});

describe("bubbleHoldMs", () => {
  it("gives a longer text longer on screen", () => {
    expect(bubbleHoldMs("text", "x".repeat(80), false)).toBeGreaterThan(bubbleHoldMs("text", "x".repeat(30), false));
  });

  it("never flashes a short text, and never parks a long one", () => {
    expect(bubbleHoldMs("text", "GG", false)).toBe(3000);
    expect(bubbleHoldMs("text", "x".repeat(400), false)).toBe(7000);
  });

  it("clears the player's own text sooner, since they know what it says", () => {
    const text = "x".repeat(60);
    expect(bubbleHoldMs("text", text, true)).toBeLessThan(bubbleHoldMs("text", text, false));
  });

  it("holds every emoji for the same time, whoever sent it", () => {
    expect(bubbleHoldMs("reaction", "laugh", false)).toBe(BUBBLE_REACTION_MS);
    expect(bubbleHoldMs("reaction", "laugh", true)).toBe(BUBBLE_REACTION_MS);
  });
});

describe("bubbleLeftMs", () => {
  const said = { kind: "text" as const, text: "Ready?", own: false, at: 10_000 };

  it("is the whole time for a message that has just come in", () => {
    expect(bubbleLeftMs({ ...said, now: 10_000 })).toBe(bubbleHoldMs("text", "Ready?", false));
  });

  it("is the rest of it when the game opens in the middle, and nothing after that", () => {
    expect(bubbleLeftMs({ ...said, now: 12_000 })).toBe(1000);
    expect(bubbleLeftMs({ ...said, now: 13_000 })).toBe(0);
    expect(bubbleLeftMs({ ...said, now: 500_000 })).toBe(0);
  });

  it("is never longer than that time, when the phone's clock was put back", () => {
    expect(bubbleLeftMs({ ...said, now: 1000 })).toBe(3000);
  });
});

describe("chatSheetHeight", () => {
  const iphone = { windowHeight: 874, insetTop: 62, insetBottom: 34 };
  const fixed = CHAT_HEADER + CHAT_COMPOSER + CHAT_QUICK_ROW;

  it("takes 60% of the room above the keyboard, so the game shows over it", () => {
    // 874 - 62 - 329 = 483 free
    expect(chatSheetHeight({ ...iphone, keyboardHeight: 329 })).toBe(290);
  });

  it("takes half of it in a waiting room, so the whole table stays in sight", () => {
    expect(chatSheetHeight({ ...iphone, keyboardHeight: 329, share: ROOM_SHARE })).toBe(242);
  });

  it("never reaches the status bar, on any phone the app runs on", () => {
    for (const windowHeight of [568, 667, 736, 800, 874, 956, 1180]) {
      for (const keyboardHeight of [216, 260, 300, 346, 420]) {
        const free = windowHeight - 62 - keyboardHeight;
        expect(chatSheetHeight({ windowHeight, insetTop: 62, insetBottom: 34, keyboardHeight })).toBeLessThanOrEqual(free);
      }
    }
  });

  it("still leaves about two messages to read on a short phone", () => {
    const h = chatSheetHeight({ windowHeight: 667, insetTop: 20, insetBottom: 0, keyboardHeight: 260 });
    expect(h - fixed).toBeGreaterThanOrEqual(80);
  });

  it("with the keyboard down, takes about half the screen and clears the home bar", () => {
    const h = chatSheetHeight({ ...iphone, keyboardHeight: 0 });
    expect(h).toBe(Math.round(874 * 0.52));
    expect(h - fixed - iphone.insetBottom).toBeGreaterThan(200);
  });
});

describe("chatSheetHeight while the keyboard moves", () => {
  it("never jumps: a small keyboard step is a small step in height", () => {
    for (const room of [{ windowHeight: 874, insetTop: 62, insetBottom: 34 }, { windowHeight: 667, insetTop: 20, insetBottom: 0 }]) {
      let last = chatSheetHeight({ ...room, keyboardHeight: 0 });
      for (let kb = 1; kb <= 346; kb++) {
        const now = chatSheetHeight({ ...room, keyboardHeight: kb });
        expect(Math.abs(now - last)).toBeLessThanOrEqual(2);
        last = now;
      }
    }
  });
});

describe("transcript", () => {
  it("names a sender once per run of messages", () => {
    const rows = transcript([ev("1", "a", "hi"), ev("2", "a", "there"), ev("3", "b", "yo"), ev("4", "a", "ok")]);
    expect(rows.map((r) => [r.event.id, r.first])).toEqual([
      ["1", true],
      ["2", false],
      ["3", true],
      ["4", true],
    ]);
  });

  it("leaves emoji out, and does not let one break up a run", () => {
    const rows = transcript([ev("1", "a", "hi"), ev("2", "b", "laugh", "reaction"), ev("3", "a", "there")]);
    expect(rows.map((r) => [r.event.id, r.first])).toEqual([
      ["1", true],
      ["3", false],
    ]);
  });
});

describe("latestUnread", () => {
  const chat = [ev("1", "a", "first"), ev("2", "b", "second"), ev("3", "me", "mine"), ev("4", "a", "laugh", "reaction")];

  it("is the newest text from somebody else", () => {
    expect(latestUnread(chat, "me", 2)?.value).toBe("second");
  });

  it("is nothing once everything has been read", () => {
    expect(latestUnread(chat, "me", 0)).toBeNull();
  });
});

describe("turnLeft", () => {
  it("counts whole seconds down from the turn's own length", () => {
    expect(turnLeft({ startedAt: 1000, seconds: 30, now: 1000 })).toEqual({ seconds: 30, fraction: 1 });
    expect(turnLeft({ startedAt: 1000, seconds: 30, now: 16_000 })).toEqual({ seconds: 15, fraction: 0.5 });
    expect(turnLeft({ startedAt: 1000, seconds: 30, now: 30_500 }).seconds).toBe(1);
  });

  it("stops at zero", () => {
    expect(turnLeft({ startedAt: 0, seconds: 30, now: 45_000 })).toEqual({ seconds: 0, fraction: 0 });
  });

  it("never reads more than a full turn if the phone's clock steps back", () => {
    expect(turnLeft({ startedAt: 5000, seconds: 30, now: 1000 })).toEqual({ seconds: 30, fraction: 1 });
  });

  it("turns red with the ring on the avatar: at three tenths", () => {
    expect(isLowOnTime(0.31)).toBe(false);
    expect(isLowOnTime(0.3)).toBe(true);
  });
});
