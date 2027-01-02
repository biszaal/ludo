/**
 * The waiting room: the player's own table, and friends who sit down at it.
 *
 * From the top: the code, the table, and the keys. lib/roomTable.ts says who sits where and
 * what the white key does; lib/roomFit.ts how big everything is, so that all of it shows at
 * once on a normal phone. The host can start with two or three. A fourth person starts the
 * game by themselves.
 *
 * Nobody is told who can pay. Balances can only be read by their owner, and showing other
 * players' coins to settle a question of layout would be a worse trade than the error at
 * the start, which names whoever is short.
 *
 * The chat is the game's own. While it is open, and while the emojis are, the table gets
 * smaller and stays in sight above them.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ChatSheet } from "../components/ChatSheet";
import { ConnectionStrip } from "../components/ConnectionStrip";
import { ContentColumn } from "../components/ContentColumn";
import { InviteFriendsWindow } from "../components/InviteFriendsWindow";
import { ModeBadge } from "../components/ModeBadge";
import { PAGE_SIDE, PageHead } from "../components/PageHead";
import { QuickMatchSearch } from "../components/QuickMatchSearch";
import { RoomCode } from "../components/RoomCode";
import { BotsSwitch, EmojiTray, InviteRow, StartKey, TalkRow, WaitLine, trayHeight } from "../components/RoomKeys";
import { RoomTable, type RoomPerson } from "../components/RoomTable";
import { PROBLEM } from "../components/SetupParts";
import { SmallKey } from "../components/SmallKey";
import { TableBackground } from "../components/TableBackground";
import { CHAT_CLOSE_MS, ROOM_SHARE, latestUnread } from "../lib/chatLayout";
import { ROOM_MESSAGES, displayPhrase } from "../lib/chatPhrases";
import { potFor } from "../lib/economy";
import { formatExact } from "../lib/format";
import { relationshipTo } from "../lib/friendship";
import { inviteRoomOnWhatsApp, shareInvite } from "../lib/invite";
import { PANEL_TOP } from "../lib/panel";
import { HEAD, TABLE, roomFit, talkingFit } from "../lib/roomFit";
import { dealtColors, roomKey } from "../lib/roomTable";
import { useLayout } from "../lib/useLayout";
import { confirm } from "../store/confirmStore";
import { useFriends } from "../store/friendsStore";
import { setBackInterceptor } from "../store/navStore";
import { useOnlineStore } from "../store/onlineStore";
import { useProfile } from "../store/profileStore";
import { font, palette, teamColor } from "../theme";
import { colorLabel, plural, useT } from "../i18n";

const SEATS = 4;
/** The table makes room, and comes back. */
const MOVE = { duration: 320, easing: Easing.out(Easing.cubic) };

/** Quick match has no code to share and nobody to start it: it only searches. */
export function LobbyScreen() {
  const quick = useOnlineStore((s) => s.isQuick);
  return quick ? <QuickMatchSearch /> : <WaitingRoom />;
}

function WaitingRoom() {
  const t = useT();
  const { width, height, insets, maxWidth, scale } = useLayout();
  const roomCode = useOnlineStore((s) => s.roomCode);
  const gameId = useOnlineStore((s) => s.gameId);
  const lobby = useOnlineStore((s) => s.lobby);
  const profiles = useOnlineStore((s) => s.profiles);
  const isHost = useOnlineStore((s) => s.isHost);
  const userId = useOnlineStore((s) => s.userId);
  const starting = useOnlineStore((s) => s.starting);
  const error = useOnlineStore((s) => s.error);
  const stake = useOnlineStore((s) => s.stake);
  const mode = useOnlineStore((s) => s.mode);
  const chat = useOnlineStore((s) => s.chat);
  const chatUnread = useOnlineStore((s) => s.chatUnread);
  const bubbles = useOnlineStore((s) => s.latestBubbles);
  const typing = useOnlineStore((s) => s.typing);
  const myAvatar = useProfile((s) => s.avatarId);
  const friendsMe = useFriends((s) => s.userId);
  const friendships = useFriends((s) => s.friendships);
  const { start, leave, sendMessage, sendReaction, retryMessage, reportPlayer, setChatOpen } = useOnlineStore.getState();

  const [wantsBots, setWantsBots] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState<Record<string, number>>({});
  /** What stands in front of the keys. */
  const [open, setOpen] = useState<"chat" | "emojis" | null>(null);
  const talking = open === "chat";

  // The bots a host asked for get seats of their own just before the board is dealt.
  const seated = lobby.filter((p) => !p.is_bot);
  const count = seated.length;
  const free = Math.max(0, SEATS - count);
  // Friendly rooms only. The pot counts every seat and the house pays for the bots', so a
  // host with bots in a coin room would be taking coins from the house. The server refuses
  // it too.
  const canFill = isHost && stake === 0 && free > 0;
  const fill = (wantsBots && canFill) || count < lobby.length;
  const colors = dealtColors(count, gameId, fill);
  const key = roomKey({ isHost, count, fill, starting, failed: !!error });

  const nameOf = (id: string, color: string) => profiles[id]?.display_name ?? color;
  const people = seated.map((p, i): RoomPerson => {
    const rel = relationshipTo(friendships, friendsMe, p.user_id);
    const mine = p.user_id === userId;
    return {
      id: p.user_id,
      name: nameOf(p.user_id, colorLabel(colors[i] ?? p.color)),
      avatar: mine ? myAvatar : (profiles[p.user_id]?.avatar_id ?? null),
      host: p.is_host,
      away: !mine && !p.is_connected,
      friend: mine || !friendsMe || rel.kind === "friends" ? null : rel.kind === "outgoing" ? "asked" : "add",
    };
  });
  const senderOf = (id: string) => {
    const at = seated.findIndex((p) => p.user_id === id);
    const color = at < 0 ? null : (colors[at] ?? seated[at]!.color);
    return { name: nameOf(id, color ? colorLabel(color) : t("game.player")), color: color ? teamColor[color] : palette.mutedSteel, avatar: profiles[id]?.avatar_id ?? null };
  };
  const befriend = (id: string) => {
    const rel = relationshipTo(friendships, friendsMe, id);
    // There is nowhere to say why it failed. The plus simply stays.
    if (rel.kind === "incoming") void useFriends.getState().accept(rel.id).catch(() => {});
    else if (rel.kind === "none") void useFriends.getState().sendRequest(id).catch(() => {});
  };

  // --- Leaving

  // For the host it closes the room for everybody who is in it, so it asks first. Nobody has
  // paid yet, so the question is about the room and not about coins.
  const confirmLeave = useCallback(() => {
    void (async () => {
      const ok = await confirm({
        title: t(isHost ? "lobby.closeRoomTitle" : "lobby.leaveRoomTitle"),
        message: t(isHost ? "lobby.closeRoomBody" : "lobby.leaveRoomBody"),
        confirmLabel: t(isHost ? "lobby.closeRoom" : "lobby.leave"),
        cancelLabel: t("common.stay"),
        destructive: true,
      });
      if (ok) void leave();
    })();
  }, [isHost, leave]);

  // Android's back key closes what is open, and then asks the same as Leave.
  const back = useRef(confirmLeave);
  back.current = open ? () => setOpen(null) : confirmLeave;
  useEffect(() => {
    setBackInterceptor(() => {
      back.current();
      return true;
    });
    return () => setBackInterceptor(null);
  }, []);

  // --- Talking

  useEffect(() => {
    if (!talking) return;
    setChatOpen(true);
    return () => setChatOpen(false);
  }, [talking, setChatOpen]);

  const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (later.current) clearTimeout(later.current);
  }, []);
  /** A quick text closes the chat, and then shows beside the player's own face. */
  const sayAndClose = (text: string) => {
    setOpen(null);
    if (later.current) clearTimeout(later.current);
    later.current = setTimeout(() => sendMessage(text), CHAT_CLOSE_MS);
  };

  const unread = latestUnread(chat, userId, chatUnread);
  const message = unread ? { id: unread.id, text: unread.value, ...senderOf(unread.fromUserId) } : null;
  useEffect(() => {
    // Android reads it from the live region round the message bar.
    if (!message || talking || Platform.OS !== "ios") return;
    AccessibilityInfo.announceForAccessibility(t("chat.unreadA11y", { name: message.name, text: displayPhrase(message.text) }));
    // Once for each message, whatever else changes.
  }, [message?.id]);
  const canTalk = count > 1 || !!unread;

  // --- Room for it all

  const screen = { width, height, top: insets.top, bottom: insets.bottom, maxWidth, scale };
  const fit = roomFit(screen, { bots: isHost && stake === 0, mode: mode !== "classic" });
  const { slim, fits, k } = fit;
  const asks = free > 0 && !!roomCode;
  const under = fit.below + fit.key + fit.gap + (key !== "invite" && asks ? fit.low + fit.gap : 0);
  const trayBottom = fits ? under + fit.talk + fit.gap : fit.below;

  // The table stands between the head and whatever is open. Where it rests is measured.
  const lifted = useSharedValue(0);
  const faded = useSharedValue(0);
  /** The upper edge of what is open. The chat keeps it up to date itself. */
  const edge = useSharedValue(height);
  const from = useSharedValue(0);
  const rest = useSharedValue(height / 2);
  const middleTop = useRef(0);
  const tableTop = useRef(0);
  const tall = TABLE.height * k;
  const settle = () => {
    rest.value = middleTop.current + tableTop.current + tall / 2;
  };
  useEffect(() => {
    if (open) {
      const head = insets.top + HEAD * scale;
      // On a small phone the page's title goes, and the faces get its place.
      from.value = open === "emojis" ? head + fit.code : slim ? insets.top : head;
      if (open === "emojis") edge.value = height - trayBottom - trayHeight(slim, scale);
    }
    lifted.value = withTiming(open && fits ? 1 : 0, MOVE);
    faded.value = withTiming(talking && fits ? 1 : 0, MOVE);
  }, [open, talking, fits]);
  const tableStyle = useAnimatedStyle(() => {
    const { zoom, middle } = talkingFit({ from: from.value, to: edge.value, tall, rest: rest.value });
    return { transform: [{ translateY: (middle - rest.value) * lifted.value }, { scale: 1 + (zoom - 1) * lifted.value }] };
  }, [tall]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: 1 - faded.value }));
  const headStyle = useAnimatedStyle(() => ({ opacity: slim ? 1 - faded.value : 1 }), [slim]);

  // --- Words

  const hostRow = seated.find((p) => p.is_host);
  const hostName = hostRow ? profiles[hostRow.user_id]?.display_name : undefined;
  const startLabel =
    key === "starting"
      ? t("common.starting")
      : key === "startBots"
        ? plural("lobby.startWithBots_one", "lobby.startWithBots_other", free, { people: count })
        : t("lobby.startWith", { count });
  // The host reads the price on the white key. Everybody else reads it here.
  const note = error
    ? error
    : stake === 0
      ? t("lobby.friendlyGame")
      : key === "invite" || key === "wait"
        ? t("lobby.everyonePays", { coins: formatExact(stake) })
        : null;

  const code = <RoomCode code={roomCode} height={fit.code} slim={slim} scale={scale} />;
  const middle = (
    <>
      {/* A friend who came with a code never saw which game was picked. */}
      {mode !== "classic" ? (
        <View style={{ height: fit.note, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <ModeBadge variant={mode} />
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: font.medium, fontSize: 13.5 * scale, color: "#B9C3D6" }}>
            {t(`mode.${mode}Hint`)}
          </Text>
        </View>
      ) : null}
      <View
        onLayout={(e) => {
          tableTop.current = e.nativeEvent.layout.y;
          settle();
        }}
        style={{ alignSelf: "center" }}
      >
        <Animated.View style={tableStyle}>
          <RoomTable
            k={k}
            size={SEATS}
            people={people}
            me={userId}
            colors={colors}
            fill={fill}
            pot={stake > 0 ? potFor(stake, Math.max(count, 2)) : 0}
            onInvite={roomCode ? () => setInviting(true) : undefined}
            onAdd={befriend}
            bubbles={bubbles}
            typing={typing}
            talking={talking}
          />
        </Animated.View>
      </View>
      <Animated.View style={[{ minHeight: fit.note, paddingTop: 2, paddingHorizontal: 6 }, fadeStyle]}>
        {note ? (
          <Text
            accessibilityLiveRegion={error ? "polite" : "none"}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={1.2}
            style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: error ? PROBLEM : "#B9C3D6", textAlign: "center" }}
          >
            {note}
          </Text>
        ) : null}
      </Animated.View>
    </>
  );
  const foot = (
    <View style={{ gap: fit.gap, paddingBottom: fit.below }}>
      {canFill ? <BotsSwitch free={free} on={wantsBots} height={fit.bots} slim={slim} scale={scale} onChange={setWantsBots} /> : null}
      {canTalk ? (
        <View accessibilityLiveRegion={talking ? "none" : "polite"}>
          <TalkRow message={message} unread={message ? chatUnread : 0} height={fit.talk} scale={scale} onChat={() => setOpen("chat")} onEmojis={() => setOpen("emojis")} />
        </View>
      ) : null}
      {asks ? (
        <InviteRow
          main={key === "invite"}
          height={key === "invite" ? fit.key : fit.low}
          slim={slim}
          scale={scale}
          onInvite={() => setInviting(true)}
          // WhatsApp is where most players' families and friends already are. Without it, the
          // phone's share sheet opens with the same words.
          onWhatsApp={() => void inviteRoomOnWhatsApp(roomCode, stake)}
          onLink={() => void shareInvite(roomCode, stake)}
        />
      ) : null}
      {key === "invite" ? null : key === "wait" ? (
        <WaitLine height={fit.key} scale={scale}>
          {hostName ? t("lobby.waitingForHost", { name: hostName }) : t("lobby.waitingHostStart")}
        </WaitLine>
      ) : (
        <StartKey label={startLabel} stake={stake} height={fit.key} scale={scale} working={key === "starting"} onPress={() => void start(fill)} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: insets.top + PANEL_TOP }}>
        <Animated.View style={headStyle}>
          <PageHead title={t("lobby.title")}>
            <SmallKey tone="dark" label={t("lobby.leave")} height={34} textSize={14.5} scale={scale} onPress={confirmLeave} />
          </PageHead>
        </Animated.View>
        {fits ? (
          <>
            <Animated.View pointerEvents={talking ? "none" : "auto"} style={[{ paddingHorizontal: PAGE_SIDE }, fadeStyle]}>
              {code}
            </Animated.View>
            <View
              pointerEvents={open ? "none" : "box-none"}
              onLayout={(e) => {
                middleTop.current = e.nativeEvent.layout.y;
                settle();
              }}
              // Over the keys, so that what somebody says is never behind one.
              style={{ flex: 1, justifyContent: "center", zIndex: 1 }}
            >
              {middle}
              {/* Over the words below the table, so nothing moves when the connection does. */}
              <View pointerEvents="none" style={{ position: "absolute", left: PAGE_SIDE, right: PAGE_SIDE, bottom: 0 }}>
                <ConnectionStrip showErrors={false} />
              </View>
            </View>
            <Animated.View pointerEvents={talking ? "none" : "auto"} style={[{ paddingHorizontal: PAGE_SIDE }, fadeStyle]}>
              {foot}
            </Animated.View>
          </>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: fit.gap }}>
            <View style={{ paddingHorizontal: PAGE_SIDE }}>{code}</View>
            <ConnectionStrip showErrors={false} />
            <View style={{ zIndex: 1 }}>{middle}</View>
            <View style={{ paddingHorizontal: PAGE_SIDE }}>{foot}</View>
          </ScrollView>
        )}
      </ContentColumn>

      {open === "emojis" ? (
        <EmojiTray slim={slim} scale={scale} bottom={trayBottom} side={PAGE_SIDE} maxWidth={maxWidth} onSend={sendReaction} onClose={() => setOpen(null)} />
      ) : null}
      {talking ? (
        <ChatSheet
          events={chat}
          myUserId={userId}
          senderOf={senderOf}
          quick={ROOM_MESSAGES}
          share={ROOM_SHARE}
          top={edge}
          onSend={sendMessage}
          onQuick={sayAndClose}
          onRetry={retryMessage}
          onReport={(id, text) => void reportPlayer(id, text)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {inviting && roomCode ? (
        <InviteFriendsWindow
          roomCode={roomCode}
          stake={stake}
          here={seated.map((p) => p.user_id)}
          invited={invited}
          onInvited={(id) => setInvited((was) => ({ ...was, [id]: Date.now() }))}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </View>
  );
}
