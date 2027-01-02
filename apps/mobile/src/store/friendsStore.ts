/**
 * Friends, discovery, presence and incoming room invites. Holds the caller's
 * friendship rows (both directions), the display profiles and public records
 * for those users, who is online, and any pending room invites. Subscribes to
 * realtime so requests/acceptances/invites arrive live.
 *
 * Native-importing (supabase) — imported from screens and App, never from the
 * Node test suite. The relationship, presence and formatting logic is factored
 * into src/lib/friendship so it stays unit-testable.
 *
 * Notification policy: an incoming friend request chimes softly and bumps a
 * badge. It deliberately does NOT raise a banner — that surface is reserved for
 * room invites, where the sender is waiting and latency actually matters.
 */

import { create } from "zustand";
import { AppState, type AppStateStatus } from "react-native";
import type { RealtimeChannel } from "@supabase/supabase-js";
import * as friends from "../net/friends";
import {
  ensureSignedIn,
  getMyFriendCode,
  getPlayerStats,
  getProfiles,
  getRecentPlayers,
  requestFriend,
  type Profile,
  type PublicStats,
} from "../net/api";
import { acceptedFriendIds, incomingRequests, relationshipTo, type Relationship } from "../lib/friendship";
import { useOnlineStore } from "./onlineStore";
import { playSound } from "../lib/sound";

/** Heartbeat cadence. The 0017 TTL is 90s, so this tolerates one missed beat. */
const HEARTBEAT_MS = 60_000;
/** How often the friends screen re-reads everyone's dot while it's focused. */
const PRESENCE_POLL_MS = 30_000;

interface FriendsStore {
  ready: boolean;
  /** True once a refresh has actually resolved. Distinct from `ready`, which
   *  only says we are signed in — it is set before the first fetch runs, so on
   *  its own it cannot tell an empty list apart from an unfetched one. */
  loaded: boolean;
  /** True when the last refresh finished and threw. */
  failed: boolean;
  /** True once recent players have been fetched. An empty array cannot answer
   *  this: "you have played nobody new" and "not asked yet" are the same
   *  value, and they want opposite treatments. */
  recentLoaded: boolean;
  userId: string | null;
  friendships: friends.Friendship[];
  invites: friends.RoomInvite[];
  /** Display profiles keyed by auth user_id (names/avatars for friends). */
  profiles: Record<string, Profile>;
  /** Public match record keyed by auth user_id. */
  stats: Record<string, PublicStats>;
  /** Last-seen epoch ms keyed by auth user_id; 0 means explicitly offline. */
  presence: Record<string, number>;
  /** The caller's own shareable code, loaded by the first thing that shows it. */
  myCode: string | null;
  /** Past opponents who aren't already friends (bots already filtered out). */
  recentPlayers: Profile[];
  /** Whose window is open on Friends. */
  viewingUserId: string | null;
  /** "Add a friend" is open on Friends, or opens with it. Here and not on the page,
   *  because a friend's link (lib/invite) can ask for it from anywhere. */
  adding: boolean;
  /** The code from that link, until the window looks it up. */
  pendingCode: string | null;
  /** The room for the friends at the table is being opened. */
  opening: boolean;

  openAdd: (code?: string) => void;
  /** The code from a link, handed over once. */
  takePendingCode: () => string | null;
  closeAdd: () => void;
  /** Open a player's window and fetch their card. */
  viewPlayer: (userId: string) => Promise<void>;
  closePlayer: () => void;

  init: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshPresence: () => Promise<void>;
  loadMyCode: () => Promise<void>;
  loadRecentPlayers: () => Promise<void>;
  sendRequest: (userId: string) => Promise<void>;
  accept: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  block: (userId: string) => Promise<void>;
  inviteToRoom: (userId: string, roomCode: string, stake?: number) => Promise<void>;
  /** Open one free room and invite these friends to it. A second call while the first is
   *  still running does nothing. */
  playWith: (userIds: string[]) => Promise<void>;
  /** Accept an invite: join the room and clear the invite. */
  acceptInvite: (invite: friends.RoomInvite) => Promise<void>;
  dismissInvite: (id: string) => Promise<void>;

  relationshipTo: (userId: string) => Relationship;
}

let channel: RealtimeChannel | null = null;

/**
 * Friend actions answer the tap before the server does (the Doherty
 * threshold: a response inside 400 ms). Sending a request adds a placeholder
 * row at once and accepting one flips it to accepted at once; each rolls back
 * if the server refuses.
 *
 * A realtime refresh can land while either is still in flight, carrying the
 * server's rows from BEFORE the action. `withLocal` lays the in-flight actions
 * back over those rows, so the button does not flicker back mid-request and a
 * pending row that reappears does not chime as a new request.
 */
const PLACEHOLDER = "sending:";
/** Requests in flight, by addressee: the promise lets a cancel wait for them. */
const sending = new Map<string, Promise<void>>();
/** Friendship ids being accepted. */
const accepting = new Set<string>();

function withLocal(rows: friends.Friendship[], me: string | null, current: friends.Friendship[]): friends.Friendship[] {
  const out = rows.map((r) => (accepting.has(r.id) ? { ...r, status: "accepted" as const } : r));
  if (!me) return out;
  for (const userId of sending.keys()) {
    const placeholder = current.find((r) => r.id === PLACEHOLDER + userId);
    if (placeholder && relationshipTo(out, me, userId).kind === "none") out.push(placeholder);
  }
  return out;
}

/** Everything the store holds about one account — restored whole when the
 *  signed-in account changes (see init), so no field can outlive its owner. */
const EMPTY = {
  ready: false,
  loaded: false,
  failed: false,
  recentLoaded: false,
  userId: null,
  friendships: [],
  invites: [],
  profiles: {},
  stats: {},
  presence: {},
  myCode: null,
  recentPlayers: [],
  viewingUserId: null,
} satisfies Partial<FriendsStore>;

export const useFriends = create<FriendsStore>((set, get) => ({
  ...EMPTY,
  // Not the account's: a friend's link that opens the app gets here before the sign-in.
  adding: false,
  pendingCode: null,
  opening: false,

  openAdd: (code) => set({ adding: true, pendingCode: code ?? null }),
  takePendingCode: () => {
    const code = get().pendingCode;
    if (code) set({ pendingCode: null });
    return code;
  },
  closeAdd: () => set({ adding: false, pendingCode: null }),
  closePlayer: () => set({ viewingUserId: null }),

  viewPlayer: async (userId) => {
    set({ viewingUserId: userId });
    // A player reached by friend code is a stranger — not in the profile cache,
    // which only covers friends and invite senders. Fetch before the card reads
    // it, otherwise their name renders as the "Ludo player" fallback.
    const known = !!get().profiles[userId];
    await Promise.all([
      mergeStats(get, set, [userId]),
      known
        ? Promise.resolve()
        : getProfiles([userId]).then((rows) => {
            if (rows.length > 0) set({ profiles: { ...get().profiles, [rows[0]!.user_id]: rows[0]! } });
          }),
    ]);
  },

  init: async () => {
    // Always ask who is signed in, even with a list in hand. Signing out and
    // back in does not restart the app, and everything this store holds belongs
    // to one account: every fetch is scoped to the CURRENT session by RLS, so
    // reading the new account's rows against the old id lists the player as
    // their own friend. The ask is a local session read, not a request.
    let userId: string;
    try {
      userId = await ensureSignedIn();
    } catch {
      // Leaves `ready` false, deliberately — that is what lets a later
      // create/join, a remount, or the retry card run this again.
      return;
    }
    // Same account, already subscribed. Still finish the job if the list never
    // landed: the Friends screen's retry is wired here because the failure it
    // most often shows is a sign-in that threw (above), which only init can
    // redo — but a refresh that threw reaches the same card, and returning flat
    // would leave that button dead. `loaded` is what tells the two apart, so a
    // plain remount with a list in hand still costs no network.
    if (get().ready && get().userId === userId) {
      if (!get().loaded) await get().refresh();
      return;
    }
    // First load, or a different account: start over. Checked and set with no
    // await in between, so a caller racing this one sees the new id and returns.
    channel?.unsubscribe();
    channel = null;
    set({ ...EMPTY, userId, ready: true });
    await get().refresh();
    channel = friends.subscribeFriendEvents(userId, {
      onFriendships: () => void refreshFriendshipsWithChime(get),
      onInvite: () => void refreshInvites(get, set, true).catch(() => {}),
      onInviteGone: (id) => {
        const rows = get().invites;
        if (rows.some((i) => i.id === id)) set({ invites: rows.filter((i) => i.id !== id) });
      },
      // Every friendship delete in the app arrives here (see net/friends), so
      // only a row this list actually holds may leave it.
      onFriendshipRemoved: (id) => {
        const rows = get().friendships;
        if (rows.some((f) => f.id === id)) set({ friendships: rows.filter((f) => f.id !== id) });
      },
    });
  },

  refresh: async () => {
    try {
      const [rows, invites] = await Promise.all([
        friends.listFriendships(),
        // Not worth losing the friends over, nor the invite already on screen.
        friends.listMyInvites().catch(() => get().invites),
      ]);
      const friendships = withLocal(rows, get().userId, get().friendships);
      set({ friendships, invites });
      await mergeProfiles(get, set, friendships, invites);
      set({ loaded: true, failed: false });
    } catch {
      // Every caller invokes this as `void refresh()`, so a throw here used to
      // surface as an unhandled rejection and nothing else. The screen reads
      // the flag instead, and keeps whatever rows it already had.
      set({ failed: true });
    }
  },

  refreshPresence: async () => {
    // Ask for the friends we know about rather than selecting the table and
    // letting RLS trim it — see getPresence. A caller with no accepted friends
    // makes no request at all, which today is most of them.
    const presence = await friends.getPresence(acceptedFriendIds(get().friendships, get().userId));
    set({ presence });
  },

  loadMyCode: async () => {
    if (get().myCode) return;
    const code = await getMyFriendCode();
    if (code) set({ myCode: code });
  },

  loadRecentPlayers: async () => {
    try {
      const players = await getRecentPlayers();
      set({ recentPlayers: players, recentLoaded: true });
      if (players.length > 0) await mergeStats(get, set, players.map((p) => p.user_id));
    } catch {
      // Nothing to retry against on this screen — the section simply stays
      // hidden, exactly as it does for a player with no past opponents.
      set({ recentLoaded: true });
    }
  },

  sendRequest: async (userId) => {
    const me = get().userId;
    const id = PLACEHOLDER + userId;
    // Shown as sent straight away, unless some row already links the two of
    // us (the server answers that case, and the screen keeps what it shows).
    if (me && !sending.has(userId) && relationshipTo(get().friendships, me, userId).kind === "none") {
      const row: friends.Friendship = {
        id,
        requester_user_id: me,
        addressee_user_id: userId,
        status: "pending",
        created_at: new Date().toISOString(),
      };
      set({ friendships: [...get().friendships, row] });
    }
    // Through the edge function, not the table: it enforces blocks and rate
    // limits with readable errors, and sets the bot auto-decline delay.
    const request = requestFriend(userId);
    sending.set(userId, request);
    try {
      await request;
    } catch (e) {
      set({ friendships: get().friendships.filter((f) => f.id !== id) });
      throw e;
    } finally {
      sending.delete(userId);
    }
    // The server's row replaces the placeholder here. Someone just played with stays in
    // that list, as asked, until the server is asked for it again and leaves them out.
    await get().refresh();
  },

  accept: async (id) => {
    const before = get().friendships.find((f) => f.id === id);
    accepting.add(id);
    set({ friendships: get().friendships.map((f) => (f.id === id ? { ...f, status: "accepted" as const } : f)) });
    try {
      await friends.acceptFriendRequest(id);
    } catch (e) {
      if (before) set({ friendships: get().friendships.map((f) => (f.id === id ? before : f)) });
      throw e;
    } finally {
      accepting.delete(id);
    }
    await get().refresh();
  },

  remove: async (id) => {
    // A screen that rendered while a request was sending holds the
    // placeholder's id, which the server has never seen. Let the send land,
    // then cancel the row it made.
    if (id.startsWith(PLACEHOLDER)) {
      const userId = id.slice(PLACEHOLDER.length);
      await sending.get(userId)?.catch(() => {});
      await get().refresh();
      const real = relationshipTo(get().friendships, get().userId, userId);
      if (real.kind === "none" || real.id.startsWith(PLACEHOLDER)) return;
      id = real.id;
    }
    await friends.removeFriendship(id);
    set({ friendships: get().friendships.filter((f) => f.id !== id) });
  },

  block: async (userId) => {
    await friends.blockUser(userId);
    // The 0015 cascade removes the rows server-side; drop them locally now so
    // the UI doesn't show a stale friend until realtime catches up.
    set({
      friendships: get().friendships.filter(
        (f) => f.requester_user_id !== userId && f.addressee_user_id !== userId,
      ),
      recentPlayers: get().recentPlayers.filter((p) => p.user_id !== userId),
    });
  },

  inviteToRoom: async (userId, roomCode, stake = 0) => {
    await friends.sendRoomInvite(userId, roomCode, stake);
  },

  playWith: async (userIds) => {
    const before = useOnlineStore.getState();
    if (get().opening || before.roomCode || (before.status !== "idle" && before.status !== "error")) return;
    set({ opening: true });
    try {
      await before.create(0);
      const { status, roomCode } = useOnlineStore.getState();
      // create() reports its own failure; only a room that opened gets invitations. One
      // that fails is no reason to stop: the waiting room has its own Invite.
      if (status === "lobby" && roomCode) await Promise.all(userIds.map((id) => get().inviteToRoom(id, roomCode, 0).catch(() => {})));
    } finally {
      set({ opening: false });
    }
  },

  acceptInvite: async (invite) => {
    // Two people in one room can both ask; going in answers them both.
    set({ invites: get().invites.filter((i) => i.room_code !== invite.room_code) });
    void friends.clearInvite(invite.id);
    await useOnlineStore.getState().join(invite.room_code);
  },

  dismissInvite: async (id) => {
    set({ invites: get().invites.filter((i) => i.id !== id) });
    void friends.clearInvite(id);
  },

  relationshipTo: (userId) => relationshipTo(get().friendships, get().userId, userId),
}));

async function mergeProfiles(
  get: () => FriendsStore,
  set: (partial: Partial<FriendsStore>) => void,
  friendships: friends.Friendship[],
  invites: friends.RoomInvite[],
): Promise<void> {
  const me = get().userId;
  const ids = new Set<string>();
  for (const f of friendships) {
    ids.add(f.requester_user_id);
    ids.add(f.addressee_user_id);
  }
  for (const i of invites) ids.add(i.from_user_id);
  if (me) ids.delete(me);
  if (ids.size === 0) return;
  const rows = await getProfiles([...ids]);
  if (rows.length === 0) return;
  const profiles = { ...get().profiles };
  for (const r of rows) profiles[r.user_id] = r;
  set({ profiles });
}

/** Public records for a set of users, merged into the cache. Best-effort. */
async function mergeStats(
  get: () => FriendsStore,
  set: (partial: Partial<FriendsStore>) => void,
  userIds: string[],
): Promise<void> {
  const rows = await getPlayerStats(userIds);
  if (Object.keys(rows).length === 0) return;
  set({ stats: { ...get().stats, ...rows } });
}

/** A friendship row changed via realtime — reload, and chime only when a NEW
 *  request actually arrived (acceptances and removals fire this too). */
async function refreshFriendshipsWithChime(get: () => FriendsStore): Promise<void> {
  const me = get().userId;
  const before = incomingRequests(get().friendships, me).length;
  await get().refresh();
  const after = incomingRequests(get().friendships, me).length;
  if (after > before) playSound("ding");
}

/** Read the invites again. `chime` is for one that has just arrived. */
async function refreshInvites(
  get: () => FriendsStore,
  set: (partial: Partial<FriendsStore>) => void,
  chime: boolean,
): Promise<void> {
  const before = get().invites.length;
  const invites = await friends.listMyInvites();
  set({ invites });
  await mergeProfiles(get, set, get().friendships, invites);
  if (chime && invites.length > before) playSound("ding");
}

/** Subscribe the friends store at app start. Returns an unsubscribe. */
export function initFriends(): () => void {
  void useFriends.getState().init();
  // Nothing is heard while the app is away, and a room can come and go in that
  // time. So no invite is kept over it: yesterday's would be the first thing on
  // screen. The ones still good are read again on the way back in.
  const sub = AppState.addEventListener("change", (next) => {
    if (next === "background") useFriends.setState({ invites: [] });
    else if (next === "active" && useFriends.getState().ready) {
      void refreshInvites(useFriends.getState, useFriends.setState, false).catch(() => {});
    }
  });
  return () => {
    sub.remove();
    if (channel) {
      channel.unsubscribe();
      channel = null;
    }
  };
}

/**
 * Keep our own presence row warm while the app is foregrounded, and mark us
 * away the moment it isn't. Backgrounding is written explicitly rather than
 * waiting for the TTL, so a friend's dot goes grey immediately instead of
 * lingering for a minute and a half. Returns an unsubscribe.
 */
export function initPresence(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;

  const start = () => {
    if (timer) return;
    // The first beat of a session announces; the rest are plain heartbeats.
    // Order matters — the server decides whether coming back is worth telling
    // anyone about by looking at how stale our presence row is, and a plain
    // heartbeat first would erase exactly that evidence (net/friends.ts).
    void friends.announceOnline();
    // Offline, a beat fails every minute; the next one is the retry, and each
    // failure used to land in the crash reports as an unhandled rejection.
    timer = setInterval(() => void friends.heartbeat().catch(() => {}), HEARTBEAT_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const onChange = (next: AppStateStatus) => {
    if (next === "active") {
      start();
    } else {
      stop();
      // Best effort: the 90 s TTL marks us away anyway if this can't be sent.
      void friends.markOffline().catch(() => {});
    }
  };

  if (AppState.currentState === "active") start();
  const sub = AppState.addEventListener("change", onChange);

  return () => {
    stop();
    sub.remove();
    void friends.markOffline().catch(() => {});
  };
}

/** Poll everyone's dot while a screen that shows them is mounted. Returns an
 *  unsubscribe; safe to call from a useEffect. */
export function pollPresence(): () => void {
  // A failed poll keeps the dots we already have; the next poll retries.
  const refresh = () => void useFriends.getState().refreshPresence().catch(() => {});
  refresh();
  const timer = setInterval(refresh, PRESENCE_POLL_MS);
  return () => clearInterval(timer);
}

/**
 * The plus beside a player at the table: accepts them if they asked first, and asks them if
 * not. There is nowhere there to say why it failed. The plus simply comes back.
 */
export function befriend(userId: string): void {
  const { friendships, userId: me, accept, sendRequest } = useFriends.getState();
  const rel = relationshipTo(friendships, me, userId);
  if (rel.kind === "incoming") void accept(rel.id).catch(() => {});
  else if (rel.kind === "none") void sendRequest(userId).catch(() => {});
}
