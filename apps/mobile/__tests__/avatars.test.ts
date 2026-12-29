/**
 * The avatars are drawn by scripts/gen-avatars.mjs and shipped as pictures, so
 * these guard the catalog rather than the drawing: the app's id list and the
 * generator's must agree, every id must have its picture on disk and its price
 * in the database, and the chips must stay distinct from the seat colors.
 */

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { AVATARS, CHIP_TONES, OUT_DIR, OUT_SIZE, modelName, shaderSource } from "../scripts/gen-avatars.mjs";
import { AVATAR_IDS, AVATAR_NAMES, DEFAULT_AVATAR_ID, FREE_AVATARS, avatarName, resolveAvatarId } from "../src/render/avatars";
import { teamColor } from "../src/theme";

const MIGRATIONS = join(__dirname, "..", "..", "..", "supabase", "migrations");

/** Every `avatar.<id>` SKU seeded anywhere in the migrations. */
function seededAvatarSkus(): Set<string> {
  const sql = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(MIGRATIONS, f), "utf8"))
    .join("\n");
  return new Set([...sql.matchAll(/'avatar\.([a-z0-9-]+)'/g)].map((m) => m[1]!));
}

/** What each avatar costs, from the migrations' catalog rows. */
function avatarPrices(): Map<string, { price: number; currency: string }> {
  const sql = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(MIGRATIONS, f), "utf8"))
    .join("\n");
  // The currency column came with the gems (0018); a row without one is coins.
  const row = /'avatar\.([a-z0-9-]+)'\s*,\s*'avatar'\s*,\s*(\d+)\s*(?:,\s*'(coins|gems)')?/g;
  return new Map([...sql.matchAll(row)].map((m) => [m[1]!, { price: Number(m[2]), currency: m[3] ?? "coins" }]));
}

/** Hue (deg), saturation and lightness (0-1) of a #rrggbb color. */
function hslOf(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l };
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / (l > 0.5 ? 2 - max - min : max + min), l };
}

describe("avatar catalog", () => {
  it("ships a picture for every id the app knows, and no strays", () => {
    // A leftover file is downloaded by nobody and reviewed by nobody; a missing
    // one breaks the bundle.
    expect(readdirSync(OUT_DIR).sort()).toEqual(AVATAR_IDS.map((id) => `${id}.webp`).sort());
  });

  // Every avatar in the shop is decoded at once, on the cheapest phones too, and
  // every one of them is in the update players download.
  it("keeps each picture the right size and light", () => {
    for (const id of AVATAR_IDS) {
      const file = readFileSync(join(OUT_DIR, `${id}.webp`));
      expect(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 12), `${id} is not a WebP`).toBe("RIFFWEBP");
      // The extended header, which a picture with see-through corners always has.
      expect(file.toString("latin1", 12, 16), `${id} has no see-through corners`).toBe("VP8X");
      expect([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1], `${id} is the wrong size`).toEqual([OUT_SIZE, OUT_SIZE]);
      expect(file.length, `${id} is too heavy`).toBeLessThan(40_000);
    }
  });

  it("loads each id's own picture", () => {
    const map = readFileSync(join(__dirname, "..", "src", "render", "avatarImages.ts"), "utf8");
    const pairs = [...map.matchAll(/^\s+"?([a-z-]+)"?: require\("\.\.\/\.\.\/assets\/images\/avatars\/([a-z-]+)\.webp"\)/gm)];
    expect(pairs.map((m) => m[1]).sort()).toEqual([...AVATAR_IDS].sort());
    for (const [, id, file] of pairs) expect(file).toBe(id);
  });

  it("keeps the app's id list in step with the generator's", () => {
    // Drift would ship an avatar nobody can select, or a tile pointing at a
    // picture that was never drawn.
    expect([...AVATAR_IDS].sort()).toEqual(AVATARS.map((a) => a.id).sort());
  });

  // The shader picks a character by name. One it does not know falls through to
  // the shared head with no face settings, which does not compile, but only when
  // somebody next runs the generator.
  it("has a model for every character", () => {
    const models = shaderSource().replace(/^#define .*$/gm, "");
    for (const { id } of AVATARS) {
      expect(models, `the shader never mentions ${modelName(id)}`).toMatch(new RegExp(`ID==${modelName(id)}\\b`));
    }
  });

  // An avatar with no catalog row is a tile the shop can never sell, and a
  // catalog row with no avatar is a purchase that resolves to no face. Dice
  // have been guarded both ways since 0014; faces were not, which is how the
  // coin tier could have shipped priced client-side and unsellable server-side.
  it("has a catalog row for every avatar, and an avatar for every row", () => {
    const seeded = seededAvatarSkus();
    for (const id of AVATAR_IDS) {
      expect(seeded.has(id), `${id} has no catalog row — it can never be sold`).toBe(true);
    }
    for (const sku of seeded) {
      expect(AVATAR_IDS, `avatar.${sku} is seeded but no such avatar exists`).toContain(sku);
    }
  });

  // The grid shows this list as it stands, so an id appended at the end puts a
  // free face after the dearest one.
  it("lists them cheapest first, coins before gems", () => {
    const prices = avatarPrices();
    const rank = (id: string) => {
      const { price, currency } = prices.get(id)!;
      return price + (currency === "gems" ? 1e9 : 0);
    };
    const ranks = AVATAR_IDS.map(rank);
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
  });

  // New players start with one of these. A priced one in the list would be sent
  // back by the server, and a free one left out would never be handed out.
  it("knows which ones are free", () => {
    const prices = avatarPrices();
    expect([...FREE_AVATARS]).toEqual(AVATAR_IDS.filter((id) => prices.get(id)!.price === 0));
  });

  // The shop used to label an avatar with its raw id. That is fine while every
  // id is a word ("leo") and wrong the moment one is not: "onyx-ii" title-cases
  // to "Onyx-Ii". Names live in the client registry, and must say exactly what
  // the art catalog says the character is called.
  it("gives every avatar the name its art catalog declares", () => {
    for (const spec of AVATARS) {
      expect(AVATAR_NAMES[spec.id as keyof typeof AVATAR_NAMES], `${spec.id} has no display name`).toBe(spec.name);
    }
    expect(Object.keys(AVATAR_NAMES).sort()).toEqual([...AVATAR_IDS].sort());
  });

  it("names any stored id, legacy slugs and unknowns included", () => {
    expect(avatarName("onyx-ii")).toBe("Onyx II");
    expect(avatarName("orbit-moss")).toBe("Leo");
    expect(avatarName(null)).toBe(AVATAR_NAMES[DEFAULT_AVATAR_ID]);
  });

  it("resolves legacy and unknown ids to a real avatar", () => {
    expect(AVATAR_IDS).toContain(DEFAULT_AVATAR_ID);
    expect(resolveAvatarId("orbit-moss")).toBe("leo");
    expect(resolveAvatarId("who-is-this")).toBe(DEFAULT_AVATAR_ID);
    expect(resolveAvatarId(null)).toBe(DEFAULT_AVATAR_ID);
  });
});

describe("avatar chip background", () => {
  const tones = () => Object.entries(CHIP_TONES) as [string, string][];

  // The chip is a flat fill and nothing else — no gradient, no motif behind the
  // character. A patterned chip reads as texture at 48pt on a player card and
  // competes with the board mid-turn, which is what got the patterns removed.
  it("is one plain color per tone, and every character has one", () => {
    for (const [name, tone] of tones()) {
      expect(tone, `chip ${name} is not a plain hex fill`).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    for (const spec of AVATARS) {
      expect(Object.keys(CHIP_TONES), `${spec.id} has an unknown tone`).toContain(spec.tone);
    }
  });

  // The load-bearing rule. Hue distance alone is not enough: it collapses under
  // colorblindness (deuteranopia merges red and green; violet drifts toward
  // blue). A chip that is always paler and flatter than any seat reads as
  // tinted paper next to the frame's vivid ring, whatever your color vision.
  it("stays paler and flatter than every seat color", () => {
    const seats = Object.entries(teamColor).map(([n, hex]) => [n, hslOf(hex)] as const);
    for (const [name, tone] of tones()) {
      const c = hslOf(tone);
      expect(c.s, `chip ${name} (${tone}) is too saturated`).toBeLessThanOrEqual(0.35);
      for (const [seat, sc] of seats) {
        expect(c.s, `chip ${name} is as saturated as the ${seat} seat`).toBeLessThan(sc.s);
        expect(c.l - sc.l, `chip ${name} is not clearly lighter than the ${seat} seat`).toBeGreaterThan(0.1);
      }
    }
  });

  // The seats own red, green, yellow and blue, so the chips use none of those
  // families at all: a tone is either a true grey or sits in the violet/magenta
  // band, which is the widest gap the seat hues leave (blue->red, 132deg).
  it("uses no seat colour family — only true greys and violets", () => {
    const VIOLET_BAND = [270, 330] as const;
    for (const [name, tone] of tones()) {
      const c = hslOf(tone);
      if (c.s < 0.06) {
        expect(c.s, `chip ${name} (${tone}) is nearly grey but not exactly`).toBe(0);
        continue;
      }
      expect(c.h, `chip ${name} (${tone}) is outside the violet band`).toBeGreaterThanOrEqual(VIOLET_BAND[0]);
      expect(c.h, `chip ${name} (${tone}) is outside the violet band`).toBeLessThanOrEqual(VIOLET_BAND[1]);
    }
  });

  it("keeps every tone well clear of each seat hue", () => {
    const seatHues = Object.entries(teamColor).map(([n, hex]) => [n, hslOf(hex).h] as const);
    const apart = (a: number, b: number) => {
      const d = Math.abs(a - b) % 360;
      return d > 180 ? 360 - d : d;
    };
    for (const [name, tone] of tones()) {
      const c = hslOf(tone);
      if (c.s < 0.06) continue; // a true grey has no hue to compare
      for (const [seat, h] of seatHues) {
        expect(apart(c.h, h), `chip ${name} (${tone}) sits too near the ${seat} seat hue`).toBeGreaterThanOrEqual(40);
      }
    }
  });
});
