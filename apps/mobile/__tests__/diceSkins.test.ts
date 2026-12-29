/**
 * The dice-skin catalog. Guards three things: the shop only ever shows skins
 * the server actually sells (seed parity with 0014_dice_skins.sql), unknown
 * or missing skins always fall back to "classic" instead of crashing a
 * render, and every skin sticks to purely cosmetic fields (a stray gameplay
 * property here would be a design smell, not a schema change — see the
 * catalog migration's own comment to that effect).
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BOARD_THEMES } from "../src/render/boardThemes";
import { DEFAULT_DICE_SKIN, DEFAULT_DIE, DICE_SKINS, diceRenderParams, resolveDiceSkin } from "../src/render/diceSkins";

const HEX = /^#[0-9A-Fa-f]{6}$/;
const ALLOWED_KEYS = ["id", "label", "price", "currency", "face",
  "faceTop", "pip", "edge", "frame", "overlay", "sheen", "motif", "clarity", "metal"];

/** Independent of the implementation's own hexRGB — just parses a literal. */
function rgbOf(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

describe("dice skin registry", () => {
  it("has 30 unique ids matching the sku id format", () => {
    const ids = Object.values(DICE_SKINS).map((s) => s.id);
    expect(ids.length).toBe(30);
    expect(new Set(ids).size).toBe(30);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,24}$/);
  });

  it("keys every entry under its own id", () => {
    for (const [key, skin] of Object.entries(DICE_SKINS)) expect(skin.id).toBe(key);
  });

  it("declares coin skins in ascending price order (cheap to prestige)", () => {
    // Gem-tier skins sit after the coin ladder on their own price scale.
    const prices = Object.values(DICE_SKINS)
      .filter((s) => s.currency !== "gems")
      .map((s) => s.price);
    const sorted = [...prices].sort((a, b) => a - b);
    expect(prices).toEqual(sorted);
  });

  it("makes classic free and the default, with no face/pip of its own", () => {
    const c = DICE_SKINS.classic;
    expect(c.price).toBe(0);
    expect(c.face).toBeNull();
    expect(c.pip).toBeNull();
    expect(DEFAULT_DICE_SKIN).toBe(c);
  });

  it("sticks to cosmetic-only fields (no gameplay-shaped property could hide here)", () => {
    for (const skin of Object.values(DICE_SKINS)) {
      for (const key of Object.keys(skin)) expect(ALLOWED_KEYS).toContain(key);
    }
  });

  it("uses valid, legible colors everywhere a skin defines its own", () => {
    for (const skin of Object.values(DICE_SKINS)) {
      if (skin.face?.type === "solid") expect(skin.face.color).toMatch(HEX);
      if (skin.face?.type === "linear") {
        expect(skin.face.colors.length).toBeGreaterThanOrEqual(2);
        for (const c of skin.face.colors) expect(c).toMatch(HEX);
        if (skin.face.stops) {
          expect(skin.face.stops.length).toBe(skin.face.colors.length);
          for (let i = 1; i < skin.face.stops.length; i++) {
            expect(skin.face.stops[i]!).toBeGreaterThan(skin.face.stops[i - 1]!);
          }
          expect(skin.face.stops[0]!).toBeGreaterThanOrEqual(0);
          expect(skin.face.stops[skin.face.stops.length - 1]!).toBeLessThanOrEqual(1);
        }
      }
      if (skin.pip) {
        expect(skin.pip.color).toMatch(HEX);
        if (skin.pip.glow) expect(skin.pip.glow).toMatch(HEX);
      }
      if (skin.edge) expect(skin.edge).toMatch(HEX);
      if (skin.frame) expect(skin.frame).toMatch(HEX);
      expect(skin.label.length).toBeGreaterThan(0);
    }
  });

  it("sells every numeral skin for gems, in ascending price order", () => {
    // The Numerals line is a gem tier by construction: a numeral face is the
    // marking that identifies the tier from across the board, so one turning
    // up on the coin ladder would be the tier leaking into the free economy.
    const numerals = Object.values(DICE_SKINS).filter((s) => s.pip?.shape === "numeral");
    expect(numerals.length).toBeGreaterThan(0);
    for (const skin of numerals) expect(skin.currency, skin.id).toBe("gems");
    const prices = numerals.map((s) => s.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("polishes gem skins and only gem skins", () => {
    // The rule the `sheen` field exists to encode: a die you bought with money
    // looks like a die you bought with money. Coin skins are earned, so they
    // stay matte however expensive they are — a sheen on the coin ladder would
    // spend the tier's only visual tell on something a player can grind for.
    for (const skin of Object.values(DICE_SKINS)) {
      if (skin.sheen === undefined) continue;
      expect(skin.currency, skin.id).toBe("gems");
      expect(skin.sheen, skin.id).toBeGreaterThan(0);
      expect(skin.sheen, skin.id).toBeLessThanOrEqual(1);
    }
    for (const skin of Object.values(DICE_SKINS)) {
      if (skin.currency === "gems") expect(skin.sheen, skin.id).toBeGreaterThan(0);
    }
  });

  it("keeps every face motif inside the face, in a usable color", () => {
    for (const skin of Object.values(DICE_SKINS)) {
      if (!skin.motif) continue;
      expect(skin.motif.color, skin.id).toMatch(HEX);
      expect(skin.motif.alpha, skin.id).toBeGreaterThan(0);
      expect(skin.motif.alpha, skin.id).toBeLessThanOrEqual(1);
      // appendMotif reaches 1.0 of the radius it is given, and the radius is a
      // fraction of the die's WIDTH — so anything past 0.5 would be drawing
      // outside the face and relying on the clip to hide it.
      expect(skin.motif.scale, skin.id).toBeGreaterThan(0);
      expect(skin.motif.scale, skin.id).toBeLessThanOrEqual(0.5);
      // Ornament is the top of the tier, never a coin skin.
      expect(skin.currency, skin.id).toBe("gems");
    }
  });

  it("keeps a clear body clear but never invisible, and only on the gem tier", () => {
    for (const skin of Object.values(DICE_SKINS)) {
      if (skin.clarity === undefined) continue;
      // 1 would be no die at all; the body is still what says "glass".
      expect(skin.clarity, skin.id).toBeGreaterThan(0);
      expect(skin.clarity, skin.id).toBeLessThan(0.9);
      expect(skin.currency, skin.id).toBe("gems");
      // Whatever shows through the body, the number has to sit on top of it.
      expect(skin.pip?.shape, skin.id).toBe("numeral");
    }
  });

  it("cuts Glacier Optic as near-clear glass that wears numerals", () => {
    // Asked for 2026-10-09: "numbers instead of dots... almost clear glass,
    // like the liquid glass design". Its diamonds read as dots at die size.
    const g = DICE_SKINS.glacier;
    expect(g.pip?.shape).toBe("numeral");
    expect(g.clarity).toBeGreaterThanOrEqual(0.6);
    // Liquid glass is a clean body with lit edges: no fracture texture over it.
    expect(g.overlay).toBeUndefined();
    expect(g.frame).toBeDefined();
  });

  it("sells Pure Gold: yellow, polished, and still the die its owners bought", () => {
    // Asked for 2026-12-29: "more yellow (goldish) and shineier", "rename it to
    // pure gold". The id stays, or everyone who owns it would lose it.
    const g = DICE_SKINS.sovereign;
    expect(g.id).toBe("sovereign");
    expect(g.label).toBe("Pure Gold");
    expect(g.metal).toBe(true);
    const [r, y, b] = rgbOf(g.face!.type === "linear" ? g.face!.colors[1]! : g.face!.color);
    expect(r).toBeGreaterThan(240);
    expect(y / r).toBeGreaterThan(0.72); // under this it is orange
    expect(b / r).toBeLessThan(0.25); // over this it is beige
  });

  it("gives every non-classic skin its own face/pip treatment (no accidental duplicates)", () => {
    const nonClassic = Object.values(DICE_SKINS).filter((s) => s.id !== "classic");
    const signatures = new Set(nonClassic.map((s) => JSON.stringify([s.face, s.pip])));
    expect(signatures.size).toBe(nonClassic.length);
  });
});

describe("resolveDiceSkin", () => {
  it("falls back to classic for null, undefined, or an unknown id", () => {
    expect(resolveDiceSkin(null)).toBe(DEFAULT_DICE_SKIN);
    expect(resolveDiceSkin(undefined)).toBe(DEFAULT_DICE_SKIN);
    expect(resolveDiceSkin("hax-9000")).toBe(DEFAULT_DICE_SKIN);
    // A bracket-indexed lookup table would resolve this to Object.prototype;
    // resolveDiceSkin must never do a raw `DICE_SKINS[id]` lookup.
    expect(resolveDiceSkin("__proto__")).toBe(DEFAULT_DICE_SKIN);
    expect(resolveDiceSkin("constructor")).toBe(DEFAULT_DICE_SKIN);
  });

  it("resolves a known id to its exact spec", () => {
    expect(resolveDiceSkin("gold")).toBe(DICE_SKINS.gold);
  });
});

describe("diceRenderParams", () => {
  it("gives classic the default die REGARDLESS of the viewer's board theme", () => {
    // The rule this pins: a die looks like its owner's skin, never like the
    // table it lands on. Previously classic resolved from the viewer's theme,
    // so on a Walnut board every opponent without a skin appeared to roll a
    // Walnut die — the default was the one "skin" that changed per viewer.
    const onNight = diceRenderParams(DICE_SKINS.classic, BOARD_THEMES.night);
    const onWalnut = diceRenderParams(DICE_SKINS.classic, BOARD_THEMES.walnut);

    expect(onNight.faceRGB).toEqual(rgbOf(DEFAULT_DIE.face));
    expect(onNight.pipRGB).toEqual(rgbOf(DEFAULT_DIE.pip));
    expect(onWalnut.faceRGB).toEqual(onNight.faceRGB);
    expect(onWalnut.pipRGB).toEqual(onNight.pipRGB);
    expect(onNight.gradient).toBeNull();
    expect(onNight.pipShape).toBe("dot");
  });

  it("keeps the default die identical to the pre-themes literals", () => {
    // BOARD_THEMES.classic.dice is what the die looked like before themes
    // existed; DEFAULT_DIE must not drift from it.
    expect(DEFAULT_DIE.face).toBe(BOARD_THEMES.classic.dice.face);
    expect(DEFAULT_DIE.pip).toBe(BOARD_THEMES.classic.dice.pip);
  });

  it("falls back to the original white/ink literals with no skin and no theme", () => {
    const p = diceRenderParams(undefined, undefined);
    expect(p.faceRGB).toEqual([255, 255, 255]);
    expect(p.pipRGB).toEqual(rgbOf("#17181C"));
    expect(p.gradient).toBeNull();
    expect(p.pipShape).toBe("dot");
    expect(p.glow).toBeNull();
    expect(p.overlay).toBeNull();
    expect(p.motif).toBeNull();
    expect(p.frame).toBeNull();
    expect(p.edgeRGB).toBeNull();
    expect(p.sheen).toBe(0); // the free die is matte, and stays matte
  });

  it("takes its primary color from the first gradient stop", () => {
    const goldFace = DICE_SKINS.gold.face;
    if (goldFace?.type !== "linear") throw new Error("expected gold to be a gradient skin");
    const p = diceRenderParams(DICE_SKINS.gold, BOARD_THEMES.classic);
    expect(p.faceRGB).toEqual(rgbOf(goldFace.colors[0]!));
    expect(p.gradient?.colors).toEqual(goldFace.colors);
  });

  it("carries a skin's shaped pip, glow, overlay and frame through untouched", () => {
    const king = DICE_SKINS["obsidian-king"];
    const p = diceRenderParams(king, BOARD_THEMES.classic);
    expect(p.pipShape).toBe("crown");
    expect(p.glow).toBe(king.pip!.glow);
    expect(p.frame).toBe(king.frame);
    expect(p.overlay).toBe(king.overlay);
    expect(p.edgeRGB).toEqual(rgbOf(king.edge!));
  });

  it("says what the 3D die is made of", () => {
    expect(diceRenderParams(DICE_SKINS.glacier).material).toBe("glass");
    expect(diceRenderParams(DICE_SKINS.sovereign).material).toBe("metal");
    expect(diceRenderParams(DICE_SKINS.bullion).material).toBe("solid");
    expect(diceRenderParams(undefined).material).toBe("solid");
  });

  it("carries clarity through, and leaves every other skin opaque", () => {
    expect(diceRenderParams(DICE_SKINS.glacier).clarity).toBe(DICE_SKINS.glacier.clarity);
    expect(diceRenderParams(DICE_SKINS.prism).clarity).toBe(0);
    expect(diceRenderParams(undefined).clarity).toBe(0);
  });

  it("gives every skin a stable overlay seed, independent of the viewer's board theme", () => {
    const a = diceRenderParams(DICE_SKINS.galaxy, BOARD_THEMES.classic);
    const b = diceRenderParams(DICE_SKINS.galaxy, BOARD_THEMES.night);
    expect(a.overlaySeed).toBe(b.overlaySeed);
    expect(Number.isFinite(a.overlaySeed)).toBe(true);
    const c = diceRenderParams(DICE_SKINS.diamond, BOARD_THEMES.classic);
    expect(c.overlaySeed).not.toBe(a.overlaySeed);
  });
});

describe("seed parity with the server catalog", () => {
  it("matches the migration seeds exactly (same ids, same prices)", () => {
    // Every migration is scanned, not a hard-coded list of two or three: the
    // point of this test is that a skin cannot ship without a catalog row (an
    // unbuyable shop tile) or a row without a skin (an unpurchasable phantom),
    // and pinning filenames here would mean the NEXT tier's migration silently
    // opts itself out of the check.
    const dir = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
    const seeded = new Map<string, number>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = readFileSync(dir + file, "utf8");
      // Coin rows: (sku, 'dice', price, true). Gem rows: (sku, 'dice', price, 'gems', true).
      const re = /\(\s*'dice\.([a-z0-9-]+)'\s*,\s*'dice'\s*,\s*(\d+)\s*,\s*(?:'(?:coins|gems)'\s*,\s*)?true\s*\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sql))) seeded.set(m[1]!, Number(m[2]));
    }

    const registryIds = new Set(Object.values(DICE_SKINS).map((s) => s.id));
    expect(seeded.size).toBeGreaterThan(0);
    expect(new Set(seeded.keys())).toEqual(registryIds);
    for (const skin of Object.values(DICE_SKINS)) {
      expect(seeded.get(skin.id), skin.id).toBe(skin.price);
    }
  });
});
