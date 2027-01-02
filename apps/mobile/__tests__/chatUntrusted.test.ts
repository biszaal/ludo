/**
 * Chat text and reactions come from other players, so any string can arrive.
 * Names that every JavaScript object already has ("__proto__", "constructor")
 * must not be found in our lookup tables: what comes back is not text, and
 * drawing it takes the game down for everybody in the room.
 */

import { describe, expect, it, vi } from "vitest";

// The emoji registry require()s its sprites; Metro turns those into ids, and
// plain Node would try to run the picture as code.
vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".webp"] = (m) => {
    m.exports = 1;
  };
});

import { displayPhrase } from "../src/lib/chatPhrases";
import { EMOJIS, resolveEmoji } from "../src/lib/emoji";
import { TRAY_EMOJIS } from "../src/lib/layout";

const BUILT_IN = ["__proto__", "constructor", "toString", "valueOf", "hasOwnProperty"];

describe("text from other players", () => {
  it.each(BUILT_IN)("shows %s as typed", (text) => {
    expect(displayPhrase(text)).toBe(text);
  });

  it.each(BUILT_IN)("has no emoji for %s", (value) => {
    expect(resolveEmoji(value)).toBeNull();
  });

  it("still finds the real ones, old builds' included", () => {
    expect(displayPhrase("Nice move!")).toBe("Nice move!");
    expect(resolveEmoji("laugh")?.id).toBe("laugh");
    expect(resolveEmoji("😂")?.id).toBe("laugh");
    expect(resolveEmoji("🔥")?.id).toBe("fire");
  });

  it("finds every emoji by the name it is sent under", () => {
    for (const emoji of EMOJIS) expect(resolveEmoji(emoji.id)).toBe(emoji);
  });

  it("are as many as the tray makes room for", () => {
    expect(EMOJIS).toHaveLength(TRAY_EMOJIS);
  });
});
