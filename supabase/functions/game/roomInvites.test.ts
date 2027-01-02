/**
 * An invite to a friend room lasts as long as the room can be joined.
 *
 * It used to be a row nothing removed but the invited player's own tap, and
 * "Close room" closed nothing: the room went on waiting without its host for two
 * hours, with the guests in it, while the app said they had been sent home.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { SupabaseClient } from "./lib.ts";
import { opJoin, opLeave, opStart } from "./room.ts";
import { opRoomInvite } from "./social.ts";

const GAME = "22222222-2222-4222-8222-222222222225";
const user = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const [HOST, GUEST, FRIEND, OTHER] = [1, 2, 3, 4].map(user) as [string, string, string, string];

type Row = Record<string, unknown>;

/** The tables these ops touch, in memory. `players` rows carry their game as
 *  `games.<column>` too, for the joined filters a real read would use. */
function room(over: Row = {}) {
  const game: Row = { id: GAME, room_code: "ABCD", status: "waiting", stake: 0, mode: "classic", is_quick: false, host_user_id: HOST, has_bots: false, state: null, state_version: 0, ...over };
  const tables: Record<string, Row[]> = {
    games: [game],
    players: [HOST, GUEST].map((user_id, seat) => ({ id: `row-${user_id}`, game_id: GAME, user_id, seat, is_connected: true })),
    friendships: [{ id: "f1", status: "accepted" }],
    room_invites: [],
  };
  const invite = (to: string, code = "ABCD") => void tables.room_invites!.push({ from_user_id: HOST, to_user_id: to, room_code: code });
  const value = (r: Row, key: string) => key.startsWith("games.") ? tables.games!.find((g) => g.id === r.game_id)?.[key.slice(6)] : r[key];

  const admin = {
    rpc: (name: string) => Promise.resolve({ data: name === "rate_limit_hit" ? true : name === "is_blocked" ? false : null, error: null }),
    from: (table: string) => {
      let verb = "select";
      let payload: Row = {};
      let single = false;
      const filters: [string, unknown][] = [];
      const query: Record<string, unknown> = {
        eq: (k: string, v: unknown) => (filters.push([k, v]), query),
        then: (done: (r: unknown) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve().then(() => {
            const all = tables[table] ?? [];
            if (verb === "insert") {
              const row = { id: `row-${payload.user_id ?? all.length}`, ...payload };
              all.push(row);
              return { data: single ? row : [row], error: null };
            }
            const hit = all.filter((r) => filters.every(([k, v]) => value(r, k) === v));
            if (verb === "delete") {
              tables[table] = all.filter((r) => !hit.includes(r));
              // Seats go with their room (0001).
              if (table === "games") tables.players = tables.players!.filter((p) => !hit.some((g) => g.id === p.game_id));
            }
            if (verb === "update") hit.forEach((r) => Object.assign(r, payload));
            return { data: single ? hit[0] ?? null : hit, error: null, count: hit.length };
          }).then(done, fail),
      };
      for (const pass of ["select", "order", "in", "limit", "neq", "not", "or", "is"]) query[pass] = () => query;
      for (const one of ["single", "maybeSingle"]) query[one] = () => ((single = true), query);
      for (const write of ["insert", "update", "delete", "upsert"]) query[write] = (row: Row = {}) => ((verb = write), (payload = row), query);
      return query;
    },
  } as unknown as SupabaseClient;
  return { admin, tables, invite, invited: () => tables.room_invites!.map((i) => `${i.to_user_id === FRIEND ? "friend" : "other"} ${i.room_code}`) };
}

const read = async (res: Response) => (await res.json()) as Row;
const settle = () => new Promise((r) => setTimeout(r, 0));
const quiet = { sanitizeOps: false, sanitizeResources: false };

Deno.test("closing the room closes it, for the guests and for everyone invited", quiet, async () => {
  const r = room();
  r.invite(FRIEND);
  r.invite(OTHER, "WXYZ");
  assertEquals(await read(await opLeave(r.admin, HOST, GAME)), { ok: true });
  await settle();
  assertEquals([r.tables.games!.length, r.tables.players!.length], [0, 0]);
  assertEquals(r.invited(), ["other WXYZ"]);
});

Deno.test("a guest leaving closes nothing", quiet, async () => {
  const r = room();
  r.invite(FRIEND);
  await opLeave(r.admin, GUEST, GAME);
  await settle();
  assertEquals(r.tables.players!.map((p) => p.user_id), [HOST]);
  assertEquals(r.invited(), ["friend ABCD"]);
});

Deno.test("starting the game takes its invites back", quiet, async () => {
  const r = room();
  r.invite(FRIEND);
  r.invite(OTHER, "WXYZ");
  await opStart(r.admin, HOST, GAME, false).catch(() => {});
  await settle();
  assertEquals(r.invited(), ["other WXYZ"]);
});

Deno.test("sitting down uses up every invite to that room, whoever sent it", quiet, async () => {
  const r = room();
  r.invite(FRIEND);
  r.invite(FRIEND);
  r.invite(FRIEND, "WXYZ");
  r.invite(OTHER);
  assertEquals((await read(await opJoin(r.admin, FRIEND, "abcd", "1.3.6"))).error, undefined);
  await settle();
  assertEquals(r.invited(), ["friend WXYZ", "other ABCD"]);
});

Deno.test("asking the same friend again leaves one invite, not two", quiet, async () => {
  const r = room();
  for (const from of [HOST, GUEST]) assertEquals(await read(await opRoomInvite(r.admin, from, FRIEND, "abcd", 0)), { ok: true });
  assertEquals(r.invited(), ["friend ABCD"]);
});

Deno.test("nobody is invited to a room that has started, closed, or is not the sender's", quiet, async () => {
  const closed = { error: "That room is no longer open." };
  for (const over of [{ status: "active" }, { status: "finished" }, { room_code: "WXYZ" }, { is_quick: true }]) {
    const r = room(over);
    assertEquals(await read(await opRoomInvite(r.admin, HOST, FRIEND, "ABCD", 0)), closed, JSON.stringify(over));
    assertEquals(r.invited(), []);
  }
  const r = room();
  assertEquals(await read(await opRoomInvite(r.admin, OTHER, FRIEND, "ABCD", 0)), closed);
});
