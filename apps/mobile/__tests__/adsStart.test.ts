/**
 * When the ads start-up may run. It opens system prompts of its own (Apple's
 * tracking question, and the consent form where one is required), and on a fresh
 * iPhone the tracking question used to open half a second after launch, over
 * the welcome intro, whose cards then advanced unseen behind it (27 Dec 2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const initAds = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../src/lib/ads/provider", () => ({ initAds, showInterstitial: vi.fn() }));
vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: "ios" },
}));
vi.mock("../src/net/api", () => ({}));

import { resetAdsStartForTests, resumeAds, watchAdsStart } from "../src/lib/ads/startWhenClear";
import { useGameStore } from "../src/store/gameStore";
import { useNav } from "../src/store/navStore";
import { useOnlineStore } from "../src/store/onlineStore";
import { useProfile } from "../src/store/profileStore";

let stop = () => {};
/** Let everything that was put off to the next turn of the event loop run. */
const settle = () => vi.runAllTimersAsync();

beforeEach(() => {
  vi.useFakeTimers();
  initAds.mockClear();
  resetAdsStartForTests();
  useNav.getState().reset("home");
  useOnlineStore.setState({ status: "idle" });
  useProfile.setState({ introSeen: false, namePromptSeen: false });
});
afterEach(() => {
  stop();
  useGameStore.setState({ state: null });
  vi.useRealTimers();
});

describe("ads start-up", () => {
  it("starts at launch for a player who is past the first-run screens", async () => {
    useProfile.setState({ introSeen: true, namePromptSeen: true });
    stop = watchAdsStart();
    await settle();
    expect(initAds).toHaveBeenCalledTimes(1);
  });

  it("starts at launch when the saved profile is read back after the watch began", async () => {
    stop = watchAdsStart();
    useProfile.setState({ introSeen: true, namePromptSeen: true });
    await settle();
    expect(initAds).toHaveBeenCalledTimes(1);
  });

  it("waits while a new player is on the intro", async () => {
    stop = watchAdsStart();
    await settle();
    expect(initAds).not.toHaveBeenCalled();
  });

  it("waits while the name question is still to be answered", async () => {
    stop = watchAdsStart();
    useProfile.getState().markIntroSeen();
    await settle();
    expect(initAds).not.toHaveBeenCalled();
  });

  it("starts once the name question is answered on Home", async () => {
    stop = watchAdsStart();
    useProfile.getState().markIntroSeen();
    useProfile.getState().markNamePromptSeen();
    await settle();
    expect(initAds).toHaveBeenCalledTimes(1);
  });

  // With the welcome gift off the name comes before the intro, so the pick that
  // closes the intro is the last first-run answer, a moment before its game.
  it("does not open over the offline game picked on the intro", async () => {
    useProfile.setState({ namePromptSeen: true });
    stop = watchAdsStart();
    useProfile.getState().markIntroSeen();
    useGameStore.getState().newLocalGame({ players: 2, bots: 1, rules: {} });
    await settle();
    expect(initAds).not.toHaveBeenCalled();
  });

  it("does not open over the search for the online game picked on the intro", async () => {
    useProfile.setState({ namePromptSeen: true });
    stop = watchAdsStart();
    useProfile.getState().markIntroSeen();
    useOnlineStore.setState({ status: "connecting" });
    await settle();
    expect(initAds).not.toHaveBeenCalled();
  });

  it("starts when that player is back on Home", async () => {
    useProfile.setState({ namePromptSeen: true });
    stop = watchAdsStart();
    useProfile.getState().markIntroSeen();
    useGameStore.getState().newLocalGame({ players: 2, bots: 1, rules: {} });
    await settle();
    useNav.getState().popTo("home");
    await settle();
    expect(initAds).toHaveBeenCalledTimes(1);
  });

  it("does not start for a watch that was stopped", async () => {
    stop = watchAdsStart();
    useProfile.setState({ introSeen: true, namePromptSeen: true });
    stop();
    await settle();
    expect(initAds).not.toHaveBeenCalled();
  });
});

describe("returning to the app", () => {
  it("does not open the prompts over the intro", async () => {
    stop = watchAdsStart();
    await settle();
    resumeAds();
    expect(initAds).not.toHaveBeenCalled();
  });

  it("asks again once the start-up has been allowed", async () => {
    useProfile.setState({ introSeen: true, namePromptSeen: true });
    stop = watchAdsStart();
    await settle();
    resumeAds();
    expect(initAds).toHaveBeenCalledTimes(2);
  });
});
