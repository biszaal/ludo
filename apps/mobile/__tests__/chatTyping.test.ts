/**
 * The three dots beside somebody who is typing: when the app says that this
 * player is, and when the dots of the others start and stop.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RealtimeChannel } from "@supabase/supabase-js";

vi.mock("../src/net/api", () => ({
  joinGame: vi.fn(),
  warmUp: vi.fn(),
  getLobby: vi.fn(),
  lobbyEqual: () => false,
  fetchGame: vi.fn(),
  getProfiles: vi.fn().mockResolvedValue([]),
  upsertMyProfile: vi.fn().mockResolvedValue(null),
  setConnected: vi.fn().mockResolvedValue(undefined),
  leaveAction: vi.fn().mockResolvedValue(undefined),
  reportPlayer: vi.fn().mockResolvedValue(undefined),
  subscribeGame: vi.fn(),
  unsubscribe: vi.fn(),
  sendChat: vi.fn(),
  sendTyping: vi.fn(),
  TimeoutError: class TimeoutError extends Error {},
  RowGoneError: class RowGoneError extends Error {},
  isTimeout: () => false,
}));

import * as api from "../src/net/api";
import { useOnlineStore } from "../src/store/onlineStore";

const store = useOnlineStore;
let subs: api.GameSubscription;
const typing = () => store.getState().typing;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

const seat = (id: string, user_id: string, at: number, is_bot = false): api.LobbyPlayer =>
  ({ id, user_id, seat: at, color: at ? "yellow" : "red", is_host: !at, is_connected: true, is_bot }) as unknown as api.LobbyPlayer;
const ME = seat("p1", "u1", 0);
const MAYA = seat("p2", "u2", 1);
const ARJUN = seat("p3", "u3", 2);

async function sit(lobby: api.LobbyPlayer[]): Promise<void> {
  vi.mocked(api.getLobby).mockResolvedValue(lobby);
  await store.getState().join("ABCD");
}

beforeEach(async () => {
  vi.useFakeTimers();
  // A block lasts longer than a room, and so longer than a test.
  store.setState({ mutedUserIds: [] });
  vi.mocked(api.joinGame).mockResolvedValue({ gameId: "g1", roomCode: "ABCD", userId: "u1", myPlayerId: "p1" });
  vi.mocked(api.fetchGame).mockResolvedValue({ id: "g1", status: "waiting", state: null, state_version: 0 } as unknown as api.GameRow);
  vi.mocked(api.subscribeGame).mockImplementation((_id, handlers) => {
    subs = handlers;
    return {} as RealtimeChannel;
  });
  vi.mocked(api.sendChat).mockReset().mockResolvedValue(undefined);
  vi.mocked(api.sendTyping).mockReset().mockResolvedValue(undefined);
  await sit([ME, MAYA, ARJUN]);
});

afterEach(() => {
  store.getState().leave();
  vi.useRealTimers();
});

describe("saying that you are typing", () => {
  it("goes out with the first letter, and then at most once in four seconds", async () => {
    store.getState().sayTyping();
    expect(api.sendTyping).toHaveBeenCalledExactlyOnceWith("g1");
    await pass(3_900);
    store.getState().sayTyping();
    expect(api.sendTyping).toHaveBeenCalledTimes(1);
    await pass(200);
    store.getState().sayTyping();
    expect(api.sendTyping).toHaveBeenCalledTimes(2);
  });

  it("is kept to yourself when there is nobody to see it", async () => {
    store.getState().leave();
    await sit([ME]);
    store.getState().sayTyping();
    store.getState().leave();
    await sit([ME, seat("p4", "b1", 1, true)]);
    store.getState().sayTyping();
    store.getState().leave();
    store.getState().sayTyping();
    expect(api.sendTyping).not.toHaveBeenCalled();
  });

  it("never comes from a quick text or an emoji", () => {
    store.getState().sendMessage("Hi!");
    store.getState().sendReaction("laugh");
    expect(api.sendTyping).not.toHaveBeenCalled();
  });

  it("waits a moment after a message, so that it cannot overtake it, and then does not wait four seconds", async () => {
    store.getState().sayTyping();
    await pass(1_000);
    store.getState().sendMessage("hello");
    store.getState().sayTyping();
    expect(api.sendTyping).toHaveBeenCalledTimes(1);
    await pass(1_600);
    store.getState().sayTyping();
    expect(api.sendTyping).toHaveBeenCalledTimes(2);
  });

  it("fails without a word", async () => {
    vi.mocked(api.sendTyping).mockRejectedValueOnce(new Error("offline"));
    store.getState().sayTyping();
    await pass(0);
    expect(store.getState().error).toBeNull();
    expect(store.getState().chat).toEqual([]);
  });
});

describe("the dots of the others", () => {
  const hears = (fromUserId: unknown) => subs.onTyping?.({ fromUserId } as api.TypingPayload);

  it("show for six seconds, and longer while more news comes", async () => {
    hears("u2");
    hears("u3");
    expect(typing()).toEqual(["u2", "u3"]);
    await pass(4_000);
    hears("u2");
    await pass(2_100);
    expect(typing()).toEqual(["u2"]);
    await pass(4_000);
    expect(typing()).toEqual([]);
  });

  it("do not draw the screen again for news that changes nothing", () => {
    hears("u2");
    const before = typing();
    hears("u2");
    expect(typing()).toBe(before);
  });

  it("make way for the message, and do not come back with news that was late", async () => {
    hears("u2");
    subs.onChat?.({ kind: "text", value: "Hi", fromUserId: "u2" });
    expect(typing()).toEqual([]);
    await pass(300);
    hears("u2");
    expect(typing()).toEqual([]);
    await pass(1_000);
    hears("u2");
    expect(typing()).toEqual(["u2"]);
  });

  it("stay through an emoji: the message is still being written", () => {
    hears("u2");
    subs.onChat?.({ kind: "reaction", value: "laugh", fromUserId: "u2" });
    expect(typing()).toEqual(["u2"]);
  });

  it("go when that player leaves or is blocked, and never show for somebody blocked", async () => {
    hears("u2");
    hears("u3");
    subs.onLobby({ type: "gone", id: "p3" });
    expect(typing()).toEqual(["u2"]);
    await store.getState().reportPlayer("u2", "rude");
    expect(typing()).toEqual([]);
    hears("u2");
    expect(typing()).toEqual([]);
  });

  it("only show for people at the table, and never for the player themselves", () => {
    for (const from of ["u1", "stranger", "", null, 7, undefined]) hears(from);
    subs.onTyping?.(null as unknown as api.TypingPayload);
    expect(typing()).toEqual([]);
  });

  it("do not follow into another room", async () => {
    hears("u2");
    store.getState().leave();
    expect(typing()).toEqual([]);
    await sit([ME, MAYA]);
    expect(typing()).toEqual([]);
    hears("u2");
    await pass(5_000);
    // The timer of the first room must not put out the dots of this one.
    expect(typing()).toEqual(["u2"]);
  });
});
