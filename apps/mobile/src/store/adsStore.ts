/**
 * Ad pacing state and the rules that gate it. Deliberately holds NO reference
 * to the ad SDK — this is the same split as settingsStore vs lib/sound, and it
 * keeps the whole gating matrix testable in Node.
 *
 * Interstitials are the only format gated here. Rewarded ads are player-
 * initiated, so they're never frequency-capped; their only limit is the
 * server-side daily grant cap in adRewardIntent.
 *
 * Ludo pushes against the usual pacing assumptions: a 4-player online match
 * runs 8-15 minutes, so there is exactly one natural break per match and the
 * caps below are about NOT wasting it at a bad moment, rather than about
 * throttling volume.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { kvStorage } from "../lib/storage";
import type { AppConfig } from "./configStore";

interface AdsState {
  /** Launches so far, for the new-player grace period. */
  sessionCount: number;
  /** Matches finished across all sessions, likewise. */
  matchesCompleted: number;
  /** Online games this account has finished, as the server counts them. Survives
   *  a reinstall, which the local count does not. Absent in state saved by an
   *  older build, which reads as 0. */
  serverGamesPlayed?: number;
  interstitialsThisSession: number;
  /** Epoch ms; 0 = never. */
  lastInterstitialAt: number;
  lastRewardedAt: number;
  sessionStartedAt: number;
  lastStakedLossAt: number;

  bumpSession: () => void;
  noteMatchFinished: (staked: boolean, won: boolean) => void;
  /** The server's count of finished online games. Only ever goes up. */
  noteServerGames: (n: number) => void;
  noteInterstitialShown: () => void;
  noteRewardedShown: () => void;
}

/** Don't interrupt someone who just opened the app. */
const MIN_SESSION_AGE_MS = 60_000;
/** An interstitial right after a rewarded view reads as a double-ad. */
const REWARDED_COOLDOWN_MS = 60_000;
/** How recently a staked loss still counts as "just lost". */
const STAKED_LOSS_WINDOW_MS = 30_000;

export const useAds = create<AdsState>()(
  persist(
    (set) => ({
      sessionCount: 0,
      matchesCompleted: 0,
      interstitialsThisSession: 0,
      lastInterstitialAt: 0,
      lastRewardedAt: 0,
      sessionStartedAt: Date.now(),
      lastStakedLossAt: 0,

      bumpSession: () =>
        set((s) => ({
          sessionCount: s.sessionCount + 1,
          interstitialsThisSession: 0,
          sessionStartedAt: Date.now(),
        })),

      noteMatchFinished: (staked, won) =>
        set((s) => ({
          matchesCompleted: s.matchesCompleted + 1,
          lastStakedLossAt: staked && !won ? Date.now() : s.lastStakedLossAt,
        })),

      noteServerGames: (n) =>
        set((s) => (n > (s.serverGamesPlayed ?? 0) ? { serverGamesPlayed: n } : s)),

      noteInterstitialShown: () =>
        set((s) => ({
          interstitialsThisSession: s.interstitialsThisSession + 1,
          lastInterstitialAt: Date.now(),
        })),

      noteRewardedShown: () => set({ lastRewardedAt: Date.now() }),
    }),
    {
      name: "ludo-ads",
      version: 1,
      storage: createJSONStorage(kvStorage),
      // sessionStartedAt and the per-session counter must not survive a launch.
      partialize: (s) =>
        ({
          sessionCount: s.sessionCount,
          matchesCompleted: s.matchesCompleted,
          serverGamesPlayed: s.serverGamesPlayed,
          lastInterstitialAt: s.lastInterstitialAt,
          lastRewardedAt: s.lastRewardedAt,
          lastStakedLossAt: s.lastStakedLossAt,
        }) as unknown as AdsState,
    },
  ),
);

/** A new player sees no interstitial and no banner until this many games are
 *  finished, online and offline together. Rewarded ads, which the player picks,
 *  are not held back. */
export const AD_FREE_GAMES = 5;

/**
 * Has the player finished enough games for ads to start?
 *
 * The larger of two counts, not their sum: the device counts every finished
 * game (offline and online), the server counts online ones only but keeps them
 * across a reinstall. Taking the larger never counts one game twice, and a
 * reinstall cannot send a regular back into the ad-free stretch for longer than
 * it takes the server count to arrive.
 */
export function pastAdFreeGames(s: Pick<AdsState, "matchesCompleted" | "serverGamesPlayed">): boolean {
  return Math.max(s.matchesCompleted, s.serverGamesPlayed ?? 0) >= AD_FREE_GAMES;
}

/** Are ads shown at all? `entitled` is the future "remove ads" purchase —
 *  wired from day one so the SKU only has to be switched on, never plumbed. */
export function adsEnabled(cfg: AppConfig, entitled: boolean): boolean {
  return cfg.ads.enabled && !entitled;
}

/** Does this slot get a banner? The room a screen keeps for it goes by the same answer. */
export function bannerExpected(
  cfg: AppConfig,
  entitled: boolean,
  slot: keyof AppConfig["ads"]["banner"],
  games: Pick<AdsState, "matchesCompleted" | "serverGamesPlayed">,
): boolean {
  return adsEnabled(cfg, entitled) && cfg.ads.banner[slot] && pastAdFreeGames(games);
}

/**
 * The height, in dp, AdMob gives an anchored adaptive banner on a screen this
 * wide — so a slot can hold that room before the banner exists. BannerAd is 0×0
 * until it loads, which is why screens used to jump when one landed.
 *
 * This is the SDK's own arithmetic, read out of play-services-ads-api 24.6.0
 * (`AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize`); the ads library
 * hands it the full screen width on both platforms. The SDK also caps the height
 * at 15% of the screen's, which only bites below 600dp tall — never a portrait
 * phone.
 *
 * ponytail: mirrors the Android SDK and assumes iOS matches. AdSlot reserves it
 * as a minHeight, so a drifted SDK grows the box a few pt rather than clipping
 * the ad; re-read the SDK if a banner ever nudges the layout.
 */
export function anchoredBannerHeight(screenWidth: number): number {
  const w = Math.floor(screenWidth);
  const h =
    w > 655 ? Math.round((w / 728) * 90)
    : w > 632 ? 81
    : w > 526 ? Math.round((w / 468) * 60)
    : w > 432 ? 68
    : Math.round((w / 320) * 50);
  return Math.max(50, Math.min(90, h));
}

/**
 * The interstitial gate. Pure so the whole matrix is unit-testable; pass
 * `now` in tests.
 *
 * Order matters only for readability — every clause is a hard veto.
 */
export function canShowInterstitial(
  s: AdsState,
  cfg: AppConfig,
  entitled: boolean,
  now: number = Date.now(),
): boolean {
  if (!adsEnabled(cfg, entitled)) return false;

  const i = cfg.ads.interstitial;
  if (!i.enabled) return false;

  // New-player grace: neither counter has been bumped for THIS match yet at
  // call time, so these read as "sessions/matches completed before now".
  if (s.sessionCount < i.minSessionsBeforeFirst) return false;
  if (s.matchesCompleted < i.minMatchesBeforeFirst) return false;
  if (!pastAdFreeGames(s)) return false;

  if (s.interstitialsThisSession >= i.maxPerSession) return false;
  if (now - s.lastInterstitialAt < i.minSecondsBetween * 1000) return false;

  if (now - s.sessionStartedAt < MIN_SESSION_AGE_MS) return false;
  if (now - s.lastRewardedAt < REWARDED_COOLDOWN_MS) return false;

  // Losing a staked match is the worst moment in the app to interrupt someone.
  // Config-flagged so it can be A/B'd later, but on by default.
  if (i.suppressAfterStakedLoss && now - s.lastStakedLossAt < STAKED_LOSS_WINDOW_MS) return false;

  return true;
}
