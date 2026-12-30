/**
 * The database answers a refused write with an `error`, not with a throw. Each of these has
 * to pass it on: the page puts the row back and says so only if it hears about it. And a
 * list that could not be read is not an empty list, or a bad connection would clear the
 * table of friends.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

let answer: { data: unknown; error: { message: string } | null };

function fakeClient() {
  const query: Record<string, unknown> = { then: (resolve: (r: unknown) => void) => Promise.resolve(answer).then(resolve) };
  for (const step of ["select", "order", "update", "delete", "insert", "eq"]) query[step] = () => query;
  return { from: () => query };
}

vi.mock("../src/lib/supabase", () => ({ getSupabase: () => fakeClient() }));
vi.mock("../src/net/api", () => ({ announceOnlineOp: vi.fn(), ensureSignedIn: async () => "me", inviteToRoomOp: vi.fn() }));

import { acceptFriendRequest, blockUser, listFriendships, removeFriendship } from "../src/net/friends";

const actions: [string, () => Promise<unknown>][] = [
  ["accepting", () => acceptFriendRequest("1")],
  ["removing", () => removeFriendship("1")],
  ["blocking", () => blockUser("u1")],
];

beforeEach(() => {
  answer = { data: null, error: null };
});

describe("a write the server refuses", () => {
  it.each(actions)("%s says so, in words for the player", async (_, act) => {
    answer = { data: null, error: { message: "permission denied for table friendships" } };
    await expect(act()).rejects.toThrow("That didn't work. Try again.");
  });

  it.each(actions)("%s is quiet when it worked", async (_, act) => {
    await expect(act()).resolves.toBeUndefined();
  });
});

describe("the list of friends", () => {
  it("fails when it can't be read", async () => {
    answer = { data: null, error: { message: "Network request failed" } };
    await expect(listFriendships()).rejects.toThrow();
  });

  it("is empty when there is nobody", async () => {
    answer = { data: [], error: null };
    await expect(listFriendships()).resolves.toEqual([]);
  });
});
