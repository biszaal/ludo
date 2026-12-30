/**
 * What the player owns, wears and can buy: the rules that the Shop, its Preview and the
 * Customize locker share. Each of them draws itself.
 *
 * Ownership is server-held. This only reflects it, and asks for a fresh copy when one
 * of the three opens.
 */

import { useCallback, useEffect, useMemo } from "react";
import { setOffer, type Catalog, type CosmeticCategory, type CosmeticItem } from "./cosmetics";
import { useLoadPhase } from "./useLoadPhase";
import { resolveAvatarId } from "../render/avatars";
import type { BoardThemeId } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { catalogKnown, useEntitlements } from "../store/entitlementsStore";
import { useProfile } from "../store/profileStore";
import { useSettings } from "../store/settingsStore";
import { useWallet } from "../store/walletStore";

export type Equipped = Record<CosmeticCategory, string>;

export function useCosmetics() {
  const owned = useEntitlements((s) => s.owned);
  const prices = useEntitlements((s) => s.prices);
  const currencies = useEntitlements((s) => s.currencies);
  const buying = useEntitlements((s) => s.buying);
  const failed = useEntitlements((s) => s.failed);
  const refresh = useEntitlements((s) => s.refresh);
  const pay = useEntitlements((s) => s.buy);
  const coins = useWallet((s) => s.balance);
  const gems = useWallet((s) => s.gems);
  const avatarId = useProfile((s) => s.avatarId);
  const diceSkinId = useProfile((s) => s.diceSkinId);
  const boardThemeId = useSettings((s) => s.boardThemeId);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const catalog = useMemo<Catalog>(() => ({ owned, prices, currencies }), [owned, prices, currencies]);
  // Past legacy ids, so what is worn lines up with the catalog's items.
  const equipped = useMemo<Equipped>(
    () => ({ avatar: resolveAvatarId(avatarId), board: boardThemeId, dice: resolveDiceSkin(diceSkinId).id }),
    [avatarId, boardThemeId, diceSkinId],
  );
  // The catalog is what every one of them waits on: the shop filters its items through
  // it, and "is this owned" can't be answered without it (isUnlocked fails closed).
  const view = useLoadPhase(catalogKnown(prices), failed);

  /**
   * Buy `item`, or the set it belongs to, and put what was bought in use. Resolves to
   * a message for the player, or null when it worked.
   */
  const buy = useCallback(
    async (category: CosmeticCategory, item: CosmeticItem, withSet = false): Promise<string | null> => {
      const set = withSet ? setOffer(category, item, catalog) : null;
      const problem = await pay(set ? `set.${item.id}` : item.sku);
      if (problem) return problem;
      equip(category, item.id);
      if (set) equip(set.other, set.item.id);
      return null;
    },
    [pay, catalog],
  );

  return { catalog, view, refresh, equipped, equip, buy, buying: buying !== null, funds: { coins, gems } };
}

export type Cosmetics = ReturnType<typeof useCosmetics>;

/** Put something the player owns in use. */
function equip(category: CosmeticCategory, id: string) {
  if (category === "avatar") useProfile.getState().setAvatar(id);
  else if (category === "board") useSettings.getState().setBoardTheme(id as BoardThemeId);
  else useProfile.getState().setDiceSkin(id);
}
