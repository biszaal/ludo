/**
 * Sending in-room chat through the store: what the text box is told, what
 * happens to a message the server never took, and when messages stop counting
 * as unread.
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
  subscribeGame: vi.fn(),
  unsubscribe: vi.fn(),
  sendChat: vi.fn(),
  TimeoutError: class TimeoutError extends Error {},
  RowGoneError: class RowGoneError extends Error {},
  isTimeout: () => false,
}));

import * as api from "../src/net/api";
import { useOnlineStore } from "../src/store/onlineStore";

const store = useOnlineStore;
let subs: api.GameSubscription;
const flush = () => vi.advanceTimersByTimeAsync(0);
const values = () => store.getState().chat.map((e) => e.value);

function seat(id: string, user_id: string, seat_index: number): api.LobbyPlayer {
  return { id, user_id, seat_index, color: seat_index ? "yellow" : "red", is_host: !seat_index, is_connected: true } as unknown as api.LobbyPlayer;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.mocked(api.getLobby).mockResolvedValue([seat("p1", "u1", 0), seat("p2", "u2", 1)]);
  vi.mocked(api.joinGame).mockResolvedValue({ gameId: "g1", roomCode: "ABCD", userId: "u1", myPlayerId: "p1" });
  vi.mocked(api.fetchGame).mockResolvedValue({ id: "g1", status: "waiting", state: null, state_version: 0 } as unknown as api.GameRow);
  vi.mocked(api.subscribeGame).mockImplementation((_id, handlers) => {
    subs = handlers;
    return {} as RealtimeChannel;
  });
  vi.mocked(api.sendChat).mockReset().mockResolvedValue(undefined);
  await store.getState().join("ABCD");
});

afterEach(() => {
  store.getState().leave();
  vi.useRealTimers();
});

describe("sendMessage", () => {
  it("shows the message at once and says it was taken", () => {
    expect(store.getState().sendMessage("  Nice move!  ")).toBe(true);
    expect(values()).toEqual(["Nice move!"]);
    expect(api.sendChat).toHaveBeenCalledWith("g1", "text", "Nice move!");
  });

  it("says no when nothing was sent, so the text box keeps the draft", () => {
    expect(store.getState().sendMessage("   ")).toBe(false);
    expect(store.getState().sendMessage("one")).toBe(true);
    // Inside the spam limit: dropped, and it must say so.
    expect(store.getState().sendMessage("two")).toBe(false);
    expect(values()).toEqual(["one"]);
  });

  it("marks a message the server never took", async () => {
    vi.mocked(api.sendChat).mockRejectedValueOnce(new Error("Message didn't send. Try again."));
    store.getState().sendMessage("hello");
    await flush();
    expect(store.getState().chat[0]).toMatchObject({ value: "hello", failed: true });
  });

  it("leaves a delivered message unmarked", async () => {
    store.getState().sendMessage("hello");
    await flush();
    expect(store.getState().chat[0]!.failed).toBeUndefined();
  });
});

describe("retryMessage", () => {
  it("sends a failed message again in place of the failed copy", async () => {
    vi.mocked(api.sendChat).mockRejectedValueOnce(new Error("offline"));
    store.getState().sendMessage("hello");
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    store.getState().retryMessage(store.getState().chat[0]!.id);
    await flush();
    expect(api.sendChat).toHaveBeenCalledTimes(2);
    expect(values()).toEqual(["hello"]);
    expect(store.getState().chat[0]!.failed).toBeUndefined();
  });

  it("keeps the failed copy if the retry was too soon to send", async () => {
    vi.mocked(api.sendChat).mockRejectedValueOnce(new Error("offline"));
    store.getState().sendMessage("hello");
    await flush();
    store.getState().retryMessage(store.getState().chat[0]!.id);
    expect(api.sendChat).toHaveBeenCalledTimes(1);
    expect(store.getState().chat[0]).toMatchObject({ value: "hello", failed: true });
  });

  it("does nothing to a message that did send", async () => {
    store.getState().sendMessage("hello");
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    store.getState().retryMessage(store.getState().chat[0]!.id);
    expect(api.sendChat).toHaveBeenCalledTimes(1);
  });
});

describe("setChatOpen", () => {
  const say = (value: string) => subs.onChat?.({ kind: "text", value, fromUserId: "u2" });

  it("clears the count on opening and keeps it clear until closing", () => {
    say("one");
    expect(store.getState().chatUnread).toBe(1);
    store.getState().setChatOpen(true);
    expect(store.getState().chatUnread).toBe(0);
    say("two");
    expect(store.getState().chatUnread).toBe(0);
    store.getState().setChatOpen(false);
    say("three");
    expect(store.getState().chatUnread).toBe(1);
  });

  it("does not carry an open chat into the next room", () => {
    store.getState().setChatOpen(true);
    store.getState().leave();
    expect(store.getState().chatOpen).toBe(false);
  });
});
