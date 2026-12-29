/**
 * A dropped reaction voice has to be freed, not only forgotten. Android gives an
 * app 40 audio tracks; a player that was removed but never released keeps its
 * track, and when they run out every sound in the game goes silent.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

const { players } = vi.hoisted(() => ({ players: [] as { freed: boolean; removed: boolean; plays: number }[] }));

vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions;
  for (const ext of [".webp", ".wav", ".mp3"]) extensions[ext] = (m) => { m.exports = 1; };
});

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-audio", () => ({
  setAudioModeAsync: async () => {},
  createAudioPlayer: () => {
    const state = { freed: false, removed: false, plays: 0 };
    players.push(state);
    return {
      volume: 1,
      loop: false,
      currentTime: 0,
      play: () => { state.plays += 1; },
      pause: () => {},
      seekTo: async () => {},
      addListener: () => ({ remove: () => {} }),
      // The library's own order matters: once released, any other call throws.
      remove: () => { if (state.freed) throw new Error("released"); state.removed = true; },
      release: () => { state.freed = true; },
    };
  },
}));

import { EMOJIS } from "../src/lib/emoji";
import { initSound, playSound, warmReactionSound } from "../src/lib/sound";
import { MAX_VOICES } from "../src/lib/soundPool";

const alive = () => players.filter((p) => !p.freed).length;

describe("reaction voices", () => {
  let before = 0;
  beforeAll(async () => {
    vi.useFakeTimers();
    await initSound();
    before = alive();
  });

  it("never holds more than eight, however many are sent", () => {
    for (let round = 0; round < 3; round += 1) {
      for (const emoji of EMOJIS) {
        warmReactionSound(emoji.sound);
        playSound(emoji.sound);
        expect(alive()).toBeLessThanOrEqual(before + MAX_VOICES);
      }
    }
    expect(alive()).toBe(before + MAX_VOICES);
  });

  it("plays every one of them", () => {
    expect(players.slice(before).reduce((n, p) => n + p.plays, 0)).toBe(3 * EMOJIS.length);
  });

  it("takes a freed player off the library's list too", () => {
    expect(players.filter((p) => p.freed && !p.removed)).toEqual([]);
  });
});
