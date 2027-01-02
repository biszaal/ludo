/** The account's online games count towards the ad-free first games (lib/ads/serverGames.ts). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getConfig: vi.fn(), ensureSignedIn: vi.fn(), getOnlineGamesPlayed: vi.fn() }));
vi.mock("../src/net/api", () => api);

import { syncServerGameCount } from "../src/lib/ads/serverGames";
import { AD_FREE_GAMES, pastAdFreeGames, useAds } from "../src/store/adsStore";

beforeEach(() => {
  vi.resetAllMocks();
  api.ensureSignedIn.mockResolvedValue("me");
  useAds.setState({ matchesCompleted: 0, serverGamesPlayed: 0 });
});

describe("the account's games at launch", () => {
  it("lets a regular who reinstalled see ads again", async () => {
    api.getOnlineGamesPlayed.mockResolvedValue(40);
    await syncServerGameCount();
    expect(api.getOnlineGamesPlayed).toHaveBeenCalledWith("me");
    expect(pastAdFreeGames(useAds.getState())).toBe(true);
  });

  it("asks nothing when this phone has already counted enough games", async () => {
    useAds.setState({ matchesCompleted: AD_FREE_GAMES });
    await syncServerGameCount();
    expect(api.getOnlineGamesPlayed).not.toHaveBeenCalled();
  });

  it("keeps the phone's own count when the read or the sign-in fails", async () => {
    useAds.setState({ matchesCompleted: 2 });
    api.getOnlineGamesPlayed.mockResolvedValue(null);
    await syncServerGameCount();
    api.ensureSignedIn.mockRejectedValue(new Error("offline"));
    await syncServerGameCount();
    expect(useAds.getState()).toMatchObject({ matchesCompleted: 2, serverGamesPlayed: 0 });
  });
});
