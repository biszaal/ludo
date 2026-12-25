/**
 * Seats in a friend room, once people start leaving it.
 *
 * A guest who leaves takes their row with them and nobody else is renumbered, so
 * a waiting room can have seats 0 and 2 taken and 1 empty. Joining used to pick
 * "how many are here" as the next seat, which in that room is the taken one: the
 * insert failed and the friend could not get in until someone else left. Filling
 * the room with bots assumed the same thing and came up a player short.
 *
 * Runs the real ops against a small in-memory room that refuses what the
 * database refuses: one row per seat, per colour and per user in a game (0001),
 * and no seat in a room that has started (0077).
 *
 *   npm run test:edge
 */

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { SupabaseClient } from "./lib.ts";
// @deno-types="../_shared/engine/index.d.ts"
import { type GameState, seatColor, seatColors } from "../_shared/engine/index.js";
import { opJoin, opLeave, opStart } from "./room.ts";

const GAME = "22222222-2222-4222-8222-222222222225";
const HOST = "aaaaaaaa-0000-4000-8000-000000000000";
const user = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const REFUSED = "That code isn't open. Check it and try again.";

type Row = Record<string, unknown>;

interface Room {
  admin: SupabaseClient;
  game: Row;
  players: Row[];
  /** Runs once, just before the next seat is written: whoever got there first. */
  beforeInsert: (() => void) | null;
  /** The same, just before the next seat is changed. */
  beforeUpdate: (() => void) | null;
  /** Seat writes attempted. */
  inserts: number;
  updates: number;
  /** When set, every seat write fails with this instead. */
  failWith: { code?: string; message: string } | null;
  sit: (userId: string, seat: number) => void;
}

function room(seats: Record<number, string>): Room {
  const self: Room = {
    admin: null as unknown as SupabaseClient,
    game: { id: GAME, room_code: "ABCD", status: "waiting", stake: 0, mode: "classic", is_quick: false, host_user_id: HOST, has_bots: false, state: null, state_version: 0 },
    players: [],
    beforeInsert: null,
    beforeUpdate: null,
    inserts: 0,
    updates: 0,
    failWith: null,
    sit: (userId, seat) => void self.players.push({ id: `row-${userId}`, game_id: GAME, user_id: userId, seat, color: seatColor(seat, GAME), is_connected: true }),
  };
  for (const [seat, id] of Object.entries(seats)) self.sit(id, Number(seat));

  const clash = (row: Row, except?: Row) =>
    self.players.find((p) => p !== except && (p.seat === row.seat || p.color === row.color || p.user_id === row.user_id));
  const duplicate = { code: "23505", message: 'duplicate key value violates unique constraint "players_game_id_seat_key"' };

  function run(table: string, verb: string, payload: Row, filters: [string, unknown][]) {
    const match = (r: Row) => filters.every(([k, v]) => r[k] === v);
    if (table === "games") {
      if (!match(self.game)) return { data: [], error: null };
      if (verb === "update") Object.assign(self.game, payload);
      return { data: [self.game], error: null };
    }
    if (table !== "players") return { data: [], error: null };
    if (verb === "insert") {
      self.inserts++;
      const first = self.beforeInsert;
      self.beforeInsert = null;
      first?.();
      if (self.failWith) return { data: null, error: self.failWith };
      if (self.game.status !== "waiting") return { data: null, error: { code: "P0001", message: "That room is no longer open." } };
      if (clash(payload)) return { data: null, error: duplicate };
      const row = { id: `row-${payload.user_id}`, ...payload };
      self.players.push(row);
      return { data: [row], error: null };
    }
    if (verb === "update") {
      self.updates++;
      const first = self.beforeUpdate;
      self.beforeUpdate = null;
      first?.();
    }
    const rows = self.players.filter(match).sort((a, b) => Number(a.seat) - Number(b.seat));
    if (verb === "update") {
      for (const r of rows) {
        const next = { ...r, ...payload };
        if (clash(next, r)) return { data: null, error: duplicate };
        Object.assign(r, payload);
      }
    }
    if (verb === "delete") self.players = self.players.filter((p) => !rows.includes(p));
    // A copy, like a real read: what happens next must not change what was read.
    return { data: rows.map((r) => ({ ...r })), error: null, count: rows.length };
  }

  let bots = 0;
  self.admin = {
    rpc: (name: string) =>
      Promise.resolve({
        data: name === "rate_limit_hit" ? true : name === "claim_visible_bot_identity" ? `bbbbbbbb-0000-4000-8000-00000000000${++bots}` : null,
        error: null,
      }),
    from: (table: string) => {
      let verb = "select";
      let payload: Row = {};
      let single = false;
      const filters: [string, unknown][] = [];
      const query: Record<string, unknown> = {
        eq: (k: string, v: unknown) => (filters.push([k, v]), query),
        then: (done: (r: unknown) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve().then(() => {
            const r = run(table, verb, payload, filters);
            return single ? { ...r, data: r.data?.[0] ?? null } : r;
          }).then(done, fail),
      };
      for (const pass of ["select", "order", "in", "limit", "neq", "not", "or", "is"]) query[pass] = () => query;
      for (const one of ["single", "maybeSingle"]) query[one] = () => ((single = true), query);
      for (const write of ["insert", "update", "delete", "upsert"]) {
        query[write] = (row: Row = {}) => ((verb = write), (payload = row), query);
      }
      return query;
    },
  } as unknown as SupabaseClient;
  return self;
}

const read = async (res: Response) => (await res.json()) as Record<string, unknown>;
const join = async (r: Room, id: string) => await read(await opJoin(r.admin, id, "abcd", "1.3.5"));
const seatOf = (r: Room, id: string) => r.players.find((p) => p.user_id === id)?.seat;
const quiet = { sanitizeOps: false, sanitizeResources: false };

Deno.test("a friend can join after an earlier guest has left", async () => {
  // The report: three in the room, the middle one leaves, a fourth tries the code.
  const r = room({ 0: HOST, 1: user(1), 2: user(2) });
  await opLeave(r.admin, user(1), GAME);
  assertEquals(r.players.map((p) => p.seat), [0, 2]);

  const res = await join(r, user(3));
  assertEquals(res.error, undefined);
  assertEquals(res.playerId, `row-${user(3)}`);
  assertEquals(seatOf(r, user(3)), 1);
});

Deno.test("whatever seats are taken, the next friend gets the lowest free one and its colour", async () => {
  for (const taken of [[0], [0, 1], [0, 2], [0, 3], [0, 1, 2], [0, 1, 3], [0, 2, 3]]) {
    const r = room(Object.fromEntries(taken.map((s, i) => [s, i === 0 ? HOST : user(i)])));
    assertEquals((await join(r, user(9))).error, undefined, `seats ${taken} taken`);
    const seat = [0, 1, 2, 3].find((s) => !taken.includes(s))!;
    const mine = r.players.find((p) => p.user_id === user(9))!;
    assertEquals([mine.seat, mine.color], [seat, seatColor(seat, GAME)], `seats ${taken} taken`);
    assertEquals(r.inserts, 1);
  }
});

Deno.test("two friends joining at the same moment both get in", async () => {
  const r = room({ 0: HOST });
  r.beforeInsert = () => r.sit(user(1), 1);
  assertEquals((await join(r, user(2))).error, undefined);
  assertEquals([seatOf(r, user(1)), seatOf(r, user(2))], [1, 2]);
});

Deno.test("losing the race for the last seat reads like any full room", async () => {
  const r = room({ 0: HOST, 1: user(1), 2: user(2) });
  r.beforeInsert = () => r.sit(user(3), 3);
  assertEquals((await join(r, user(4))).error, REFUSED);
  assertEquals(r.players.length, 4);
});

Deno.test("a double tap on Join returns the seat the first tap got", async () => {
  const r = room({ 0: HOST });
  r.beforeInsert = () => r.sit(user(1), 1);
  assertEquals((await join(r, user(1))).playerId, `row-${user(1)}`);
  assertEquals(r.players.length, 2);
});

Deno.test("rejoining after closing the app marks the seat as back", async () => {
  // Reopening the app and typing the code again used to return the old seat still
  // marked away, and the cleanup (0101) would then free it under a player who is
  // sitting right there.
  const r = room({ 0: HOST, 1: user(1) });
  const mine = r.players.find((p) => p.user_id === user(1))!;
  mine.is_connected = false;
  assertEquals((await join(r, user(1))).playerId, `row-${user(1)}`);
  assertEquals(mine.is_connected, true);
  assertEquals([r.players.length, r.inserts], [2, 0]);

  // Already marked here: nothing to write.
  const updates = r.updates;
  assertEquals((await join(r, user(1))).playerId, `row-${user(1)}`);
  assertEquals(r.updates, updates);
});

Deno.test("rejoining just as the seat is freed gets a seat all the same", async () => {
  const r = room({ 0: HOST, 1: user(1) });
  r.players.find((p) => p.user_id === user(1))!.is_connected = false;
  r.beforeUpdate = () => void (r.players = r.players.filter((p) => p.user_id !== user(1)));
  assertEquals((await join(r, user(1))).error, undefined);
  assertEquals(seatOf(r, user(1)), 1);
});

Deno.test("a room that starts while someone is joining gives the usual refusal", async () => {
  const r = room({ 0: HOST, 1: user(1) });
  r.beforeInsert = () => void (r.game.status = "active");
  assertEquals((await join(r, user(2))).error, REFUSED);
  assertEquals(r.inserts, 1);
});

Deno.test("full and started rooms are still refused without a write", async () => {
  const full = room({ 0: HOST, 1: user(1), 2: user(2), 3: user(3) });
  assertEquals((await join(full, user(4))).error, REFUSED);
  const started = room({ 0: HOST, 1: user(1) });
  started.game.status = "active";
  assertEquals((await join(started, user(4))).error, REFUSED);
  assertEquals(full.inserts + started.inserts, 0);
});

Deno.test("any other database failure is not retried, and one that never clears gives up", async () => {
  const down = room({ 0: HOST });
  down.failWith = { code: "57014", message: "canceling statement due to statement timeout" };
  assertEquals((await join(down, user(1))).error, "Could not join.");
  assertEquals(down.inserts, 1);

  const stuck = room({ 0: HOST });
  stuck.failWith = { code: "23505", message: "duplicate key value" };
  assertEquals((await join(stuck, user(1))).error, "Could not join.");
  assert(stuck.inserts > 1 && stuck.inserts <= 5, `${stuck.inserts} attempts`);
});

Deno.test({ name: "filling with bots always makes four, with the colours the lobby showed", ...quiet, fn: async () => {
  for (const taken of [[0], [0, 1], [0, 2], [0, 3], [0, 1, 2], [0, 1, 3], [0, 2, 3]]) {
    const humans = taken.map((_, i) => (i === 0 ? HOST : user(i)));
    const r = room(Object.fromEntries(taken.map((s, i) => [s, humans[i]!])));
    const { state } = (await read(await opStart(r.admin, HOST, GAME, true))) as { state: GameState };

    assertEquals(state?.players.length, 4, `seats ${taken} taken`);
    assertEquals(r.players.filter((p) => p.is_bot).length, 4 - taken.length, `seats ${taken} taken`);
    // LobbyScreen's preview: two humans face each other, anyone else in order.
    const four = seatColors(4, GAME);
    const preview = humans.length === 2 ? [four[0], four[2]] : four.slice(0, humans.length);
    assertEquals(humans.map((h) => state.players.find((p) => p.userId === h)?.color), preview, `seats ${taken} taken`);
  }
} });

Deno.test({ name: "starting without bots works with a gap in the seats", ...quiet, fn: async () => {
  const r = room({ 0: HOST, 2: user(2), 3: user(3) });
  const { state } = (await read(await opStart(r.admin, HOST, GAME, false))) as { state: GameState };
  assertEquals(state.players.map((p) => [p.userId, p.color]), [HOST, user(2), user(3)].map((id, i) => [id, seatColors(3, GAME)[i]]));
} });
