/**
 * Friend actions answer the tap before the server does (Doherty threshold):
 * a sent request shows as sent and an accepted one as a friend at once, and
 * both roll back if the server refuses.
 *
 * The store is native-importing, so everything it reaches for is stubbed here;
 * what runs is the real store.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; requester_user_id: string; addressee_user_id: string; status: "pending" | "accepted"; created_at: string };

const h = vi.hoisted(() => ({
  server: [] as Row[],
  requestFriend: null as null | ((userId: string) => Promise<void>),
  accept: null as null | ((id: string) => Promise<void>),
  removed: [] as string[],
}));

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
}));
vi.mock("../src/net/api", () => ({
  ensureSignedIn: vi.fn(async () => "me"),
  getMyFriendCode: vi.fn(async () => null),
  getPlayerStats: vi.fn(async () => []),
  getProfiles: vi.fn(async () => []),
  getRecentPlayers: vi.fn(async () => []),
  requestFriend: vi.fn((userId: string) => h.requestFriend!(userId)),
}));
vi.mock("../src/net/friends", () => ({
  listFriendships: vi.fn(async () => h.server.map((r) => ({ ...r }))),
  listMyInvites: vi.fn(async () => []),
  acceptFriendRequest: vi.fn((id: string) => h.accept!(id)),
  removeFriendship: vi.fn(async (id: string) => {
    h.removed.push(id);
    h.server = h.server.filter((r) => r.id !== id);
  }),
  subscribeFriendEvents: vi.fn(() => ({ unsubscribe: vi.fn() })),
}));
vi.mock("../src/store/onlineStore", () => ({ useOnlineStore: { getState: () => ({}) } }));
vi.mock("../src/store/navStore", () => ({ useNav: { getState: () => ({ push: vi.fn() }) } }));
vi.mock("../src/lib/sound", () => ({ playSound: vi.fn() }));

import { useFriends } from "../src/store/friendsStore";
import { relationshipTo } from "../src/lib/friendship";

function deferred() {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const rel = (other: string) => relationshipTo(useFriends.getState().friendships, "me", other);

beforeEach(async () => {
  h.server = [];
  h.removed = [];
  useFriends.setState({ ready: false, userId: null, friendships: [] });
  await useFriends.getState().init();
});

describe("sendRequest", () => {
  it("shows the request as sent before the server answers, then takes the server's row", async () => {
    const d = deferred();
    h.requestFriend = async (userId) => {
      await d.promise;
      h.server.push({ id: "real-1", requester_user_id: "me", addressee_user_id: userId, status: "pending", created_at: "" });
    };
    const sent = useFriends.getState().sendRequest("bob");
    expect(rel("bob").kind).toBe("outgoing");
    d.resolve();
    await sent;
    expect(rel("bob")).toEqual({ kind: "outgoing", id: "real-1" });
    expect(useFriends.getState().friendships).toHaveLength(1);
  });

  it("rolls back and rethrows when the server refuses", async () => {
    h.requestFriend = async () => {
      throw new Error("blocked");
    };
    await expect(useFriends.getState().sendRequest("bob")).rejects.toThrow("blocked");
    expect(rel("bob").kind).toBe("none");
  });

  it("does not add a second row when one already exists", async () => {
    h.server = [{ id: "f1", requester_user_id: "bob", addressee_user_id: "me", status: "pending", created_at: "" }];
    await useFriends.getState().refresh();
    const d = deferred();
    h.requestFriend = () => d.promise;
    const sent = useFriends.getState().sendRequest("bob");
    expect(useFriends.getState().friendships).toHaveLength(1);
    d.resolve();
    await sent;
  });
});

describe("accept", () => {
  beforeEach(async () => {
    h.server = [{ id: "f1", requester_user_id: "bob", addressee_user_id: "me", status: "pending", created_at: "" }];
    await useFriends.getState().refresh();
  });

  it("shows the friendship before the server answers", async () => {
    const d = deferred();
    h.accept = async (id) => {
      await d.promise;
      h.server = h.server.map((r) => (r.id === id ? { ...r, status: "accepted" } : r));
    };
    const accepted = useFriends.getState().accept("f1");
    expect(rel("bob")).toEqual({ kind: "friends", id: "f1" });
    d.resolve();
    await accepted;
    expect(rel("bob")).toEqual({ kind: "friends", id: "f1" });
  });

  it("puts the request back and rethrows when the server refuses", async () => {
    h.accept = async () => {
      throw new Error("gone");
    };
    await expect(useFriends.getState().accept("f1")).rejects.toThrow("gone");
    expect(rel("bob")).toEqual({ kind: "incoming", id: "f1" });
  });
});

describe("remove while a request is still sending", () => {
  it("removes the server's row, never the placeholder id", async () => {
    const d = deferred();
    h.requestFriend = async (userId) => {
      await d.promise;
      h.server.push({ id: "real-1", requester_user_id: "me", addressee_user_id: userId, status: "pending", created_at: "" });
    };
    const sent = useFriends.getState().sendRequest("bob");
    const placeholder = rel("bob");
    expect(placeholder.kind).toBe("outgoing");
    d.resolve();
    await sent;
    // A screen that rendered during the send still holds the placeholder id.
    await useFriends.getState().remove((placeholder as { id: string }).id);
    expect(h.removed).toEqual(["real-1"]);
    expect(rel("bob").kind).toBe("none");
  });
});

describe("a realtime refresh that lands mid-request", () => {
  it("keeps a request shown as sent", async () => {
    const d = deferred();
    h.requestFriend = () => d.promise;
    const sent = useFriends.getState().sendRequest("bob");
    await useFriends.getState().refresh(); // server has no row yet
    expect(rel("bob").kind).toBe("outgoing");
    d.resolve();
    await sent;
  });

  it("keeps an acceptance shown as a friend", async () => {
    h.server = [{ id: "f1", requester_user_id: "bob", addressee_user_id: "me", status: "pending", created_at: "" }];
    await useFriends.getState().refresh();
    const d = deferred();
    h.accept = () => d.promise;
    const accepted = useFriends.getState().accept("f1");
    await useFriends.getState().refresh(); // server still says pending
    expect(rel("bob").kind).toBe("friends");
    d.resolve();
    await accepted;
  });
});
