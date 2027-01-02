/**
 * Friends: a table with four seats, and under it everyone who could sit there.
 *
 * Tapping a friend sits them down, and one key opens a room and invites the whole table.
 * lib/friendTable.ts says who sits where and what the key does. Requests come first,
 * because they wait for an answer; the friends who are online lead the list, so one that
 * is mostly offline still starts with whoever could play right now. A player and "Add a
 * friend" are windows over the page, so closing one always leads back to the table.
 */

import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AddFriendWindow } from "../components/AddFriendWindow";
import { ContentColumn } from "../components/ContentColumn";
import { AddTile, FRIEND_TILE, FRIEND_TILE_RAD, FriendTile } from "../components/FriendTile";
import { FriendsTable, tableFit } from "../components/FriendsTable";
import { InviteCard } from "../components/InviteCard";
import { LoadFailed } from "../components/LoadFailed";
import { PageHead, PAGE_SIDE } from "../components/PageHead";
import { PersonRow } from "../components/PersonRow";
import { WindowProblem } from "../components/PictureWindow";
import { PlayerWindow } from "../components/PlayerWindow";
import { SkeletonBlock, SkeletonGroup } from "../components/Skeleton";
import { PlusGlyph, SmallKey } from "../components/SmallKey";
import { TableBackground } from "../components/TableBackground";
import { useDockClearance } from "../components/TabDock";
import { WhiteKey } from "../components/WhiteKey";
import { askCancel, askIgnore } from "../lib/friendQuestions";
import { acceptedFriendIds, incomingRequests, isOnline, outgoingRequests, sortFriendsByPresence } from "../lib/friendship";
import { friendTable, sit } from "../lib/friendTable";
import { registerForPush } from "../lib/push";
import { useLayout } from "../lib/useLayout";
import { useLoadPhase } from "../lib/useLoadPhase";
import { useMyRoom } from "../lib/useMyRoom";
import { usePeople } from "../lib/usePeople";
import { pollPresence, useFriends } from "../store/friendsStore";
import { useOnlineStore } from "../store/onlineStore";
import { useReferrals } from "../store/referralStore";
import { font, palette, shade, space } from "../theme";
import { plural, useT } from "../i18n";

/** Shorter screens than this get a smaller table. */
const SHORT = 700;
const COLS = 4;
const GAP = 9;
/** How long a word over the table stays. */
const NOTE_MS = 2600;

export function FriendsScreen() {
  const t = useT();
  const { width, height, maxWidth, scale } = useLayout();
  const slim = height < SHORT;
  const userId = useFriends((s) => s.userId);
  const friendships = useFriends((s) => s.friendships);
  const presence = useFriends((s) => s.presence);
  const loaded = useFriends((s) => s.loaded);
  const failed = useFriends((s) => s.failed);
  const opening = useFriends((s) => s.opening);
  const adding = useFriends((s) => s.adding);
  const viewing = useFriends((s) => s.viewingUserId);
  const { accept, remove, inviteToRoom, playWith, viewPlayer, closePlayer, openAdd, closeAdd } = useFriends.getState();
  const room = useMyRoom();
  const person = usePeople();

  /** The friends tapped. Forgotten when the page closes. */
  const [picked, setPicked] = useState<string[]>([]);
  const [inviting, setInviting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Re-tick so dots go grey as heartbeats age out, not only when data arrives.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void useFriends.getState().init();
    void useFriends.getState().refresh();
    // Fresh numbers for the invite card every time Friends opens.
    void useReferrals.getState().load({ force: true });
    // Ask for notification permission here rather than at launch: this is the
    // first screen where "a friend wants you to play" is a thing that could
    // actually happen, so the prompt arrives with its reason already on screen.
    void registerForPush();
    const stopPolling = pollPresence();
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      stopPolling();
      clearInterval(tick);
      // A room that opens takes the player from here; the windows must not be up when
      // they come back.
      closePlayer();
      closeAdd();
    };
  }, [closePlayer, closeAdd]);

  useEffect(() => {
    if (!note) return;
    // Android reads it from the live region it is shown in.
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(note);
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const requests = incomingRequests(friendships, userId);
  const sent = outgoingRequests(friendships, userId);
  const friends = sortFriendsByPresence(acceptedFriendIds(friendships, userId), presence, now);
  const table = friendTable({ me: userId, picked, friends, room: room.code ? room.people.map((p) => p.user_id) : null });
  const here = new Set(table.seats.flatMap((s) => (s?.here ? [s.id] : [])));
  const inRoom = (id: string) => room.people.find((p) => p.user_id === id);
  const isOn = (id: string) => (here.has(id) ? !!inRoom(id)?.is_connected : isOnline(presence[id], now));

  // `loaded` lives in the store and not here, so the cold wait is only the first fetch of
  // the session: a later visit goes straight to the friends while the refresh happens.
  const view = useLoadPhase(loaded, failed);
  const nobody = view === "content" && friends.length === 0;

  const wentWrong = (e: unknown) => (e instanceof Error ? e.message : t("common.somethingWentWrong"));

  const tap = (id: string) => {
    // While a game is being connected or played there is no table to sit down at.
    if (!room.canHost && !room.waiting) return void viewPlayer(id);
    if (here.has(id)) return setNote(t("friends.alreadyInRoom", { name: person(id).name }));
    const next = sit(table.picked, id, table.free);
    if (next === "full") return setNote(t("friends.allSeatsTaken"));
    setNote(null);
    setProblem(null);
    setPicked(next);
  };

  /** Answering a request. If it doesn't get through, the row is still there and says why. */
  const attempt = (action: Promise<void>) => {
    setProblem(null);
    void action.catch((e: unknown) => setProblem(wentWrong(e)));
  };

  const play = async () => {
    setProblem(null);
    await playWith(table.picked);
    const { status, error } = useOnlineStore.getState();
    if (status === "error") setProblem(error);
  };

  const invite = async () => {
    const ids = table.picked;
    setProblem(null);
    setInviting(true);
    const answers = await Promise.all(
      ids.map((id) =>
        inviteToRoom(id, room.code!, room.stake).then(
          () => null,
          wentWrong,
        ),
      ),
    );
    setInviting(false);
    // Whoever could not be invited stays seated, to be tried again.
    setPicked(ids.filter((_, i) => answers[i] !== null));
    setProblem(answers.find((a) => a !== null) ?? null);
    const went = ids.filter((_, i) => answers[i] === null);
    if (went.length > 0) setNote(went.length === 1 ? t("friends.invitationSent", { name: person(went[0]!).name }) : t("friends.invitationsSent"));
  };

  const [a = "", b = ""] = table.picked.map((id) => person(id).name);
  const pick = (one: string, two: string, three: string) => [one, two, three][table.picked.length - 1] ?? "";
  const keyHeight = Math.round((slim ? 61 : 69) * scale);
  const key = () => {
    if (view !== "content") return null;
    const size = { height: keyHeight, scale };
    switch (table.key) {
      case "add":
        return <TableKey {...size} title={t("friends.addFriend")} detail={t("friends.tableSeatsFour")} onPress={() => openAdd()} />;
      case "play":
        return (
          <TableKey
            {...size}
            title={pick(t("friends.playA11y", { name: a }), t("friends.playWithTwo", { a, b }), t("friends.playWithThree"))}
            detail={plural("friends.sendInvites_one", "friends.sendInvites_other", table.picked.length)}
            working={opening}
            disabled={!room.canHost}
            onPress={() => void play()}
          />
        );
      case "invite":
        return (
          <TableKey
            {...size}
            title={pick(t("friends.inviteName", { name: a }), t("friends.inviteTwo", { a, b }), t("friends.inviteThree"))}
            detail={t("friends.toYourRoom", { code: room.code ?? "" })}
            working={inviting}
            onPress={() => void invite()}
          />
        );
      default:
        return (
          <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: "#C9D1DE", textAlign: "center" }}>
            {table.key === "full" ? t("friends.roomIsFull", { code: room.code ?? "" }) : room.code ? t("friends.tapToInvite", { code: room.code }) : t("friends.tapToSit")}
          </Text>
        );
    }
  };

  const across = Math.min(width, maxWidth ?? width);
  const tile = Math.floor((across - PAGE_SIDE * 2 - GAP * (COLS - 1)) / COLS);
  const dockPad = useDockClearance();

  // No bottom edge: the dock floats over this screen and pays that inset itself. The
  // scrolling part buys its own room back with dockClearance.
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: space.sm }}>
        <PageHead title={t("friends.title")}>
          <SmallKey label={t("common.add")} spoken={t("friends.addFriend")} icon={<PlusGlyph size={14 * scale} />} height={35} textSize={15} scale={scale} onPress={() => openAdd()} />
        </PageHead>

        <View style={{ marginTop: -8 }}>
          <FriendsTable
            k={tableFit({ width: across, slim, scale })}
            seats={table.seats}
            person={person}
            isOn={isOn}
            isBot={(id) => !!inRoom(id)?.is_bot}
            nobody={nobody}
            note={note}
            onSee={(id) => void viewPlayer(id)}
            onAdd={() => openAdd()}
          />
        </View>
        <View style={{ marginTop: 4, marginHorizontal: PAGE_SIDE, gap: 6 }}>
          <WindowProblem scale={scale}>{problem}</WindowProblem>
          <View style={{ minHeight: keyHeight, justifyContent: "center" }}>{key()}</View>
        </View>

        <View
          style={{
            flex: 1,
            marginTop: slim ? 6 : 10,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            overflow: "hidden",
            backgroundImage: "linear-gradient(#2A3242, #191E27)",
            borderTopWidth: 2,
            borderTopColor: "rgba(255,255,255,0.16)",
          }}
        >
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: slim ? 11 : 13, paddingHorizontal: PAGE_SIDE, paddingBottom: space.lg + dockPad }}>
            {requests.map((r) => {
              const who = person(r.requester_user_id);
              return (
                <PersonRow key={r.id} person={who} medal={46} detail={t("friends.wantsFriends")} tone="gold" scale={scale} onOpen={() => void viewPlayer(who.id)}>
                  <SmallKey tone="onGold" label={t("common.accept")} spoken={`${t("common.accept")}, ${who.name}`} scale={scale} onPress={() => attempt(accept(r.id))} />
                  <SmallKey
                    tone="dark"
                    label={t("common.ignore")}
                    spoken={`${t("common.ignore")}, ${who.name}`}
                    scale={scale}
                    onPress={() => void askIgnore(who.name).then((yes) => (yes ? attempt(remove(r.id)) : undefined))}
                  />
                </PersonRow>
              );
            })}

            {view === "stalled" ? (
              <LoadFailed
                message={t("friends.loadFailed")}
                // init(), not refresh(): the likeliest way to reach this card is a sign-in
                // that threw, which only init redoes. It goes on to a refresh when that was
                // the half that failed.
                onRetry={() => void useFriends.getState().init()}
              />
            ) : view === "skeleton" ? (
              <SkeletonGroup label={t("friends.loadingFriends")} style={{ flexDirection: "row", gap: GAP }}>
                {Array.from({ length: COLS }, (_, i) => (
                  <SkeletonBlock key={i} width={tile} height={FRIEND_TILE * scale} rad={FRIEND_TILE_RAD} index={i} style={{ backgroundColor: "rgba(255,255,255,0.08)" }} />
                ))}
              </SkeletonGroup>
            ) : friends.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
                {friends.map((id) => (
                  <FriendTile
                    key={id}
                    person={person(id)}
                    online={isOn(id)}
                    seated={here.has(id) || table.picked.includes(id)}
                    here={here.has(id)}
                    width={tile}
                    scale={scale}
                    onPress={() => tap(id)}
                    onSee={() => void viewPlayer(id)}
                  />
                ))}
                <AddTile width={tile} scale={scale} onPress={() => openAdd()} />
              </View>
            ) : null}

            {sent.map((r) => {
              const who = person(r.addressee_user_id);
              return (
                <PersonRow key={r.id} person={who} medal={40} detail={t("friends.notAnswered")} tone="tile" faded scale={scale} onOpen={() => void viewPlayer(who.id)}>
                  <SmallKey
                    tone="dark"
                    label={t("common.cancel")}
                    spoken={`${t("friends.cancelRequest")}, ${who.name}`}
                    scale={scale}
                    onPress={() => void askCancel(who.name).then((yes) => (yes ? attempt(remove(r.id)) : undefined))}
                  />
                </PersonRow>
              );
            })}

            <InviteCard scale={scale} />
            <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.regular, fontSize: 12.5 * scale, color: palette.mutedSteel, textAlign: "center", paddingHorizontal: 12 }}>
              {t("friends.whenClosed")}
            </Text>
          </ScrollView>
        </View>
      </ContentColumn>

      {adding ? <AddFriendWindow onClose={closeAdd} /> : null}
      {viewing ? <PlayerWindow key={viewing} userId={viewing} onClose={closePlayer} /> : null}
    </SafeAreaView>
  );
}

interface TableKeyProps {
  title: string;
  detail: string;
  height: number;
  scale: number;
  working?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** The white key under the table, with a line about what it does. */
function TableKey({ title, detail, height, scale, working, disabled, onPress }: TableKeyProps) {
  return (
    <WhiteKey height={height} label={`${title}. ${detail}`} working={working} disabled={disabled} onPress={onPress}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.display, fontSize: 19 * scale, color: palette.feltCharcoal }}>
        {title}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: shade(palette.feltCharcoal, 0.35) }}>
        {detail}
      </Text>
    </WhiteKey>
  );
}
