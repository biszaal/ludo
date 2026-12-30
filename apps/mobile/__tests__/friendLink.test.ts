/**
 * A friend's link (?friend=CODE) opens Friends with "Add a friend" on top and the code
 * waiting to be looked up. In the middle of a game it only waits.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ open: (_: { url: string }) => {} }));

vi.mock("react-native", () => ({ AppState: {}, Share: {} }));
vi.mock("expo-clipboard", () => ({}));
vi.mock("expo-linking", () => ({
  getInitialURL: async () => null,
  addEventListener: (_: string, fn: (e: { url: string }) => void) => {
    h.open = fn;
    return { remove() {} };
  },
}));
vi.mock("../src/net/api", () => ({ ensureSignedIn: async () => "me", getProfiles: async () => [] }));
vi.mock("../src/net/friends", () => ({ listFriendships: async () => [], listMyInvites: async () => [], subscribeFriendEvents: () => ({ unsubscribe() {} }) }));
vi.mock("../src/lib/analytics", () => ({ trackProductEvent: vi.fn() }));
vi.mock("../src/lib/sound", () => ({ playSound: vi.fn() }));
vi.mock("../src/store/onlineStore", () => ({ useOnlineStore: { getState: () => ({ status: "idle" }) } }));
vi.mock("../src/store/profileStore", () => ({ useProfile: {} }));
vi.mock("../src/store/referralStore", () => ({ useReferrals: {} }));

import { friendInviteUrl } from "../src/lib/inviteLinks";
import { initDeepLinks } from "../src/lib/invite";
import { useFriends } from "../src/store/friendsStore";
import { useNav, type ScreenName } from "../src/store/navStore";

const at = (...names: ScreenName[]) => useNav.setState({ stack: names.map((name) => ({ name, key: name })) });
const screens = () => useNav.getState().stack.map((s) => s.name);
const friends = () => {
  const { adding, pendingCode } = useFriends.getState();
  return { adding, pendingCode };
};
const link = () => h.open({ url: friendInviteUrl("NEVA42") });

beforeEach(() => {
  useFriends.setState({ adding: false, pendingCode: null, viewingUserId: null });
  initDeepLinks();
});

describe("a friend's link", () => {
  it.each([
    [["home"]],
    [["home", "shop"]],
    [["home", "account", "settings"]],
  ] as [ScreenName[]][])("opens Friends from %s", (stack) => {
    at(...stack);
    link();
    expect(screens()).toEqual(["home", "friends"]);
    expect(friends()).toEqual({ adding: true, pendingCode: "NEVA42" });
  });

  it("opens the window over Friends without opening the page again", () => {
    at("home", "friends");
    const { stack } = useNav.getState();
    link();
    expect(useNav.getState().stack).toBe(stack);
    expect(friends()).toEqual({ adding: true, pendingCode: "NEVA42" });
  });

  it.each(["localGame", "frenzyGame", "lobby", "onlineGame"] as ScreenName[])("waits during %s", (busy) => {
    at("home", busy);
    link();
    expect(screens()).toEqual(["home", busy]);
    expect(friends()).toEqual({ adding: true, pendingCode: "NEVA42" });
  });

  it("is still there after the sign-in, when the link is what opened the app", async () => {
    at("home");
    link();
    await useFriends.getState().init();
    expect(friends()).toEqual({ adding: true, pendingCode: "NEVA42" });
  });

  it("hands its code over once", () => {
    at("home");
    link();
    expect(useFriends.getState().takePendingCode()).toBe("NEVA42");
    expect(useFriends.getState().takePendingCode()).toBeNull();
    expect(friends()).toEqual({ adding: true, pendingCode: null });
  });
});
