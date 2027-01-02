/**
 * An invite on screen follows the one on the server.
 *
 * The app only ever heard invites arrive. One whose room had closed stayed on
 * screen until it was tapped, and an app brought back the next day still showed
 * yesterday's. What runs here is the real friends store.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  server: [] as { id: string; from_user_id: string; to_user_id: string; room_code: string; stake: number; created_at: string }[],
  offline: false,
  appState: null as null | ((next: string) => void),
  join: vi.fn(async () => {}),
  sound: vi.fn(),
}));

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: (_: string, on: (next: string) => void) => ((h.appState = on), { remove() {} }) },
}));
vi.mock("../src/net/api", () => ({
  ensureSignedIn: vi.fn(async () => "me"),
  getMyFriendCode: vi.fn(async () => null),
  getPlayerStats: vi.fn(async () => []),
  getProfiles: vi.fn(async () => []),
  getRecentPlayers: vi.fn(async () => []),
  requestFriend: vi.fn(async () => {}),
}));
vi.mock("../src/net/friends", () => ({
  listFriendships: vi.fn(async () => [{ id: "f1", requester_user_id: "me", addressee_user_id: "maya", status: "accepted", created_at: "" }]),
  listMyInvites: vi.fn(async () => {
    if (h.offline) throw new Error("offline");
    return h.server.map((i) => ({ ...i }));
  }),
  clearInvite: vi.fn(async (id: string) => void (h.server = h.server.filter((i) => i.id !== id))),
  subscribeFriendEvents: vi.fn(() => ({ unsubscribe: vi.fn() })),
}));
vi.mock("../src/store/onlineStore", () => ({ useOnlineStore: { getState: () => ({ join: h.join }) } }));
vi.mock("../src/store/navStore", () => ({ useNav: { getState: () => ({ push: vi.fn() }) } }));
vi.mock("../src/lib/sound", () => ({ playSound: h.sound }));

import { initFriends, useFriends } from "../src/store/friendsStore";
import { subscribeFriendEvents } from "../src/net/friends";

const invite = (id: string, room_code = "ABCD", from_user_id = "maya") => ({ id, from_user_id, to_user_id: "me", room_code, stake: 0, created_at: "" });
const shown = () => useFriends.getState().invites.map((i) => i.id);
const settle = () => new Promise((r) => setTimeout(r, 0));
const events = () => vi.mocked(subscribeFriendEvents).mock.lastCall![1];

let stop = () => {};
beforeEach(async () => {
  stop();
  h.offline = false;
  h.server = [invite("new"), invite("old", "WXYZ")];
  useFriends.setState({ ready: false, userId: null, invites: [] });
  stop = initFriends();
  await settle();
  await settle();
  h.sound.mockClear();
});

describe("room invites", () => {
  it("leave the screen the moment the server takes them back", () => {
    expect(shown()).toEqual(["new", "old"]);
    events().onInviteGone("new");
    expect(shown()).toEqual(["old"]);
    events().onInviteGone("never-here");
    expect(shown()).toEqual(["old"]);
  });

  it("are not kept while the app is away, and are asked for again on coming back", async () => {
    h.appState!("background");
    expect(shown()).toEqual([]);
    h.server = [invite("fresh")];
    h.appState!("active");
    await settle();
    expect(shown()).toEqual(["fresh"]);
    // Seen on opening, not arriving: no sound.
    expect(h.sound).not.toHaveBeenCalled();
  });

  it("stay through a glance at the notification shade", () => {
    h.appState!("inactive");
    expect(shown()).toEqual(["new", "old"]);
  });

  it("stay, and so do the friends, when the list cannot be read", async () => {
    h.offline = true;
    await useFriends.getState().refresh();
    expect(shown()).toEqual(["new", "old"]);
    expect(useFriends.getState().friendships.map((f) => f.id)).toEqual(["f1"]);
    expect(useFriends.getState().failed).toBe(false);
  });

  it("to the same room all go when one is accepted", async () => {
    h.server = [invite("a"), invite("b", "ABCD", "arjun"), invite("c", "WXYZ")];
    await useFriends.getState().refresh();
    await useFriends.getState().acceptInvite(useFriends.getState().invites[0]!);
    expect(h.join).toHaveBeenCalledWith("ABCD");
    expect(shown()).toEqual(["c"]);
  });
});
