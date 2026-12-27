/**
 * When the ads start-up may run.
 *
 * Starting ads opens system prompts: Apple's tracking question, and the consent
 * form where one is required. At launch, on a fresh iPhone, the tracking
 * question opened over the welcome intro half a second in, and the intro's cards
 * advanced behind it, unseen.
 *
 * So a new player's start-up waits until the intro and the name question are
 * both behind them and they are on Home with no game being played or found. For
 * everyone else that is already true at launch, so nothing changes for them.
 *
 * Until then the banners and "watch an ad" offers stay hidden, as they do
 * whenever ads are not ready.
 */

import { useNav } from "../../store/navStore";
import { useOnlineStore } from "../../store/onlineStore";
import { useProfile } from "../../store/profileStore";
import { homeIsClear } from "./afterGameAd";
import { initAds } from "./provider";

/** The start-up has been let through once this launch. */
let allowed = false;

function clearForPrompts(): boolean {
  const { introSeen, namePromptSeen } = useProfile.getState();
  if (!introSeen || !namePromptSeen) return false;
  return homeIsClear({
    stack: useNav.getState().stack.map((entry) => entry.name),
    onlineStatus: useOnlineStore.getState().status,
    // Not a condition here: a launch may still be on its way to the foreground.
    appActive: true,
  });
}

/** Start ads at the first clear moment. Call once from App.tsx; returns the
 *  teardown. */
export function watchAdsStart(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let subscriptions: Array<() => void> = [];
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    for (const unsubscribe of subscriptions) unsubscribe();
    subscriptions = [];
  };
  // Checked again on the next turn of the event loop: a pick on the intro marks
  // the intro seen a moment before the game it picked starts.
  const consider = () => {
    if (timer || !clearForPrompts()) return;
    timer = setTimeout(() => {
      timer = null;
      if (!clearForPrompts()) return;
      allowed = true;
      stop();
      void initAds();
    }, 0);
  };
  subscriptions = [useProfile, useNav, useOnlineStore].map((store) => store.subscribe(consider));
  consider();
  return stop;
}

/** Back in the foreground: ask again if the consent check failed at launch. A
 *  no-op once ads are running. */
export function resumeAds(): void {
  if (allowed) void initAds();
}

/** Tests only. */
export function resetAdsStartForTests(): void {
  allowed = false;
}
