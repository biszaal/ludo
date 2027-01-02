/**
 * Online store: the client must never end up with nothing scheduled.
 *
 * Every recovery path (autopilot step, stall-timeout call, resync) is armed
 * from an authoritative write landing. On the local player's own turn nobody
 * else is writing, so a request that fails there can leave the client with no
 * armed timer and no way back — the seat is theirs, the game waits on them, and
 * the UI is frozen. These tests pin the watchdog that breaks that deadlock.
 */

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { createGame, type GameState } from "@ludo/engine";
import type { RealtimeChannel } from "@supabase/supabase-js";

vi.mock("../src/net/api", () => ({
  createGame: vi.fn(),
  joinGame: vi.fn(),
  startGame: vi.fn(),
  // Self-contained counter: a vi.mock factory is hoisted, so it cannot close
  // over a module-level binding without tripping its TDZ.
  newActionId: (() => {
    let n = 0;
    return vi.fn(() => `act-${++n}`);
  })(),
  rollAction: vi.fn(),
  prepareRoll: vi.fn().mockResolvedValue(null),
  moveAction: vi.fn(),
  passAction: vi.fn(),
  timeoutAction: vi.fn(),
  rematchVote: vi.fn(),
  rematchClose: vi.fn(),
  leaveAction: vi.fn().mockResolvedValue(undefined),
  warmUp: vi.fn(),
  getLobby: vi.fn().mockResolvedValue([]),
  lobbyEqual: (a: unknown[], b: unknown[]) =>
    a.length === b.length && a.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i])),
  fetchGame: vi.fn(),
  getProfiles: vi.fn().mockResolvedValue([]),
  upsertMyProfile: vi.fn().mockResolvedValue(null),
  setConnected: vi.fn().mockResolvedValue(undefined),
  subscribeGame: vi.fn(),
  unsubscribe: vi.fn(),
  sendChat: vi.fn(),
  TimeoutError: class TimeoutError extends Error {},
  RowGoneError: class RowGoneError extends Error {
    override message = "This game is no longer available.";
  },
  isTimeout: (e: unknown) => e instanceof Error && e.name === "TimeoutError",
}));

import * as api from "../src/net/api";
import { TURN_SECONDS, useOnlineStore } from "../src/store/onlineStore";
import { useNav } from "../src/store/navStore";
import { useConfirm } from "../src/store/confirmStore";

const store = useOnlineStore;

const P1 = { id: "p1", userId: "u1", color: "red" as const };
const P2 = { id: "p2", userId: "u2", color: "yellow" as const };

/** p1's turn, awaiting-roll — the seat the whole table is waiting on. */
function myTurn(): GameState {
  return createGame([P1, P2], { gameId: "g1" });
}

function row(state: GameState, v: number): api.GameRow {
  return {
    id: "g1",
    room_code: "ABCD",
    host_user_id: "u2",
    status: "active",
    state,
    current_turn_player_id: state.currentTurnPlayerId,
    state_version: v,
  };
}

function timeoutError(): Error {
  const e = new Error("Still waiting on the server.");
  e.name = "TimeoutError";
  return e;
}

async function joinActiveGame(state: GameState, v = 1): Promise<void> {
  vi.mocked(api.joinGame).mockResolvedValue({
    gameId: "g1",
    roomCode: "ABCD",
    userId: "u1",
    myPlayerId: "p1",
  });
  vi.mocked(api.fetchGame).mockResolvedValue(row(state, v));
  vi.mocked(api.subscribeGame).mockImplementation(() => ({}) as RealtimeChannel);
  await store.getState().join("ABCD");
  expect(store.getState().state).toEqual(state);
}

afterEach(() => {
  store.getState().leave();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("stall recovery on the local player's own turn", () => {
  it("keeps trying after the roll AND the stall-timeout call both fail", async () => {
    vi.useFakeTimers();
    await joinActiveGame(myTurn());

    // The network is down: the roll, the resync and the stall-timeout backstop
    // all fail, so nothing can re-arm the clocks the way a landing state would.
    vi.mocked(api.rollAction).mockRejectedValue(timeoutError());
    vi.mocked(api.timeoutAction).mockRejectedValue(new Error("Network request failed"));
    vi.mocked(api.fetchGame).mockRejectedValue(new Error("Network request failed"));

    await store.getState().roll();

    // The one-shot stall timer fires (~TURN_SECONDS + grace) and also fails.
    await vi.advanceTimersByTimeAsync(40_000);
    expect(api.timeoutAction).toHaveBeenCalled();

    // Nothing else is writing to this game — it is our seat. If the client
    // armed nothing here, the table is deadlocked forever.
    vi.mocked(api.timeoutAction).mockClear();
    vi.mocked(api.fetchGame).mockClear();
    await vi.advanceTimersByTimeAsync(120_000);

    const retries =
      vi.mocked(api.timeoutAction).mock.calls.length +
      vi.mocked(api.fetchGame).mock.calls.length;
    expect(retries).toBeGreaterThan(0);
  });

  it("reconciles a roll whose request timed out", async () => {
    vi.useFakeTimers();
    await joinActiveGame(myTurn());
    vi.mocked(api.rollAction).mockRejectedValue(timeoutError());
    vi.mocked(api.fetchGame).mockClear();

    await store.getState().roll();
    // A move/pass timeout resyncs; a roll timeout must too — nothing else will
    // tell us whether the write landed.
    await vi.advanceTimersByTimeAsync(15_000);
    expect(api.fetchGame).toHaveBeenCalled();
  });
});

/**
 * A retry can overlap the very attempt it is replacing, so the server answers
 * the loser with `duplicate` and a row that may predate the winner's write by
 * milliseconds. Applied like an ordinary result it would undo the action — the
 * exact snap-back the retry exists to prevent, now caused by the fix.
 */
describe("an action the server has already applied", () => {
  it("leaves the moved pawn where the player put it", async () => {
    vi.useFakeTimers();
    const rolled = { ...myTurn(), phase: "awaiting-move" as const, diceValue: 6 };
    await joinActiveGame(rolled, 5);

    const moves = store.getState().validMoves;
    expect(moves.length).toBeGreaterThan(0);
    const tokenId = moves[0]!.tokenId;

    // The stale row the overlapping attempt read: the state from BEFORE the move.
    vi.mocked(api.moveAction).mockResolvedValue({ state: rolled, v: 5, duplicate: true });
    await store.getState().selectToken(tokenId);

    // The prediction is still on screen — the token did not walk back.
    expect(store.getState().state).not.toEqual(rolled);
    // And something is scheduled to reconcile it. Without this the client sits
    // on an unconfirmed prediction with nothing armed to ever settle it: the
    // version guard silently drops the stale row, and on our own seat nobody
    // else writes the game.
    vi.mocked(api.fetchGame).mockClear();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(api.fetchGame).toHaveBeenCalled();
  });

  it("keeps the die airborne instead of settling it on a stale row", async () => {
    vi.useFakeTimers();
    const start = myTurn();
    await joinActiveGame(start, 5);

    vi.mocked(api.rollAction).mockResolvedValue({ state: start, v: 5, duplicate: true });
    await store.getState().roll();

    // No number to show yet — the real one arrives with the winning write.
    expect(store.getState().lastRoll).toBeNull();
    // And it must not be left waiting forever on it.
    vi.mocked(api.fetchGame).mockClear();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(api.fetchGame).toHaveBeenCalled();
  });
});

describe("autopilot while an action of our own is in flight", () => {
  it("does not take the seat from a player whose roll is still travelling", async () => {
    vi.useFakeTimers();
    await joinActiveGame(myTurn());

    // A slow link: the call is retrying and has not answered yet.
    let settle: (v: api.TurnResult) => void = () => {};
    vi.mocked(api.rollAction).mockReturnValue(new Promise((resolve) => { settle = resolve; }));
    void store.getState().roll();

    // The idle clock runs out. The player is not idle — they rolled.
    await vi.advanceTimersByTimeAsync(TURN_SECONDS * 1000 + 1000);
    expect(store.getState().autoPilot).toBe(false);

    settle({ state: myTurn(), v: 2 });
    await vi.advanceTimersByTimeAsync(0);
  });
});

/**
 * The server frees a guest's seat in a waiting friend room once the app has been
 * away for a couple of minutes (0101). Coming back must put them straight back
 * in: from their side they only answered a message.
 */
describe("coming back to a waiting room after the seat was freed", () => {
  const seat = (id: string, userId: string, n: number): api.LobbyPlayer => ({
    id,
    user_id: userId,
    color: "red",
    seat: n,
    is_host: n === 0,
    is_connected: true,
    is_bot: false,
    rematch_vote: null,
    rematch_voted_at: null,
  });
  const HOST_SEAT = seat("p2", "u2", 0);
  const waitingRow = { ...row(myTurn(), 0), status: "waiting", state: null } as unknown as api.GameRow;
  const membership = (myPlayerId: string, gameId = "g1") => ({ gameId, roomCode: "ABCD", userId: "u1", myPlayerId });

  // clearAllMocks keeps answers that were queued and never asked for.
  beforeEach(() => {
    vi.mocked(api.joinGame).mockReset();
    vi.mocked(api.fetchGame).mockReset();
    vi.mocked(api.getLobby).mockReset().mockResolvedValue([]);
    useConfirm.setState({ request: null, resolve: null });
  });

  /** Sits down, and returns what the room is listening with. */
  async function sitInRoom(mySeat = seat("p1", "u1", 1)): Promise<api.GameSubscription> {
    vi.mocked(api.subscribeGame).mockImplementation(() => ({}) as RealtimeChannel);
    vi.mocked(api.joinGame).mockResolvedValueOnce(membership("p1"));
    vi.mocked(api.getLobby).mockResolvedValueOnce([HOST_SEAT, mySeat]);
    vi.mocked(api.fetchGame).mockResolvedValueOnce(waitingRow);
    await store.getState().join("ABCD");
    expect(store.getState().status).toBe("lobby");
    const hears = vi.mocked(api.subscribeGame).mock.lastCall![1];
    vi.mocked(api.joinGame).mockClear();
    vi.mocked(api.subscribeGame).mockClear();
    // From here on the room is invisible, as it is to anyone without a seat.
    vi.mocked(api.getLobby).mockResolvedValueOnce([]);
    vi.mocked(api.fetchGame).mockRejectedValueOnce(new api.RowGoneError());
    return hears;
  }

  async function returnToApp(): Promise<void> {
    await store.getState().resync();
    await vi.advanceTimersByTimeAsync(5_000);
  }

  it("takes a seat again and stays on the same screen", async () => {
    vi.useFakeTimers();
    await sitInRoom();
    const screens = useNav.getState().stack.length;
    vi.mocked(api.joinGame).mockResolvedValueOnce(membership("p1-again"));
    vi.mocked(api.getLobby).mockResolvedValueOnce([HOST_SEAT, seat("p1-again", "u1", 1)]);
    vi.mocked(api.fetchGame).mockResolvedValueOnce(waitingRow);

    await returnToApp();

    expect(api.joinGame).toHaveBeenCalledExactlyOnceWith("ABCD");
    const st = store.getState();
    expect([st.status, st.error, st.myPlayerId]).toEqual(["lobby", null, "p1-again"]);
    expect(st.lobby.map((p) => p.id)).toEqual(["p2", "p1-again"]);
    expect(useNav.getState().stack.length).toBe(screens);
    // The old subscription was refused along with the seat.
    expect(api.subscribeGame).toHaveBeenCalledTimes(1);
  });

  const home = () => useNav.getState().stack.at(-1)!.name;
  const closed = new Error("That code isn't open. Check it and try again.");

  it("sends the player home and says so when the room has closed, filled or started, and asks only once", async () => {
    vi.useFakeTimers();
    await sitInRoom();
    useNav.getState().push("lobby");
    vi.mocked(api.joinGame).mockRejectedValueOnce(closed);
    await returnToApp();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.joinGame).toHaveBeenCalledTimes(1);
    const st = store.getState();
    expect([st.status, st.gameId, st.roomCode, home()]).toEqual(["idle", null, null, "home"]);
    expect(useConfirm.getState().request).toMatchObject({ title: "This room is closed", notice: true });
  });

  it("hears the host close the room while sitting in it", async () => {
    vi.useFakeTimers();
    const { onLobby } = await sitInRoom();
    useNav.getState().push("lobby");
    vi.mocked(api.joinGame).mockRejectedValueOnce(closed);
    // Every seat goes with the room, the player's own among them.
    onLobby({ type: "gone", id: "p2" });
    onLobby({ type: "gone", id: "p1" });
    await vi.advanceTimersByTimeAsync(5_000);
    expect([store.getState().status, home()]).toEqual(["idle", "home"]);
    expect(useConfirm.getState().request).toMatchObject({ title: "This room is closed" });
  });

  it("does not take the seat back while the app is in the background", async () => {
    vi.useFakeTimers();
    const { onLobby } = await sitInRoom();
    store.getState().setAway(true);
    onLobby({ type: "gone", id: "p1" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.joinGame).not.toHaveBeenCalled();

    store.getState().setAway(false);
    vi.mocked(api.joinGame).mockResolvedValueOnce(membership("p1-again"));
    vi.mocked(api.fetchGame).mockResolvedValueOnce(waitingRow);
    await returnToApp();
    expect(api.joinGame).toHaveBeenCalledTimes(1);
  });

  it("stays in the room when somebody else leaves it", async () => {
    vi.useFakeTimers();
    const { onLobby } = await sitInRoom();
    vi.mocked(api.fetchGame).mockClear();
    onLobby({ type: "gone", id: "p9" });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(api.fetchGame).not.toHaveBeenCalled();
    expect(store.getState().status).toBe("lobby");
  });

  it("does not call a room closed when it could not ask", async () => {
    vi.useFakeTimers();
    await sitInRoom();
    vi.mocked(api.joinGame).mockRejectedValueOnce(timeoutError());
    await returnToApp();
    expect([store.getState().status, store.getState().gameId]).toEqual(["error", "g1"]);
    expect(useConfirm.getState().request).toBeNull();
  });

  it("does not walk into a different room that has since been given the same code", async () => {
    vi.useFakeTimers();
    await sitInRoom();
    vi.mocked(api.joinGame).mockResolvedValueOnce(membership("px", "g2"));
    await returnToApp();
    expect(api.leaveAction).toHaveBeenCalledExactlyOnceWith("g2");
    expect([store.getState().status, store.getState().gameId]).toEqual(["error", "g1"]);
  });

  it("gives the seat back when the player leaves while it is being taken", async () => {
    vi.useFakeTimers();
    await sitInRoom();
    let answer!: (m: ReturnType<typeof membership>) => void;
    vi.mocked(api.joinGame).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await returnToApp();
    expect(api.joinGame).toHaveBeenCalledTimes(1);
    await store.getState().leave();
    vi.mocked(api.leaveAction).mockClear();
    answer(membership("p1-again"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.leaveAction).toHaveBeenCalledExactlyOnceWith("g1");
    expect([store.getState().status, store.getState().gameId]).toEqual(["idle", null]);
  });

  it("leaves a host and a game in progress as they were", async () => {
    vi.useFakeTimers();
    await sitInRoom({ ...seat("p1", "u1", 1), is_host: true });
    await returnToApp();
    expect(store.getState().status).toBe("error");
    store.getState().leave();

    await joinActiveGame(myTurn());
    vi.mocked(api.joinGame).mockClear();
    vi.mocked(api.fetchGame).mockRejectedValueOnce(new api.RowGoneError());
    await returnToApp();
    expect(store.getState().status).toBe("error");
    expect(api.joinGame).not.toHaveBeenCalled();
  });
});
