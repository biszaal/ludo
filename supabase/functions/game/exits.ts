/**
 * One anonymous row in online_exits (0099) when a human seat leaves an active
 * online game: by tapping Leave (room.ts opLeave) or by being removed after
 * missed turns (turn.ts advanceStalledGame).
 *
 * Why: 16-23 Dec, 23 of 26 new accounts left their first online game, most
 * within a minute, and nothing said whether they closed the app during the
 * search, never saw the board, or gave up waiting for a six. The row carries
 * no user id, device or IP: only the shape of the exit (search_cancels, 0095,
 * is the model).
 *
 * Runs after the response and swallows its own failure: a measurement must
 * never cost anyone their leave.
 */

// @deno-types="../_shared/engine/index.d.ts"
import type { GameState } from "../_shared/engine/index.js";
import type { SupabaseClient } from "./lib.ts";

export type ExitKind = "leave" | "auto-leave";

/** A moves-log row for the leaving seat. */
export interface SeatMove {
  action: { action?: unknown; dice?: unknown } | null;
  created_at: string;
}

/** The leaving seat's players row (0099 marks included when present). */
export interface SeatRow {
  created_at?: string | null;
  board_seen_at?: string | null;
  first_away_at?: string | null;
  away_count?: number | null;
  app_version?: string | null;
}

export interface ExitInputs {
  kind: ExitKind;
  now: number;
  game: { created_at?: string | null; is_quick?: boolean | null; mode?: string | null };
  /** Seats at the table when the player left, the leaver included. */
  seats: number;
  /** Every other seat is a computer player. */
  botsOnly: boolean;
  /** Latest seat to sit down: the moment a quick room filled. */
  lastSeatedAt: string | null;
  seat: SeatRow | null;
  moves: SeatMove[];
  /** Finished online games before this one, or null if unread. */
  gamesPlayed: number | null;
  /** When the account was created, or null if unread. */
  accountCreatedAt: string | null;
}

/** The player's own actions. Autopilot logs bot-roll / bot-move / bot-pass. */
const OWN_ACTIONS = new Set(["roll", "move", "pass"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const INT_MAX = 2_147_000_000;

/** ms from `from` to `at`, clamped into an int column; null when either is unknown. */
function since(from: number, at: string | null | undefined): number | null {
  if (!at || !Number.isFinite(from)) return null;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.min(INT_MAX, t - from));
}

export function buildExitRow(i: ExitInputs): Record<string, unknown> {
  const created = Date.parse(String(i.game.created_at ?? ""));
  const own = i.moves
    .filter((m) => OWN_ACTIONS.has(String(m.action?.action ?? "")))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const accountCreated = i.accountCreatedAt ? Date.parse(i.accountCreatedAt) : NaN;
  return {
    kind: i.kind,
    seats: Math.max(2, Math.min(4, i.seats)),
    quick: !!i.game.is_quick,
    mode: typeof i.game.mode === "string" && i.game.mode ? i.game.mode.slice(0, 32) : "classic",
    bots_only: i.botsOnly,
    first_online: i.gamesPlayed === null ? null : i.gamesPlayed <= 0,
    new_account: Number.isFinite(accountCreated) ? i.now - accountCreated < DAY_MS : null,
    game_ms: Number.isFinite(created) ? Math.max(0, Math.min(INT_MAX, i.now - created)) : 0,
    start_ms: since(created, i.lastSeatedAt),
    board_ms: since(created, i.seat?.board_seen_at),
    away_ms: since(created, i.seat?.first_away_at),
    away_count: Math.max(0, Math.min(INT_MAX, Number(i.seat?.away_count) || 0)),
    own_actions: own.length,
    own_moves: own.filter((m) => m.action?.action === "move").length,
    got_six: own.some((m) => Number(m.action?.dice) === 6),
    first_action_ms: own.length ? since(created, own[0].created_at) : null,
    last_action_ms: own.length ? since(created, own[own.length - 1].created_at) : null,
    app_version: typeof i.seat?.app_version === "string" ? i.seat.app_version.slice(0, 32) : null,
  };
}

/**
 * Gather the exit's inputs and write the row. `state` is the game as it stood
 * just before the leave, so the leaver is still seated in it.
 */
export async function recordOnlineExit(
  admin: SupabaseClient,
  gameId: string,
  state: GameState,
  leaver: { playerId: string; userId: string },
  kind: ExitKind,
): Promise<void> {
  try {
    const now = Date.now();
    const [{ data: game }, { data: bots }, { data: seats }, { data: moves }, { data: stats, error: statsError }] = await Promise.all([
      admin.from("games").select("created_at, is_quick, mode").eq("id", gameId).maybeSingle(),
      admin.from("game_bots").select("user_id").eq("game_id", gameId),
      admin.from("players").select("*").eq("game_id", gameId),
      admin.from("moves").select("action, created_at").eq("game_id", gameId).eq("player_id", leaver.playerId),
      admin.from("player_stats").select("games_played").eq("user_id", leaver.userId).maybeSingle(),
    ]);
    if (!game) return;
    const botIds = new Set((bots ?? []).map((b: { user_id: unknown }) => String(b.user_id)));
    // A computer player never gets a row: this is about people.
    if (botIds.has(leaver.userId)) return;
    const others = state.players.filter((p) => p.id !== leaver.playerId);
    const seatRows = (seats ?? []) as Array<SeatRow & { user_id?: unknown }>;
    const lastSeatedAt = seatRows
      .map((s) => s.created_at ?? null)
      .filter((t): t is string => !!t)
      .sort()
      .pop() ?? null;
    let accountCreatedAt: string | null = null;
    try {
      const { data } = await admin.auth.admin.getUserById(leaver.userId);
      accountCreatedAt = data?.user?.created_at ?? null;
    } catch {
      // Unread: the row says null rather than guessing.
    }
    const row = buildExitRow({
      kind,
      now,
      game,
      seats: state.players.length,
      botsOnly: others.length > 0 && others.every((p) => botIds.has(p.userId)),
      lastSeatedAt,
      seat: seatRows.find((s) => String(s.user_id) === leaver.userId) ?? null,
      moves: (moves ?? []) as SeatMove[],
      // No row is a settled "never finished one"; a failed read is unknown.
      gamesPlayed: statsError ? null : stats ? Number((stats as { games_played?: unknown }).games_played) || 0 : 0,
      accountCreatedAt,
    });
    await admin.from("online_exits").insert(row);
  } catch {
    // A missing table (migration not applied) or a blip: the leave already happened.
  }
}
