/**
 * The first-game reward (0094): coins and gems for a new player's first
 * finished game, win or lose, once per account and once per phone.
 *
 * The app calls this after the game and sends the phone's ID with it. The ID is
 * recorded first (the same write as deviceSeen, so a claim can never race the
 * device row), then the database decides everything: the config switch, the
 * account's age, "once", and "once per phone". The app is told only what was
 * paid; every refusal reads the same to it, as `granted: false`.
 */

import { deviceHash } from "./install.ts";
import { json, LIMITS, rateLimited, rateOk, type SupabaseClient } from "./lib.ts";

export async function opFirstGameReward(admin: SupabaseClient, userId: string, deviceId: string): Promise<Response> {
  if (deviceId.length < 8 || deviceId.length > 128) return json({ granted: false, coins: 0, gems: 0 });
  if (!(await rateOk(admin, userId, "firstGameReward", LIMITS.firstGameReward))) return rateLimited();

  const rec = await admin.rpc("device_record", { p_user: userId, p_hash: await deviceHash(deviceId) });
  if (rec.error) return json({ granted: false, coins: 0, gems: 0 });

  const { data, error } = await admin.rpc("first_game_reward_claim", { p_user: userId });
  if (error || !data || typeof data !== "object") return json({ granted: false, coins: 0, gems: 0 });

  const r = data as { granted?: boolean; coins?: number; gems?: number };
  if (r.granted !== true) return json({ granted: false, coins: 0, gems: 0 });
  return json({ granted: true, coins: r.coins ?? 0, gems: r.gems ?? 0 });
}
