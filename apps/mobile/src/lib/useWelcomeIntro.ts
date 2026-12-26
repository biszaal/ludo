/**
 * The live wiring for the welcome intro's rule (lib/firstGame.ts): the phone's
 * stats and the account's online record on one side, the intro on the other.
 *
 * The account's record is read once per Home mount (with one retry after 3 s),
 * and only while the intro is still undecided. A failed read leaves it
 * unknown, which waits: the intro is never shown over a regular's Home because
 * the network blinked. The one exception is a phone that could not sign in and
 * has no earlier account in the keychain: a first launch offline, which goes
 * ahead as a new player (lib/firstGame.ts onlinePlayedWhenUnreadable).
 */

import { useCallback, useEffect, useState } from "react";
import { onlinePlayedWhenUnreadable, welcomeIntro } from "./firstGame";
import { getIdentity } from "./identityClient";
import { stageAfterIntro } from "./firstGameFlow";
import { markFirstRun } from "./firstRunTracker";
import { holdUpdates } from "./updateSafety";
import { useConfig } from "../store/configStore";
import { ensureSignedIn, getOnlineGamesPlayed } from "../net/api";
import { useLaunch } from "../store/launchStore";
import { useProfile } from "../store/profileStore";
import { useStats, useStatsLoaded } from "../store/statsStore";

/** Wait before the second and last attempt to read the account's record. */
const RETRY_MS = 3_000;

export function useWelcomeIntro(): { show: boolean; done: () => void } {
  const seen = useProfile((s) => s.introSeen);
  // With the welcome gift on, the name is asked after the first game, so the
  // intro rule must not wait for the name screen (lib/firstGameFlow.ts).
  const rewardEnabled = useConfig((s) => s.config.event.firstGameReward.enabled);
  const nameDone = useProfile((s) => s.namePromptSeen) || rewardEnabled;
  const launched = useLaunch((s) => s.launched);
  const statsLoaded = useStatsLoaded();
  const totals = useStats((s) => s.totals);
  const localPlayed = statsLoaded ? totals.ai.played + totals.pass.played + totals.online.played : null;
  const [onlinePlayed, setOnlinePlayed] = useState<number | null>(null);
  // Once open it stays open until the player leaves it: a signal that lands
  // late must not snatch the intro away mid-card.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (seen) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Resolves with the count, or reports which step failed.
    const read = async (): Promise<{ played: number } | { signInFailed: boolean }> => {
      let userId: string;
      try {
        userId = await ensureSignedIn();
      } catch {
        return { signInFailed: true };
      }
      try {
        // null is the query's own "failed" answer.
        const played = await getOnlineGamesPlayed(userId);
        return played === null ? { signInFailed: false } : { played };
      } catch {
        return { signInFailed: false };
      }
    };
    void (async () => {
      let result = await read();
      if (!alive) return;
      if (!("played" in result)) {
        // One more try: a first launch often races the radio waking up.
        await new Promise<void>((resolve) => {
          timer = setTimeout(resolve, RETRY_MS);
        });
        if (!alive) return;
        result = await read();
        if (!alive) return;
      }
      if ("played" in result) {
        setOnlinePlayed(result.played);
        return;
      }
      const hasToken = result.signInFailed ? await getIdentity().hasRecoveryToken() : true;
      if (alive) setOnlinePlayed(onlinePlayedWhenUnreadable(result.signInFailed, hasToken));
    })();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [seen]);

  const decision = welcomeIntro({ seen, nameDone, localPlayed, onlinePlayed });

  // No OTA restart while the intro may still show or is showing: a restart
  // mid-intro showed it twice, with two music loops (lib/updateSafety.ts).
  const holding = open || decision !== "never";
  useEffect(() => (holding ? holdUpdates() : undefined), [holding]);

  useEffect(() => {
    // Retire it for good, so a later sign-out (a fresh guest on this phone)
    // does not greet a regular with a welcome screen.
    if (decision === "never" && !seen && !open) {
      markFirstRun("not_new");
      useProfile.getState().markIntroSeen();
    }
    if (decision === "show" && launched) setOpen(true);
  }, [decision, seen, open, launched]);

  // Every way out of the intro lands here, so this is where the gift goes on
  // offer: the first game finished after it, of any kind, earns it.
  const done = useCallback(() => {
    const profile = useProfile.getState();
    profile.markIntroSeen();
    const enabled = useConfig.getState().config.event.firstGameReward.enabled;
    const next = stageAfterIntro(profile.firstGameStage, enabled);
    if (next !== profile.firstGameStage) profile.setFirstGameStage(next);
    setOpen(false);
  }, []);

  return { show: open, done };
}
