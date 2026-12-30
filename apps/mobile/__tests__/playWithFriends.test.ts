/**
 * "Play with Maya and Arjun": one press opens one room and sends everyone at the table one
 * invitation. The store is the real one; what it reaches for is stubbed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

type Online = { status: string; roomCode: string | null; error: string | null };

const h = vi.hoisted(() => ({
  online: { status: "idle", roomCode: null, error: null } as Online,
  rooms: 0,
  opens: null as null | (() => Promise<void>),
  sent: [] as { to: string; room: string; stake: number }[],
  refuses: "",
}));

vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } }));
vi.mock("../src/net/api", () => ({ ensureSignedIn: vi.fn(async () => "me"), getProfiles: vi.fn(async () => []), getPlayerStats: vi.fn(async () => ({})) }));
vi.mock("../src/net/friends", () => ({
  sendRoomInvite: vi.fn(async (to: string, room: string, stake: number) => {
    h.sent.push({ to, room, stake });
    if (to === h.refuses) throw new Error("blocked");
  }),
}));
vi.mock("../src/store/onlineStore", () => ({
  useOnlineStore: {
    getState: () => ({
      ...h.online,
      create: async (stake: number) => {
        expect(stake).toBe(0);
        h.rooms += 1;
        h.online = { ...h.online, status: "connecting" };
        await h.opens!();
      },
    }),
  },
}));
vi.mock("../src/lib/sound", () => ({ playSound: vi.fn() }));

import { useFriends } from "../src/store/friendsStore";

const opened = async () => {
  await Promise.resolve();
  h.online = { status: "lobby", roomCode: "K7QP", error: null };
};
const play = (...ids: string[]) => useFriends.getState().playWith(ids);

beforeEach(() => {
  h.online = { status: "idle", roomCode: null, error: null };
  h.rooms = 0;
  h.sent = [];
  h.refuses = "";
  h.opens = opened;
  useFriends.setState({ opening: false });
});

describe("playWith", () => {
  it.each([["maya"], ["maya", "arjun"], ["maya", "arjun", "sofia"]])("opens one free room and invites everyone: %s %s %s", async (...ids) => {
    const them = ids.filter(Boolean);
    await play(...them);
    expect(h.rooms).toBe(1);
    expect(h.sent).toEqual(them.map((to) => ({ to, room: "K7QP", stake: 0 })));
    expect(useFriends.getState().opening).toBe(false);
  });

  it("still invites the others when one invitation fails", async () => {
    h.refuses = "maya";
    await expect(play("maya", "arjun", "sofia")).resolves.toBeUndefined();
    expect(h.sent.map((s) => s.to)).toEqual(["maya", "arjun", "sofia"]);
  });

  it("invites nobody when the room could not be opened, and can be tried again", async () => {
    h.opens = async () => {
      h.online = { status: "error", roomCode: null, error: "No connection" };
    };
    await play("maya");
    expect(h.sent).toEqual([]);
    expect(useFriends.getState().opening).toBe(false);

    h.opens = opened;
    await play("maya");
    expect(h.sent).toHaveLength(1);
  });

  it("makes one room of two presses", async () => {
    const first = play("maya", "arjun");
    const second = play("maya", "arjun");
    expect(useFriends.getState().opening).toBe(true);
    await Promise.all([first, second]);
    expect(h.rooms).toBe(1);
    expect(h.sent.map((s) => s.to)).toEqual(["maya", "arjun"]);
  });

  it("opens no second room while the player is in one, or on the way into one", async () => {
    h.online = { status: "lobby", roomCode: "AB12", error: null };
    await play("maya");
    h.online = { status: "connecting", roomCode: null, error: null };
    await play("maya");
    expect(h.rooms).toBe(0);
    expect(h.sent).toEqual([]);
  });
});
