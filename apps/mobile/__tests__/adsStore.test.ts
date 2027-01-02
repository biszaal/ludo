/**
 * Interstitial gating matrix. Every clause is a hard veto, so each test flips
 * exactly one input away from a known-passing baseline.
 */

import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";

// configStore pulls in net/api -> lib/supabase -> react-native-url-polyfill,
// whose React Native source is Flow and can't be parsed under vitest. Every
// store test here stubs the api module for the same reason.
vi.mock("../src/net/api", () => ({ getConfig: vi.fn() }));

import { AD_FREE_GAMES, canShowInterstitial, adsEnabled, anchoredBannerHeight, bannerExpected, pastAdFreeGames, useAds } from "../src/store/adsStore";
import { DEFAULT_CONFIG, type AppConfig } from "../src/store/configStore";

const NOW = 1_000_000_000;
const MIN = 60_000;

/** A player well past the grace period, mid-session, with no recent ads. */
const ready = (over: Partial<Parameters<typeof canShowInterstitial>[0]> = {}) =>
  ({
    sessionCount: 10,
    matchesCompleted: 10,
    interstitialsThisSession: 0,
    lastInterstitialAt: 0,
    lastRewardedAt: 0,
    sessionStartedAt: NOW - 10 * MIN,
    lastStakedLossAt: 0,
    bumpSession: () => {},
    noteMatchFinished: () => {},
    noteInterstitialShown: () => {},
    noteRewardedShown: () => {},
    ...over,
  }) as Parameters<typeof canShowInterstitial>[0];

const cfg = (over: Partial<AppConfig["ads"]["interstitial"]> = {}): AppConfig => ({
  ...DEFAULT_CONFIG,
  ads: {
    ...DEFAULT_CONFIG.ads,
    interstitial: { ...DEFAULT_CONFIG.ads.interstitial, ...over },
  },
});

describe("interstitial gate", () => {
  it("allows a settled player at a clean break", () => {
    expect(canShowInterstitial(ready(), cfg(), false, NOW)).toBe(true);
  });

  it("never shows to a player who bought remove-ads", () => {
    expect(canShowInterstitial(ready(), cfg(), true, NOW)).toBe(false);
  });

  it("respects the global ads kill switch", () => {
    const off: AppConfig = { ...DEFAULT_CONFIG, ads: { ...DEFAULT_CONFIG.ads, enabled: false } };
    expect(canShowInterstitial(ready(), off, false, NOW)).toBe(false);
  });

  it("respects the interstitial-only kill switch", () => {
    expect(canShowInterstitial(ready(), cfg({ enabled: false }), false, NOW)).toBe(false);
  });

  it("holds off during the new-player session grace period", () => {
    expect(canShowInterstitial(ready({ sessionCount: 1 }), cfg({ minSessionsBeforeFirst: 2 }), false, NOW)).toBe(false);
  });

  it("holds off until enough matches have been finished", () => {
    expect(canShowInterstitial(ready({ matchesCompleted: 2 }), cfg({ minMatchesBeforeFirst: 3 }), false, NOW)).toBe(false);
  });

  it("stops at the per-session cap", () => {
    expect(canShowInterstitial(ready({ interstitialsThisSession: 3 }), cfg({ maxPerSession: 3 }), false, NOW)).toBe(false);
  });

  it("enforces the gap between interstitials", () => {
    const s = ready({ lastInterstitialAt: NOW - 60_000 });
    expect(canShowInterstitial(s, cfg({ minSecondsBetween: 180 }), false, NOW)).toBe(false);
    expect(canShowInterstitial(s, cfg({ minSecondsBetween: 30 }), false, NOW)).toBe(true);
  });

  it("leaves a freshly opened session alone", () => {
    expect(canShowInterstitial(ready({ sessionStartedAt: NOW - 5_000 }), cfg(), false, NOW)).toBe(false);
  });

  it("does not stack an interstitial onto a recent rewarded view", () => {
    expect(canShowInterstitial(ready({ lastRewardedAt: NOW - 10_000 }), cfg(), false, NOW)).toBe(false);
  });

  it("spares a player who just lost a staked match", () => {
    const s = ready({ lastStakedLossAt: NOW - 5_000 });
    expect(canShowInterstitial(s, cfg(), false, NOW)).toBe(false);
  });

  it("allows it once the staked-loss sting has passed", () => {
    expect(canShowInterstitial(ready({ lastStakedLossAt: NOW - 120_000 }), cfg(), false, NOW)).toBe(true);
  });

  it("can have staked-loss suppression turned off from config", () => {
    const s = ready({ lastStakedLossAt: NOW - 5_000 });
    expect(canShowInterstitial(s, cfg({ suppressAfterStakedLoss: false }), false, NOW)).toBe(true);
  });
});

describe("adsEnabled", () => {
  it("is off for entitled players and on otherwise", () => {
    expect(adsEnabled(DEFAULT_CONFIG, true)).toBe(false);
    expect(adsEnabled(DEFAULT_CONFIG, false)).toBe(true);
  });
});

describe("anchoredBannerHeight", () => {
  // One width per band of the SDK's arithmetic: its 50dp floor, two phones, the
  // flat 68dp band past 432dp, and a tablet held at the 90dp cap.
  it("matches the height AdMob gives the banner", () => {
    expect(anchoredBannerHeight(320)).toBe(50);
    expect(anchoredBannerHeight(375)).toBe(59);
    expect(anchoredBannerHeight(402)).toBe(63);
    expect(anchoredBannerHeight(440)).toBe(68);
    expect(anchoredBannerHeight(820)).toBe(90);
  });
});

describe("ads bookkeeping", () => {
  it("resets the per-session counter on a new session", () => {
    useAds.setState({ sessionCount: 4, interstitialsThisSession: 3 });
    useAds.getState().bumpSession();
    expect(useAds.getState().sessionCount).toBe(5);
    expect(useAds.getState().interstitialsThisSession).toBe(0);
  });

  it("records a staked loss but not a staked win", () => {
    useAds.setState({ lastStakedLossAt: 0, matchesCompleted: 0 });
    useAds.getState().noteMatchFinished(true, true);
    expect(useAds.getState().lastStakedLossAt).toBe(0);
    expect(useAds.getState().matchesCompleted).toBe(1);

    useAds.getState().noteMatchFinished(true, false);
    expect(useAds.getState().lastStakedLossAt).toBeGreaterThan(0);
    expect(useAds.getState().matchesCompleted).toBe(2);
  });

  it("does not record a loss in a friendly game", () => {
    useAds.setState({ lastStakedLossAt: 0 });
    useAds.getState().noteMatchFinished(false, false);
    expect(useAds.getState().lastStakedLossAt).toBe(0);
  });
});

describe("the first games are ad-free", () => {
  it("holds interstitials until five games are finished", () => {
    expect(canShowInterstitial(ready({ matchesCompleted: AD_FREE_GAMES - 1 }), cfg({ minMatchesBeforeFirst: 0 }), false, NOW)).toBe(false);
    expect(canShowInterstitial(ready({ matchesCompleted: AD_FREE_GAMES }), cfg({ minMatchesBeforeFirst: 0 }), false, NOW)).toBe(true);
  });

  it("counts the server's games after a reinstall wiped the local count", () => {
    const fresh = { matchesCompleted: 0, serverGamesPlayed: 7 };
    expect(pastAdFreeGames(fresh)).toBe(true);
    expect(pastAdFreeGames({ matchesCompleted: 0, serverGamesPlayed: 4 })).toBe(false);
    expect(pastAdFreeGames({ matchesCompleted: 0 })).toBe(false);
  });

  it("takes the larger count, so a game is never counted twice", () => {
    expect(pastAdFreeGames({ matchesCompleted: 3, serverGamesPlayed: 3 })).toBe(false);
  });

  it("expects no banner until five games are finished", () => {
    const on: AppConfig = { ...DEFAULT_CONFIG, ads: { ...DEFAULT_CONFIG.ads, enabled: true, banner: { ...DEFAULT_CONFIG.ads.banner, home: true, lobby: false } } };
    const games = (n: number) => ({ matchesCompleted: n, serverGamesPlayed: 0 });
    expect(bannerExpected(on, false, "home", games(AD_FREE_GAMES - 1))).toBe(false);
    expect(bannerExpected(on, false, "home", games(AD_FREE_GAMES))).toBe(true);
    expect(bannerExpected(on, false, "lobby", games(AD_FREE_GAMES))).toBe(false);
    expect(bannerExpected(on, true, "home", games(AD_FREE_GAMES))).toBe(false);
  });

  it("decides the banner and the room kept for it in one place", () => {
    // Home and Quick match lay themselves out around the room. With two rules, a
    // new player saw an empty gap where no banner was ever coming.
    const slot = readFileSync(new URL("../src/components/AdSlot.tsx", import.meta.url), "utf8");
    expect(slot.match(/bannerExpected\(/g)).toHaveLength(1);
    expect(slot).not.toMatch(/adsEnabled\(/);
    expect(slot.match(/useExpected\(slot\)/g)).toHaveLength(2);
  });

  it("only ever raises the server count", () => {
    const st = useAds.getState();
    st.noteServerGames(6);
    st.noteServerGames(2);
    expect(useAds.getState().serverGamesPlayed).toBe(6);
  });
});
