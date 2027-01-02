/**
 * The cosmetics catalog, unified across the three purchasable kinds (avatars,
 * board themes, dice skins) so the Shop (buy) and the window that changes the look
 * (equip owned) go by one list. Pure data — the equip setters and the Skia
 * previews live in the components; this only says WHAT exists and WHICH sku
 * backs each item, so it stays testable in Node (no Skia imports).
 */

import { AVATAR_IDS, AVATAR_NAMES } from "../render/avatars";
import { BOARD_THEMES } from "../render/boardThemes";
import { DICE_SKINS } from "../render/diceSkins";
import { avatarSku, currencyOf, diceSku, inCatalog, isUnlocked, priceOf, themeSku } from "../store/entitlementsStore";

export type CosmeticCategory = "avatar" | "board" | "dice";
export type PriceCurrency = "coins" | "gems";

export interface CosmeticItem {
  id: string;
  /** Entitlement sku (`avatar.leo` / `theme.night` / `dice.gold`). */
  sku: string;
  label: string;
}

/** Every item in a category, in the catalog's own (cheap→prestige) order. */
export function cosmeticItems(category: CosmeticCategory): CosmeticItem[] {
  switch (category) {
    case "avatar":
      return AVATAR_IDS.map((id) => ({ id, sku: avatarSku(id), label: AVATAR_NAMES[id] }));
    case "board":
      return Object.values(BOARD_THEMES).map((t) => ({ id: t.id, sku: themeSku(t.id), label: t.label }));
    case "dice":
      return Object.values(DICE_SKINS).map((s) => ({ id: s.id, sku: diceSku(s.id), label: s.label }));
  }
}

/** The avatar or dice design a sku names. Null for one this build cannot draw:
 *  the server's catalog can be ahead of an app that has not updated. */
export function wearable(sku: string): { category: "avatar" | "dice"; item: CosmeticItem } | null {
  for (const category of ["avatar", "dice"] as const) {
    const item = cosmeticItems(category).find((it) => it.sku === sku);
    if (item) return { category, item };
  }
  return null;
}

/**
 * The subset the shop may actually offer: everything the server's catalog
 * lists, plus anything already owned.
 *
 * Without this the shop grid renders the whole CLIENT registry, and a skin the
 * catalog has never heard of comes out as a tile priced 0 in coins — a Buy
 * button the server refuses. That is the visible half of the same fail-open
 * that used to mark those skins Owned outright (see isUnlocked): a cosmetic
 * ships in an app build, its catalog row ships in a migration, and between the
 * two there is a window where the client knows about something unsellable.
 * Nothing to sell means nothing to show.
 *
 * Owned items stay regardless, so a skin that is later delisted does not
 * vanish from under the player who bought it.
 */
export function sellableItems(
  category: CosmeticCategory,
  owned: string[],
  prices: Record<string, number>,
): CosmeticItem[] {
  return cosmeticItems(category).filter((it) => inCatalog(prices, it.sku) || owned.includes(it.sku));
}

/** The owned subset — free items count as owned. What the window that changes the look shows. */
export function ownedItems(
  category: CosmeticCategory,
  owned: string[],
  prices: Record<string, number>,
): CosmeticItem[] {
  return cosmeticItems(category).filter((it) => isUnlocked(owned, prices, it.sku));
}

/** What the player owns and what the server sells, as useEntitlements holds them. */
export interface Catalog {
  owned: string[];
  prices: Record<string, number>;
  currencies: Record<string, PriceCurrency>;
}

/** The board and die of one name, for less than the two apart. */
export interface SetOffer {
  other: "board" | "dice";
  /** The piece that comes along. */
  item: CosmeticItem;
  /** For both, in the money the item itself costs. */
  price: number;
  saving: number;
}

/**
 * The set that `item` can be bought in, or null. Only when neither piece is owned:
 * there is nothing to bundle with something the player has, and the server would
 * charge them for it all the same.
 */
export function setOffer(category: CosmeticCategory, item: CosmeticItem, { owned, prices, currencies }: Catalog): SetOffer | null {
  if (category === "avatar") return null;
  const other = category === "board" ? "dice" : "board";
  const match = cosmeticItems(other).find((it) => it.id === item.id);
  const set = `set.${item.id}`;
  if (!match) return null;
  const parts = [item.sku, match.sku];
  if (![set, ...parts].every((sku) => inCatalog(prices, sku))) return null;
  if (parts.some((sku) => isUnlocked(owned, prices, sku) || currencyOf(currencies, sku) !== currencyOf(currencies, set))) return null;
  const price = priceOf(prices, set);
  return { other, item: match, price, saving: priceOf(prices, item.sku) + priceOf(prices, match.sku) - price };
}

export type ItemStatus = "inUse" | "yours" | { price: number; currency: PriceCurrency };

/** What the shop writes under an item; null for one it can neither sell nor give. */
export function itemStatus(item: CosmeticItem, equipped: string, { owned, prices, currencies }: Catalog): ItemStatus | null {
  if (item.id === equipped) return "inUse";
  if (isUnlocked(owned, prices, item.sku)) return "yours";
  if (!inCatalog(prices, item.sku)) return null;
  return { price: priceOf(prices, item.sku), currency: currencyOf(currencies, item.sku) };
}

/** A purchase before it is made. */
export interface Quote {
  /** The set the item can be bought in, if there is one, and whether it is being bought. */
  set: SetOffer | null;
  both: boolean;
  price: number;
  currency: PriceCurrency;
  have: number;
  /** After paying. Below zero is how much is missing. */
  left: number;
}

export function quote(
  category: CosmeticCategory,
  item: CosmeticItem,
  withSet: boolean,
  catalog: Catalog,
  funds: Record<PriceCurrency, number | null>,
): Quote {
  const set = setOffer(category, item, catalog);
  const both = withSet && set !== null;
  const currency = currencyOf(catalog.currencies, item.sku);
  const price = both ? set.price : priceOf(catalog.prices, item.sku);
  const have = funds[currency] ?? 0;
  return { set, both, price, currency, have, left: have - price };
}
