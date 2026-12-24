/**
 * Deno tests for the online_exits row (exits.ts, 0099).
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildExitRow, recordOnlineExit, type ExitInputs } from "./exits.ts";
// @deno-types="../_shared/engine/index.d.ts"
import { createGame } from "../_shared/engine/index.js";
import type { SupabaseClient } from "./lib.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

// Ten minutes ago, not a fixed date: recordOnlineExit reads the real clock, and
// an account only counts as new for a day.
const T0 = Date.now() - 10 * 60_000;
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

function inputs(over: Partial<ExitInputs> = {}): ExitInputs {
  return {
    kind: "auto-leave",
    now: T0 + 376_000,
    game: { created_at: at(0), is_quick: true, mode: "classic" },
    seats: 2,
    botsOnly: true,
    lastSeatedAt: at(8),
    seat: { created_at: at(0), board_seen_at: at(10), first_away_at: at(62), away_count: 1, app_version: "1.3.6" },
    moves: [],
    gamesPlayed: 0,
    accountCreatedAt: at(-600),
    ...over,
  };
}

Deno.test("a first-game exit after a few own turns: counts, six and timings from the search start", () => {
  // The shape of game a1ce5b30 (23 Dec): one roll, a six, two moves, then autopilot.
  const row = buildExitRow(inputs({
    moves: [
      { action: { action: "pass", dice: 2 }, created_at: at(13) },
      { action: { action: "move", dice: 6 }, created_at: at(50) },
      { action: { action: "move", dice: 2 }, created_at: at(56) },
      { action: { action: "move", dice: 2 }, created_at: at(61) },
      { action: { action: "bot-roll", dice: 4 }, created_at: at(136) },
      { action: { action: "bot-move", dice: 4 }, created_at: at(137) },
      { action: { action: "auto-leave" }, created_at: at(376) },
    ],
  }));
  assertEquals(row.kind, "auto-leave");
  assertEquals(row.own_actions, 4);
  assertEquals(row.own_moves, 3);
  assertEquals(row.got_six, true);
  assertEquals(row.first_action_ms, 13_000);
  assertEquals(row.last_action_ms, 61_000);
  assertEquals(row.game_ms, 376_000);
  assertEquals(row.start_ms, 8_000);
  assertEquals(row.board_ms, 10_000);
  assertEquals(row.away_ms, 62_000);
  assertEquals(row.away_count, 1);
  assertEquals(row.first_online, true);
  assertEquals(row.new_account, true);
  assertEquals(row.bots_only, true);
  assertEquals(row.app_version, "1.3.6");
});

Deno.test("never acted, never saw the board: nulls, not zeros", () => {
  const row = buildExitRow(inputs({ seat: { created_at: at(0), away_count: 0 }, moves: [] }));
  assertEquals(row.own_actions, 0);
  assertEquals(row.got_six, false);
  assertEquals(row.first_action_ms, null);
  assertEquals(row.board_ms, null);
  assertEquals(row.away_ms, null);
});

Deno.test("autopilot's sixes are not the player's", () => {
  const row = buildExitRow(inputs({ moves: [{ action: { action: "bot-roll", dice: 6 }, created_at: at(90) }] }));
  assertEquals(row.own_actions, 0);
  assertEquals(row.got_six, false);
});

Deno.test("unknowns stay unknown: unread stats and account age are null, an old account is not new", () => {
  assertEquals(buildExitRow(inputs({ gamesPlayed: null, accountCreatedAt: null })).first_online, null);
  assertEquals(buildExitRow(inputs({ gamesPlayed: null, accountCreatedAt: null })).new_account, null);
  assertEquals(buildExitRow(inputs({ gamesPlayed: 3, accountCreatedAt: at(-3 * 86_400) })).new_account, false);
  assertEquals(buildExitRow(inputs({ gamesPlayed: 3 })).first_online, false);
});

Deno.test("a seat row from before 0099 (no marks) still makes a row", () => {
  const row = buildExitRow(inputs({ seat: { created_at: at(0), app_version: "1.3.5" } }));
  assertEquals(row.board_ms, null);
  assertEquals(row.away_count, 0);
  assertEquals(row.app_version, "1.3.5");
});

// --- recordOnlineExit -------------------------------------------------------

const GAME = "11111111-2222-3333-4444-555555555555";
const HUMAN = "aaaaaaaa-0000-0000-0000-000000000001";
const BOT = "bbbbbbbb-0000-0000-0000-000000000002";

function fakeAdmin(opts: { insertThrows?: boolean; tables?: Record<string, unknown> } = {}) {
  const inserted: Record<string, unknown>[] = [];
  const tables: Record<string, unknown> = {
    games: { created_at: at(0), is_quick: true, mode: "classic" },
    game_bots: [{ user_id: BOT }],
    players: [{ user_id: HUMAN, created_at: at(0), board_seen_at: at(9) }, { user_id: BOT, created_at: at(7) }],
    moves: [{ action: { action: "pass", dice: 3 }, created_at: at(20) }],
    player_stats: null,
    ...opts.tables,
  };
  const chain = (table: string): Any => {
    const n: Any = {
      select: () => n,
      eq: () => n,
      maybeSingle: () => Promise.resolve({ data: tables[table], error: null }),
      then: (res: Any, rej: Any) => Promise.resolve({ data: tables[table], error: null }).then(res, rej),
    };
    return n;
  };
  const admin = {
    from: (table: string) => ({
      ...chain(table),
      insert: (row: Record<string, unknown>) => {
        if (opts.insertThrows) throw new Error("relation online_exits does not exist");
        inserted.push(row);
        return Promise.resolve({ data: null, error: null });
      },
    }),
    auth: { admin: { getUserById: () => Promise.resolve({ data: { user: { created_at: at(-60) } } }) } },
  } as unknown as SupabaseClient;
  return { admin, inserted };
}

function twoSeatState() {
  return createGame([{ id: "p-human", userId: HUMAN }, { id: "p-bot", userId: BOT }]);
}

Deno.test("recordOnlineExit writes one row for a human leaving a bot table", async () => {
  const { admin, inserted } = fakeAdmin();
  await recordOnlineExit(admin, GAME, twoSeatState(), { playerId: "p-human", userId: HUMAN }, "leave");
  assertEquals(inserted.length, 1);
  assertEquals(inserted[0].kind, "leave");
  assertEquals(inserted[0].bots_only, true);
  assertEquals(inserted[0].first_online, true); // no player_stats row: never finished one
  assertEquals(inserted[0].new_account, true);
  assertEquals(inserted[0].start_ms, 7_000);
  assertEquals(inserted[0].board_ms, 9_000);
  assertEquals(inserted[0].own_actions, 1);
});

Deno.test("recordOnlineExit never writes for a computer player", async () => {
  const { admin, inserted } = fakeAdmin();
  await recordOnlineExit(admin, GAME, twoSeatState(), { playerId: "p-bot", userId: BOT }, "auto-leave");
  assertEquals(inserted.length, 0);
});

Deno.test("recordOnlineExit swallows a missing table", async () => {
  const { admin } = fakeAdmin({ insertThrows: true });
  await recordOnlineExit(admin, GAME, twoSeatState(), { playerId: "p-human", userId: HUMAN }, "leave");
});
