import { describe, it, expect, vi } from "vitest";

// The catalog pulls sku helpers from the entitlements store, which imports the
// network layer; stub it so this stays a pure data test (no Supabase client).
vi.mock("../src/net/api", () => ({}));

import { cosmeticItems, itemStatus, ownedItems, quote, sellableItems, setOffer, wearable, type Catalog, type CosmeticCategory } from "../src/lib/cosmetics";
import { AVATAR_IDS } from "../src/render/avatars";
import { BOARD_THEMES } from "../src/render/boardThemes";
import { DICE_SKINS } from "../src/render/diceSkins";

describe("cosmeticItems", () => {
  it("lists every avatar with an avatar.* sku, in catalog order", () => {
    const items = cosmeticItems("avatar");
    expect(items).toHaveLength(AVATAR_IDS.length);
    expect(items.map((i) => i.id)).toEqual([...AVATAR_IDS]);
    expect(items.every((i) => i.sku === `avatar.${i.id}`)).toBe(true);
  });

  it("lists every board theme with a theme.* sku and its label", () => {
    const items = cosmeticItems("board");
    expect(items).toHaveLength(Object.keys(BOARD_THEMES).length);
    expect(items.every((i) => i.sku === `theme.${i.id}`)).toBe(true);
    expect(items.find((i) => i.id === "night")?.label).toBe(BOARD_THEMES.night.label);
  });

  it("lists every dice skin with a dice.* sku", () => {
    const items = cosmeticItems("dice");
    expect(items).toHaveLength(Object.keys(DICE_SKINS).length);
    expect(items.every((i) => i.sku === `dice.${i.id}`)).toBe(true);
  });
});

describe("sellableItems", () => {
  it("hides what the catalog cannot sell", () => {
    // The shop used to list the whole client registry. A skin whose catalog row
    // has not been seeded yet then rendered as a tile priced 0 — a Buy button
    // the server rejects. Nothing to sell means nothing to show.
    const prices = { "dice.classic": 0, "dice.cherry": 400 };
    const ids = sellableItems("dice", [], prices).map((i) => i.id);
    expect(ids).toContain("classic");
    expect(ids).toContain("cherry");
    expect(ids).not.toContain("sovereign");
  });

  it("keeps an owned item even after it leaves the catalog", () => {
    const ids = sellableItems("dice", ["dice.sovereign"], { "dice.classic": 0 }).map((i) => i.id);
    expect(ids).toContain("sovereign");
  });

  it("shows the whole tier once its rows are seeded", () => {
    const prices = Object.fromEntries(cosmeticItems("dice").map((i) => [i.sku, 500]));
    expect(sellableItems("dice", [], prices)).toHaveLength(cosmeticItems("dice").length);
  });
});

// 0105 took seven avatars off sale, Onyx II among them: the server stops listing them.
describe("an avatar taken off sale", () => {
  const prices = { "avatar.leo": 0, "avatar.ribbit": 0, "avatar.rex": 300 };

  it("is gone from the shop for anyone who does not own it", () => {
    expect(sellableItems("avatar", [], prices).map((i) => i.id)).toEqual(["leo", "ribbit", "rex"]);
    expect(ownedItems("avatar", [], prices).map((i) => i.id)).toEqual(["leo", "ribbit"]);
  });

  it("stays in both places for its owner", () => {
    expect(sellableItems("avatar", ["avatar.onyx-ii"], prices).map((i) => i.id)).toContain("onyx-ii");
    expect(ownedItems("avatar", ["avatar.onyx-ii"], prices).map((i) => i.id)).toContain("onyx-ii");
  });
});

describe("ownedItems", () => {
  it("keeps free and owned items, drops priced-unowned ones", () => {
    // classic carries a real price-0 row (0014_dice_skins.sql seeds it); this
    // fixture used to omit it and lean on "absent means free", which is exactly
    // the fail-open that gave away the unseeded gem tier. Free now has to be
    // stated, the way the server states it.
    const prices = { "dice.classic": 0, "dice.gold": 8000, "dice.cherry": 400 };
    const owned = ["dice.cherry"];
    const ids = ownedItems("dice", owned, prices).map((i) => i.id);
    expect(ids).toContain("classic"); // free (price 0 in the catalog)
    expect(ids).toContain("cherry"); // owned
    expect(ids).not.toContain("gold"); // priced, not owned
  });

  it("returns only free items when nothing is owned", () => {
    const prices = Object.fromEntries(
      cosmeticItems("dice").map((i) => [i.sku, i.id === "classic" ? 0 : 500]),
    );
    const ids = ownedItems("dice", [], prices).map((i) => i.id);
    expect(ids).toEqual(["classic"]);
  });
});

const item = (category: CosmeticCategory, id: string) => cosmeticItems(category).find((i) => i.id === id)!;
const catalog = (over: Partial<Catalog> = {}): Catalog => ({
  owned: [],
  prices: { "theme.amber": 500, "dice.amber": 440, "set.amber": 760, "theme.night": 600, "dice.classic": 0, "avatar.nova": 100 },
  currencies: { "theme.amber": "gems", "dice.amber": "gems", "set.amber": "gems", "avatar.nova": "gems" },
  ...over,
});

describe("setOffer", () => {
  it("offers the other half and says what the set saves", () => {
    expect(setOffer("board", item("board", "amber"), catalog())).toEqual({ other: "dice", item: item("dice", "amber"), price: 760, saving: 180 });
    expect(setOffer("dice", item("dice", "amber"), catalog())).toMatchObject({ other: "board", item: { sku: "theme.amber" }, price: 760, saving: 180 });
  });

  it("offers nothing when either half is already theirs", () => {
    expect(setOffer("board", item("board", "amber"), catalog({ owned: ["dice.amber"] }))).toBeNull();
    expect(setOffer("board", item("board", "amber"), catalog({ owned: ["theme.amber"] }))).toBeNull();
  });

  it("offers nothing when there is no set, or its other half is not for sale", () => {
    expect(setOffer("board", item("board", "night"), catalog())).toBeNull();
    expect(setOffer("avatar", item("avatar", "nova"), catalog())).toBeNull();
    const { "dice.amber": _gone, ...prices } = catalog().prices;
    expect(setOffer("board", item("board", "amber"), catalog({ prices }))).toBeNull();
  });

  it("offers nothing when the set and its parts are not paid in the same money", () => {
    expect(setOffer("board", item("board", "amber"), catalog({ currencies: { "theme.amber": "gems", "dice.amber": "gems" } }))).toBeNull();
  });

  it("offers nothing before the prices are known", () => {
    expect(setOffer("board", item("board", "amber"), catalog({ prices: {} }))).toBeNull();
  });
});

describe("itemStatus", () => {
  it("tells what is in use from what is only owned", () => {
    const c = catalog({ owned: ["theme.night"] });
    expect(itemStatus(item("board", "night"), "night", c)).toBe("inUse");
    expect(itemStatus(item("board", "night"), "classic", c)).toBe("yours");
    expect(itemStatus(item("dice", "classic"), "amber", c)).toBe("yours");
  });

  it("gives the price of anything else, in its own money", () => {
    expect(itemStatus(item("board", "amber"), "night", catalog())).toEqual({ price: 500, currency: "gems" });
    expect(itemStatus(item("board", "night"), "classic", catalog())).toEqual({ price: 600, currency: "coins" });
  });

  it("has nothing to say about what the shop does not list", () => {
    expect(itemStatus(item("dice", "sovereign"), "classic", catalog())).toBeNull();
  });
});

describe("quote", () => {
  const amber = item("board", "amber");

  it("says what a purchase takes and leaves, from the right wallet", () => {
    expect(quote("board", amber, false, catalog(), { coins: 9, gems: 1000 })).toMatchObject({ both: false, price: 500, currency: "gems", have: 1000, left: 500 });
    expect(quote("board", item("board", "night"), false, catalog(), { coins: 600, gems: 0 })).toMatchObject({ price: 600, currency: "coins", have: 600, left: 0 });
  });

  it("prices the set when the other half comes along", () => {
    expect(quote("board", amber, true, catalog(), { coins: 0, gems: 1000 })).toMatchObject({ both: true, price: 760, left: 240 });
  });

  it("counts what is missing as less than nothing", () => {
    expect(quote("board", amber, true, catalog(), { coins: 0, gems: 700 }).left).toBe(-60);
    expect(quote("board", amber, false, catalog(), { coins: 0, gems: null }).left).toBe(-500);
  });

  it("forgets the other half once there is no set to buy", () => {
    // Its die was bought on another phone while the window was open.
    expect(quote("board", amber, true, catalog({ owned: ["dice.amber"] }), { coins: 0, gems: 1000 })).toMatchObject({ set: null, both: false, price: 500 });
  });
});

describe("wearable", () => {
  it("knows avatars and dice, and nothing this build cannot draw", () => {
    expect(wearable("avatar.ribbit")).toMatchObject({ category: "avatar", item: { id: "ribbit" } });
    expect(wearable("dice.classic")).toMatchObject({ category: "dice", item: { id: "classic" } });
    expect(wearable("theme.classic")).toBeNull();
    expect(wearable("avatar.from-next-year")).toBeNull();
  });
});
