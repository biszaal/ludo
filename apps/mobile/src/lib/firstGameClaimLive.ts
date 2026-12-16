/**
 * The app's one first-game claimer (lib/firstGameClaim.ts), shared by the
 * game-end hook (lib/feedback.ts) and Home so a claim is in flight at most
 * once. Kept apart from the claimer because the phone's ID comes through
 * react-native, which the Node tests cannot load.
 */

import { claimFirstGameReward } from "../net/api";
import { useWallet } from "../store/walletStore";
import { createFirstGameClaim } from "./firstGameClaim";
import { currentDeviceId } from "./installReport";

export const claimFirstGame = createFirstGameClaim(
  async () => {
    const deviceId = await currentDeviceId();
    return deviceId ? await claimFirstGameReward(deviceId) : null;
  },
  () => void useWallet.getState().refresh(),
);
