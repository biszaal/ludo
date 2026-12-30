/**
 * Dice that sound like what they are made of. A phone gives an app a limited
 * number of audio players, so only the dice at the table may hold any, and each
 * one that is dropped has to be freed (see soundVoices.test.ts).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

interface Player { file: string; freed: boolean; plays: number }
const { players } = vi.hoisted(() => ({ players: [] as { file: string; freed: boolean; plays: number }[] }));

// A sound's "module" is its path here, so a test can tell which file was played.
vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  for (const ext of [".webp", ".wav", ".mp3"]) extensions[ext] = (m, path) => { m.exports = path; };
});

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-audio", () => ({
  setAudioModeAsync: async () => {},
  createAudioPlayer: (file: string) => {
    const state = { file: String(file), freed: false, plays: 0 };
    players.push(state);
    return {
      volume: 1,
      loop: false,
      currentTime: 0,
      play: () => { state.plays += 1; },
      pause: () => {},
      seekTo: async () => {},
      addListener: () => ({ remove: () => {} }),
      remove: () => {},
      release: () => { state.freed = true; },
    };
  },
}));

import { DICE_TONES, dieHitDelayMs, type DiceTone } from "../src/lib/diceSound";
import { initSound, playDiceLanding, playDiceRattle, setDiceTable } from "../src/lib/sound";
import { DICE_LANDING_MS } from "../src/lib/moveTiming";
import { DICE_SKINS } from "../src/render/diceSkins";
import { HIT_AT } from "../src/render/dieRoll";
import { useSettings } from "../src/store/settingsStore";

const ALL: DiceTone[] = ["wood", "metal", "glass", "stone", "plastic"];
const name = (p: Player) => p.file.split("/audio/dice/")[1]?.replace(".wav", "");
const held = () => players.filter((p) => !p.freed && name(p)).map((p) => name(p)!).sort();
const heard = () => players.filter((p) => p.plays > 0 && name(p)).map((p) => name(p)!).sort();
const sounded = (f: () => void): string[] => {
  const before = new Map(players.map((p) => [p, p.plays]));
  f();
  return players.filter((p) => p.plays > (before.get(p) ?? 0)).map((p) => name(p)!);
};

beforeAll(async () => {
  vi.useFakeTimers();
  await initSound();
});
beforeEach(() => {
  useSettings.setState({ soundOn: true, soundVolume: 1 });
  setDiceTable([]);
});

describe("which sound a die makes", () => {
  it("gives every skin a material", () => {
    expect(Object.keys(DICE_TONES).sort()).toEqual(Object.keys(DICE_SKINS).sort());
  });

  it("rattles and lands in the roller's own material", () => {
    setDiceTable(["wood", "metal"]);
    expect(sounded(() => playDiceRattle("wood"))).toEqual(["wood-rattle"]);
    expect(sounded(() => playDiceLanding("metal"))[0]).toMatch(/^metal-land/);
  });

  it("does not land the same way twice running", () => {
    setDiceTable(["stone"]);
    const first = sounded(() => playDiceLanding("stone"));
    vi.advanceTimersByTime(3000);
    const second = sounded(() => playDiceLanding("stone"));
    vi.advanceTimersByTime(3000);
    const third = sounded(() => playDiceLanding("stone"));
    expect(second).not.toEqual(first);
    expect(third).toEqual(first);
  });

  it("is silent with the game's sound off", () => {
    setDiceTable(["glass"]);
    useSettings.setState({ soundOn: false });
    expect(sounded(() => { playDiceRattle("glass"); playDiceLanding("glass"); })).toEqual([]);
  });
});

describe("what a table of dice costs the phone", () => {
  it("holds nothing until there is a die to roll", () => {
    expect(held()).toEqual([]);
  });

  it("has a table's sounds ready before anybody rolls", () => {
    const already = heard().length;
    setDiceTable(["plastic", "glass", "plastic"]);
    expect(held()).toEqual(["glass-land1", "glass-land2", "glass-rattle", "plastic-land1", "plastic-land2", "plastic-rattle"]);
    expect(heard().length).toBe(already);
  });

  it("never holds more than eight players, whatever is on the table", () => {
    setDiceTable(["wood", "metal", "glass", "stone"]);
    expect(held()).toHaveLength(8);
    for (const tone of ALL) {
      playDiceRattle(tone);
      playDiceLanding(tone);
      expect(held().length).toBeLessThanOrEqual(8);
    }
  });

  it("frees the last table's sounds", () => {
    setDiceTable(["wood"]);
    setDiceTable(["metal"]);
    expect(held()).toEqual(["metal-land1", "metal-land2", "metal-rattle"]);
  });

  it("keeps a sound it still needs", () => {
    setDiceTable(["wood"]);
    const mine = players.filter((p) => !p.freed && name(p) === "wood-rattle");
    setDiceTable(["wood", "glass"]);
    expect(players.filter((p) => !p.freed && name(p) === "wood-rattle")).toEqual(mine);
  });

  it("still sounds for a die nobody announced, like one in the shop", () => {
    expect(sounded(() => playDiceRattle("metal"))).toEqual(["metal-rattle"]);
  });
});

describe("when the landing is asked for", () => {
  it("is early by the phone's own delay, so it is heard as the die hits", () => {
    expect(dieHitDelayMs(DICE_LANDING_MS, HIT_AT, 90)).toBeCloseTo(310);
  });

  it("is at once when the phone is slower than the throw", () => {
    expect(dieHitDelayMs(200, HIT_AT, 300)).toBe(0);
  });
});

describe("the recordings", () => {
  const DIR = join(__dirname, "..", "assets", "audio", "dice");
  const source = readFileSync(join(__dirname, "..", "src", "lib", "sound.ts"), "utf8");
  const clips = [...source.matchAll(/audio\/dice\/([a-z0-9-]+)\.wav"\).*?ms: (\d+)/g)].map(([, file, ms]) => {
    const wav = readFileSync(join(DIR, `${file}.wav`));
    const rate = wav.readUInt32LE(24);
    const pcm = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
    return { file: file!, ms: Number(ms), bytes: wav.length, rate, pcm };
  });

  it("are a rattle and two landings for each material", () => {
    expect(clips.map((c) => c.file).sort()).toEqual(ALL.flatMap((t) => [`${t}-land1`, `${t}-land2`, `${t}-rattle`]).sort());
  });

  it("are as long as the player pool is told", () => {
    for (const c of clips) expect(Math.abs((c.pcm.length / c.rate) * 1000 - c.ms), c.file).toBeLessThan(2);
  });

  // The landing is timed to the hit, so silence in front of it is heard as lag.
  it("start on the hit", () => {
    for (const c of clips.filter((x) => x.file.includes("land"))) {
      const loud = (from: number, to: number) => Math.max(...c.pcm.slice((from * c.rate) / 1000, (to * c.rate) / 1000).map(Math.abs));
      expect(loud(0, 15), c.file).toBeGreaterThan(0.6 * loud(0, c.ms));
    }
  });

  it("stay small enough to send as an update", () => {
    expect(clips.reduce((n, c) => n + c.bytes, 0)).toBeLessThan(500_000);
  });
});
