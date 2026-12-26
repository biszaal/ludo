/**
 * The live wiring for the first-run steps: the saved stores and the game stores
 * on one side, the server on the other (rules: lib/firstRun.ts; the intro's own
 * steps are marked by HomeScreen and useWelcomeIntro).
 *
 * Import this ONLY from App.tsx: it pulls in native modules the Node test suite
 * cannot load.
 */

import { AppState, Platform } from "react-native";
import * as Updates from "expo-updates";
import type { GameState } from "@ludo/engine";
import { reportFirstRun } from "../net/api";
import { useFirstRun } from "../store/firstRunStore";
import { useFrenzyStore } from "../store/frenzyStore";
import { useGameStore } from "../store/gameStore";
import { useOnlineStore } from "../store/onlineStore";
import { useProfile } from "../store/profileStore";
import { beginFirstRun, flushFirstRun, markFirstRun, setFirstRunSender } from "./firstRunTracker";

function watchLocal(prev: GameState | null, next: GameState | null): void {
  if (next && next.status === "active" && prev?.gameId !== next.gameId) markFirstRun("offline_started");
}

/** Call once from App.tsx; returns the teardown. */
export function initFirstRunReports(): () => void {
  const platform = Platform.OS;
  if (platform !== "ios" && platform !== "android") return () => {};
  setFirstRunSender((report) => reportFirstRun({ ...report, platform }));

  // Both stores must be read back first: the profile says whether this phone
  // has met the intro, the run says whether this launch continues one.
  const begin = () => {
    if (!useProfile.persist.hasHydrated() || !useFirstRun.persist.hasHydrated()) return;
    beginFirstRun({
      introSeen: useProfile.getState().introSeen,
      // Development has no updates: its code counts as the built-in one.
      embedded: !Updates.isEnabled || Updates.isEmbeddedLaunch,
    });
  };
  const unProfile = useProfile.persist.onFinishHydration(begin);
  const unRun = useFirstRun.persist.onFinishHydration(begin);
  begin();

  const unLocal = useGameStore.subscribe((s, prev) => watchLocal(prev.state, s.state));
  const unFrenzy = useFrenzyStore.subscribe((s, prev) => watchLocal(prev.state, s.state));
  // A seat in any online room: a quick match, or a friend's.
  const unOnline = useOnlineStore.subscribe((s, prev) => {
    if (s.gameId && !prev.gameId) markFirstRun("online_joined");
  });
  const sub = AppState.addEventListener("change", (next) => {
    if (next === "active") void flushFirstRun();
  });
  return () => {
    unProfile();
    unRun();
    unLocal();
    unFrenzy();
    unOnline();
    sub.remove();
    setFirstRunSender(null);
  };
}
