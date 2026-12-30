/**
 * Whether the Gems tab has any way in to offer: packs and a rewarded ad, each with its
 * own switch (`purchasesEnabled` is the billing flag, the ad has gemAdRow's).
 */

import { describe, expect, it } from "vitest";
import { gemWaysView } from "../src/lib/gemWays";

describe("gemWaysView", () => {
  it("shows both ways in when both are live", () => {
    const v = gemWaysView({ tierOn: true, packsBuyable: true, adVisible: true });
    expect(v).toEqual({ showPacks: true, showAd: true });
  });

  it("shows only the ad when packs cannot be bought", () => {
    // Pre-billing builds, or a store that never configured: the ad is still a
    // real way to get gems and should not be hidden with the packs.
    const v = gemWaysView({ tierOn: true, packsBuyable: false, adVisible: true });
    expect(v).toEqual({ showPacks: false, showAd: true });
  });

  it("shows only the packs when the ad placement is off", () => {
    const v = gemWaysView({ tierOn: true, packsBuyable: true, adVisible: false });
    expect(v).toEqual({ showPacks: true, showAd: false });
  });

  it("draws nothing when neither way in is live", () => {
    const v = gemWaysView({ tierOn: true, packsBuyable: false, adVisible: false });
    expect(v).toEqual({ showPacks: false, showAd: false });
  });

  it("draws nothing when the whole premium tier is off", () => {
    // gems.enabled false means the currency does not exist for this player;
    // no amount of live sub-placements should put it back on screen.
    const v = gemWaysView({ tierOn: false, packsBuyable: true, adVisible: true });
    expect(v).toEqual({ showPacks: false, showAd: false });
  });
});
