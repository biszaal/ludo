/**
 * The live wiring for the offline-play counts: the local game stores on one
 * side, the server on the other (lib/offlinePlay.ts holds the rules).
 *
 * Counts a start when a local game (vs the computer, pass & play, Frenzy)
 * appears, and a finish on the same active -> finished edge the stats use
 * (lib/feedback.ts). Reports each finished day once a session exists, at
 * launch and on every return to the foreground. A failed send keeps the day
 * for the next try; nothing is ever retried in a loop.
 */

import { AppState, Platform } from "react-native";
import type { GameState } from "@ludo/engine";
import { reportOfflinePlay } from "../net/api";
import { useFrenzyStore } from "../store/frenzyStore";
import { useGameStore } from "../store/gameStore";
import { useOfflinePlay } from "../store/offlinePlayStore";
import { dueReports, localDay } from "./offlinePlay";
import { variantOf } from "./standings";

let sending = false;

function gameOf(state: GameState, botIds: string[]) {
  return { kind: botIds.length > 0 ? ("ai" as const) : ("pass" as const), variant: variantOf(state), players: state.players.length };
}

function watch(prev: GameState | null, next: GameState | null, botIds: string[]): void {
  if (!next) return;
  const store = useOfflinePlay.getState();
  const day = localDay(Date.now());
  if (next.status === "active" && prev?.gameId !== next.gameId) store.count(day, gameOf(next, botIds), "started");
  if (prev && prev.gameId === next.gameId && prev.status === "active" && next.status === "finished") {
    store.count(day, gameOf(next, botIds), "finished");
  }
}

async function sendDue(): Promise<void> {
  if (sending) return;
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  sending = true;
  try {
    const store = useOfflinePlay.getState();
    store.prune(Date.now());
    for (const report of dueReports(useOfflinePlay.getState().ledger, localDay(Date.now()))) {
      if (report.rows.length > 0) {
        await reportOfflinePlay({ ...report, platform: Platform.OS });
      }
      useOfflinePlay.getState().sent(report.day);
    }
  } catch {
    // Offline, no session, or the server refused: keep the rest for next time.
  } finally {
    sending = false;
  }
}

/** Call once from App.tsx; returns the teardown. */
export function initOfflinePlayReports(): () => void {
  const unLocal = useGameStore.subscribe((s, prev) => watch(prev.state, s.state, s.botIds));
  const unFrenzy = useFrenzyStore.subscribe((s, prev) => watch(prev.state, s.state, s.botIds));
  const send = () => void sendDue();
  if (useOfflinePlay.persist.hasHydrated()) send();
  const unHydrate = useOfflinePlay.persist.onFinishHydration(send);
  const sub = AppState.addEventListener("change", (next) => {
    if (next === "active") send();
  });
  return () => {
    unLocal();
    unFrenzy();
    unHydrate();
    sub.remove();
  };
}
