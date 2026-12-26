/**
 * Dealing a room into a live game. Shared by the host's explicit "start" and by
 * both quick-match paths (a claim that fills the last seat, and the bot fill),
 * which is why it sits in its own module rather than inside either one.
 */

// @deno-types="../_shared/engine/index.d.ts"
import { createGame as engineCreateGame, type GameState } from "../_shared/engine/index.js";
import { afterResponse, foldAllowed, seatColors, turnDeadline, type SupabaseClient, WRITE_FAILED } from "./lib.ts";
import { parseMode, rulesForMode } from "./modes.ts";
import { afterGameWrite } from "./bots.ts";
import { firstGameSixSeeds } from "./firstSix.ts";

export type StartResult = { state: GameState; v: number } | { error: string };

/**
 * Deal the game from whoever is seated and flip the row to active. No host
 * check — quick-match paths start rooms on behalf of either seat. Racing
 * starts collapse via the version guard; the loser gets the live row back.
 */
export async function startGameNow(admin: SupabaseClient, gameId: string): Promise<StartResult> {
  const { data: game } = await admin
    .from("games")
    .select("id, status, has_bots, state, state_version, is_quick, stake, mode, atomic_quick, dry_turns")
    .eq("id", gameId)
    // Not .single(): a game reaped or cancelled a moment ago is an ordinary
    // "not found", and .single() turns it into an HTTP 406 error instead.
    .maybeSingle();
  if (!game) return { error: "Game not found." };
  const v = (game.state_version as number | null) ?? 0;
  if (game.status !== "waiting") {
    return game.state ? { state: game.state as GameState, v } : { error: "Game already started." };
  }

  const { data: lobby } = await admin
    .from("players")
    .select("id, user_id, color, seat, app_version")
    .eq("game_id", gameId)
    .order("seat");
  if (!lobby || lobby.length < 2) return { error: "Need at least 2 players." };

  // The fold gate distinguishes bots from players on older builds.
  const { data: bots } = await admin.from("game_bots").select("user_id").eq("game_id", gameId);
  const botIds = new Set((bots ?? []).map((b) => String(b.user_id)));

  // A new player alone with bots gets a six on their first roll (firstSix.ts).
  const firstSix = await firstSixSeedsFor(admin, !!game.is_quick, lobby, botIds);
  // No one has rolled before the deal, so any count on a waiting row is a seed
  // left by a deal that was refused. The table may have changed since, so the
  // deal writes this deal's seeds, or none, over it.
  const leftover = Object.keys((game.dry_turns as Record<string, unknown> | null) ?? {}).length > 0;
  const dryTurns = firstSix ?? (leftover ? {} : null);

  const colors = seatColors(lobby.length, gameId);
  const players = lobby.map((p, i) => ({ id: p.id, userId: p.user_id, color: colors[i]! }));
  const state = engineCreateGame(players, { gameId, rules: rulesForMode(parseMode(game.mode) ?? "classic") });

  const foldWrites = foldAllowed(
    lobby.map((p) => ({ user_id: String(p.user_id), app_version: (p.app_version as string | null) ?? null })),
    botIds,
  );
  // Paid friend rooms commit every debit and the initial state together.
  // Never fall back to client-side refunds if the RPC is unavailable.
  if (game.atomic_quick || (!game.is_quick && Number(game.stake) > 0)) {
    // deal_quick_room never writes dry_turns, so they go on the row first,
    // guarded like the deal: a room dealt or reseated meanwhile is left alone,
    // and the deal below refuses it too. A seed that fails to write only costs
    // the six; a leftover that fails to clear must not reach the game.
    if (dryTurns) {
      const { error: seedError } = await admin
        .from("games")
        .update({ dry_turns: dryTurns })
        .eq("id", gameId)
        .eq("status", "waiting")
        .eq("state_version", v);
      if (seedError) {
        console.error("[deal.firstSix]", seedError.message);
        if (leftover) return { error: WRITE_FAILED };
      }
    }
    const { data, error } = await admin.rpc(game.atomic_quick ? "deal_quick_room" : "deal_staked_room", {
      p_game: gameId, p_version: v, p_state: state,
      p_deadline: turnDeadline(state), p_fold_writes: foldWrites,
    });
    if (error || !data) {
      console.error("[deal.transaction]", error?.message ?? "Empty result");
      return { error: WRITE_FAILED };
    }
    if (data.error) return { error: String(data.error) };
    if (data.started) {
      afterResponse(admin.from("players").update({ missed_turns: 0 }).eq("game_id", gameId));
      afterGameWrite(admin, gameId, !!game.has_bots, data.state as GameState);
    }
    return { state: data.state as GameState, v: Number(data.v) };
  }

  const { data: updated, error } = await admin
    .from("games")
    .update({
      state,
      status: "active",
      current_turn_player_id: state.currentTurnPlayerId,
      turn_deadline: turnDeadline(state),
      state_version: v + 1,
      // Decided here and only here — see 0050. Every seat's build is known by
      // now, and it must not be re-asked once the table is being rendered.
      fold_writes: foldWrites,
      ...(dryTurns ? { dry_turns: dryTurns } : {}),
    })
    .eq("id", gameId)
    .eq("state_version", v)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[deal.write]", error.message);
    return { error: WRITE_FAILED };
  }
  if (!updated) {
    const { data } = await admin.from("games").select("state, state_version").eq("id", gameId).single();
    return data?.state
      ? { state: data.state as GameState, v: (data.state_version as number | null) ?? 0 }
      : { error: "Could not start the game." };
  }

  afterResponse(admin.from("players").update({ missed_turns: 0 }).eq("game_id", gameId));
  afterGameWrite(admin, gameId, !!game.has_bots, state);

  return { state, v: v + 1 };
}

/**
 * The first-game-six seeds for this deal, or null when no seat qualifies.
 * Reads player_stats only for a quick match that has a bot in it, so tables of
 * people cost nothing extra. A failed read seeds nobody.
 */
async function firstSixSeedsFor(
  admin: SupabaseClient,
  isQuick: boolean,
  lobby: ReadonlyArray<{ id: unknown; user_id: unknown }>,
  botIds: ReadonlySet<string>,
): Promise<Record<string, number> | null> {
  if (!isQuick || botIds.size === 0) return null;
  const seats = lobby.map((p) => ({ id: String(p.id), userId: String(p.user_id) }));
  const humans = seats.filter((s) => !botIds.has(s.userId)).map((s) => s.userId);
  if (humans.length !== 1) return null;
  const { data, error } = await admin.from("player_stats").select("user_id, games_played").in("user_id", humans);
  const gamesPlayed = error
    ? null
    : new Map(((data ?? []) as Array<{ user_id: unknown; games_played: unknown }>).map((r) => [String(r.user_id), Number(r.games_played) || 0]));
  const seeds = firstGameSixSeeds({ isQuick, seats, botUserIds: botIds, gamesPlayed });
  if (Object.keys(seeds).length === 0) return null;
  console.log(`[deal.firstSix] seeded ${Object.keys(seeds).length} seat(s)`);
  return seeds;
}
