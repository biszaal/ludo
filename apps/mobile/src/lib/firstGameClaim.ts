/**
 * Sends the first-game claim and records the answer on the phone. The rules
 * are in lib/firstGameFlow.ts; this holds the one claim in flight.
 *
 * The app makes one claimer (lib/firstGameClaimLive.ts) and calls it from two
 * places: when a game finishes (lib/feedback.ts) and on Home. If both ask at
 * once they share the same call, so the server is asked once.
 *
 * Kept free of native imports so the Node tests can run it against the real
 * stores; the network call comes in as `send`.
 */

import { useProfile } from "../store/profileStore";
import { useStats } from "../store/statsStore";
import { afterClaim, claimDue } from "./firstGameFlow";

/** The server's answer, or null when the phone has no ID to send. */
export type ClaimSend = () => Promise<{ granted: boolean; coins: number; gems: number } | null>;

/**
 * granted / refused: the answer is recorded. failed: the call did not get an
 * answer and nothing changed. skipped: no claim was due.
 */
export type ClaimOutcome = "granted" | "refused" | "failed" | "skipped";

export function createFirstGameClaim(send: ClaimSend, onGranted?: () => void): () => Promise<ClaimOutcome> {
  let inFlight: Promise<ClaimOutcome> | null = null;

  async function run(): Promise<ClaimOutcome> {
    let res: Awaited<ReturnType<ClaimSend>>;
    try {
      res = await send();
    } catch {
      return "failed";
    }
    const next = afterClaim(res);
    useProfile.setState({ firstGameStage: next.stage, firstGamePayout: next.payout });
    if (!next.payout) return "refused";
    onGranted?.();
    return "granted";
  }

  return () => {
    if (inFlight) return inFlight;
    const { firstGameStage, firstGamePayout } = useProfile.getState();
    const { totals } = useStats.getState();
    const played = totals.ai.played + totals.pass.played + totals.online.played;
    if (!claimDue(firstGameStage, played, firstGamePayout !== null)) return Promise.resolve("skipped");
    inFlight = run().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
