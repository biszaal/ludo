/**
 * Which ways into gems are live. The Gems tab offers packs and a rewarded ad, and
 * either can be switched off on its own. Pure, so the combinations can be tested
 * without an ad SDK or a store.
 */

export type GemWaysView = {
  /** Draw the pack rows. */
  showPacks: boolean;
  /** Draw the watch-an-ad row. */
  showAd: boolean;
};

export function gemWaysView(opts: {
  /** gems.enabled — the whole premium tier. Off means the currency does not
   *  exist for this player, whatever the sub-placements say. */
  tierOn: boolean;
  /** Any pack is actually purchasable (see gemPriceView). */
  packsBuyable: boolean;
  /** The rewarded-ad row is showable (see gemAdRowView). */
  adVisible: boolean;
}): GemWaysView {
  const { tierOn, packsBuyable, adVisible } = opts;
  return { showPacks: tierOn && packsBuyable, showAd: tierOn && adVisible };
}
