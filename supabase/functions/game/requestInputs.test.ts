/**
 * Values that come straight out of a request body.
 *
 *   npm run test:edge
 */

import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { insertGameWithCode, type SupabaseClient } from "./lib.ts";
import { opJoin } from "./room.ts";
import { opFriendRequest, opRoomInvite } from "./social.ts";

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const FRIEND = "bbbbbbbb-0000-4000-8000-000000000002";

const error = async (res: Response) => ((await res.json()) as { error?: string }).error;

/** Answers every query with `reply(table)`, and records which tables were asked. */
function stub(reply: (table: string, verb: string) => unknown) {
  const asked: string[] = [];
  const client = {
    rpc: (name: string) => {
      asked.push(`rpc:${name}`);
      return Promise.resolve({ data: name === "rate_limit_hit", error: null });
    },
    from: (table: string) => {
      let verb = "select";
      const query: Record<string, unknown> = new Proxy({}, {
        get: (_t, key: string) => {
          if (key === "then") return (done: (r: unknown) => unknown) => Promise.resolve(reply(table, verb)).then(done);
          return () => {
            if (["insert", "update", "upsert", "delete"].includes(key)) verb = key;
            return query;
          };
        },
      });
      asked.push(table);
      return query;
    },
  } as unknown as SupabaseClient;
  return { client, asked };
}

Deno.test("a friend id that is not an id never reaches a query filter", async () => {
  // It is written into a PostgREST .or() string, where a comma or a bracket is syntax.
  const attempts = ["", "x", `${FRIEND},status.eq.accepted`, `${FRIEND})`, "undefined", ME];
  for (const id of attempts) {
    const invite = stub(() => ({ data: null, error: null }));
    assertEquals(await error(await opRoomInvite(invite.client, ME, id, "ABCD", 0)), "That isn't a valid player.");
    assertEquals(invite.asked, []);

    const request = stub(() => ({ data: null, error: null }));
    assertEquals(await error(await opFriendRequest(request.client, ME, id)), "That isn't a valid player.");
    assertEquals(request.asked.filter((t) => t.startsWith("rpc:")), []);
  }
});

Deno.test("a failed join says so without quoting the database", async () => {
  const { client } = stub((table, verb) => {
    if (table === "games") return { data: { id: "g1", status: "waiting", stake: 0, mode: "classic", is_quick: false, host_user_id: FRIEND }, error: null };
    if (verb === "insert") return { data: null, error: { message: 'duplicate key value violates unique constraint "players_game_id_seat_key"' } };
    return { data: [], error: null };
  });
  assertEquals(await error(await opJoin(client, ME, "ABCD", null)), "Could not join.");
});

Deno.test("room codes do not come from Math.random", async () => {
  const { client } = stub(() => ({ data: { id: "g1" }, error: null }));
  const real = Math.random;
  Math.random = () => 0;
  try {
    const codes = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const room = await insertGameWithCode(client, {}, "test");
      if ("error" in room) throw new Error(room.error);
      assertMatch(room.roomCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
      codes.add(room.roomCode);
    }
    assertEquals(codes.size > 1, true, "a predictable Math.random must not predict the code");
  } finally {
    Math.random = real;
  }
});
