/**
 * Read the server's count of this account's finished online games into the ad
 * pacing state, so the ad-free first games (adsStore.AD_FREE_GAMES) are counted
 * across a reinstall and not only from the device's own tally.
 *
 * Best effort: offline, or before sign-in works, the local count stands alone.
 */

import { getOnlineGamesPlayed, ensureSignedIn } from "../../net/api";
import { pastAdFreeGames, useAds } from "../../store/adsStore";

export async function syncServerGameCount(): Promise<void> {
  try {
    const userId = await ensureSignedIn();
    // Most players are past the ad-free games, and this phone already knows it.
    if (pastAdFreeGames(useAds.getState())) return;
    const played = await getOnlineGamesPlayed(userId);
    if (played !== null) useAds.getState().noteServerGames(played);
  } catch {
    // Offline or signed out: nothing to learn this launch.
  }
}
