/**
 * Lobby — shows the shareable room code, the pot, who has joined, and (for the
 * host) the Start control. The host can start with 2–3 players or wait; the room
 * auto-starts when a 4th joins. A host cannot start alone.
 *
 * The pot line quotes stake × seats and says plainly that everyone pays at
 * start. It deliberately does NOT show who can afford it: balances are
 * self-read-only under RLS, and surfacing other players' coin counts to settle
 * a UI question would be a worse trade than the start-time error, which names
 * whoever is short and costs nothing until someone actually presses start.
 */

import { ConnectionStrip } from "../components/ConnectionStrip";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TableBackground } from "../components/TableBackground";
import { Button } from "../components/Button";
import { ModeBadge } from "../components/ModeBadge";
import { AvatarGlyph } from "../components/Avatar";
import { AddFriendButton } from "../components/AddFriendButton";
import { SettingRow } from "../components/SettingRow";
import { InviteFriendsSheet } from "../components/InviteFriendsSheet";
import { Surface3D } from "../components/Surface3D";
import { QuickMatchSearch } from "../components/QuickMatchSearch";
import { ChatSheet } from "../components/ChatSheet";
import { TypingDotsRow } from "../components/TypingDots";
import { useOnlineStore } from "../store/onlineStore";
import { setBackInterceptor } from "../store/navStore";
import { confirm } from "../store/confirmStore";
import { seatColors } from "@ludo/engine";
import { CoinGlyph } from "../components/CoinsPill";
import { copyCode, inviteRoomOnWhatsApp, shareInvite } from "../lib/invite";
import { formatCompact } from "../lib/format";
import { potFor } from "../lib/economy";
import { useLayout } from "../lib/useLayout";
import { font, palette, radius, space, teamColor } from "../theme";
import { colorLabel, plural, useT } from "../i18n";


export function LobbyScreen() {
  const t = useT();
  const { isTablet, maxWidth } = useLayout();
  const roomCode = useOnlineStore((s) => s.roomCode);
  const gameId = useOnlineStore((s) => s.gameId);
  const lobby = useOnlineStore((s) => s.lobby);
  const profiles = useOnlineStore((s) => s.profiles);
  const isHost = useOnlineStore((s) => s.isHost);
  const userId = useOnlineStore((s) => s.userId);
  const starting = useOnlineStore((s) => s.starting);
  const error = useOnlineStore((s) => s.error);
  const start = useOnlineStore((s) => s.start);
  const leave = useOnlineStore((s) => s.leave);
  const chat = useOnlineStore((s) => s.chat);
  const chatUnread = useOnlineStore((s) => s.chatUnread);
  const latestBubbles = useOnlineStore((s) => s.latestBubbles);
  const typing = useOnlineStore((s) => s.typing);
  const sendMessage = useOnlineStore((s) => s.sendMessage);
  const retryMessage = useOnlineStore((s) => s.retryMessage);
  const reportPlayer = useOnlineStore((s) => s.reportPlayer);
  const notifyTyping = useOnlineStore((s) => s.notifyTyping);
  const setChatOpenInStore = useOnlineStore((s) => s.setChatOpen);

  const [chatOpen, setChatOpen] = useState(false);
  const chatDraft = useRef("");
  useEffect(() => {
    setChatOpenInStore(chatOpen);
    return () => setChatOpenInStore(false);
  }, [chatOpen, setChatOpenInStore]);

  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);
  const handleCopy = async (code: string) => {
    await copyCode(code);
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1800);
  };

  const isQuick = useOnlineStore((s) => s.isQuick);
  const stake = useOnlineStore((s) => s.stake);
  const mode = useOnlineStore((s) => s.mode);

  // Leaving is one tap from both the header button and Android back, and for a
  // host it closes the room out from under everyone already waiting in it — so
  // it asks first. Nothing is staked yet (friend rooms collect at start), so the
  // question is about the room, not coins.
  const confirmLeave = useCallback(() => {
    // Quick match renders QuickMatchSearch instead of this screen; cancelling a
    // search is cheap and the entry is refunded, so it just backs out.
    if (isQuick) {
      leave();
      return;
    }
    void (async () => {
      const ok = await confirm({
        title: isHost ? t("lobby.closeRoomTitle") : t("lobby.leaveRoomTitle"),
        message: isHost
          ? t("lobby.closeRoomBody")
          : t("lobby.leaveRoomBody"),
        confirmLabel: isHost ? t("lobby.closeRoom") : t("lobby.leave"),
        cancelLabel: t("common.stay"),
        destructive: true,
      });
      if (ok) leave();
    })();
  }, [isHost, isQuick, leave]);

  // Android back = leave the room (clears presence + subscription), not a bare
  // pop — through the same confirmation as the button.
  useEffect(() => {
    setBackInterceptor(() => {
      if (chatOpen) setChatOpen(false);
      else confirmLeave();
      return true;
    });
    return () => setBackInterceptor(null);
  }, [confirmLeave, chatOpen]);

  const [fillWithBots, setFillWithBots] = useState(false);
  const [inviting, setInviting] = useState(false);

  const full = lobby.length >= 4;
  // Friendly rooms only. The pot counts every seat and the house funds the bot
  // ones, so a host who could summon bots into a staked room would be farming
  // the house — opStart refuses it too, this just doesn't offer it.
  const canFill = stake === 0 && !full;
  const fill = fillWithBots && canFill;
  // Filling supplies the opponents, so it also lets a host who is still alone
  // start — the 2-player floor is about having someone to play against.
  const canStart = isHost && (lobby.length >= 2 || fill) && !starting;
  const emptySlots = Math.max(0, 4 - lobby.length);
  // Preview the colors the game will actually use — the same rotation the
  // server deals from the game id, so the lobby doesn't promise pawns nobody
  // gets. With bots filling a two-person room the deal also moves the guest
  // onto the diagonal (the humans face each other), so preview that too.
  const fourUp = seatColors(4, gameId);
  const previewColors =
    fill && lobby.length === 2 ? [fourUp[0]!, fourUp[2]!] : seatColors(lobby.length, gameId);

  /** Who said it, as the seat they hold. */
  const senderOf = (uid: string) => {
    const seat = lobby.find((p) => p.user_id === uid);
    if (!seat) return { name: t("game.player"), color: palette.mutedSteel };
    const name = profiles[seat.user_id]?.display_name ?? colorLabel(seat.color);
    return { name, color: teamColor[seat.color] };
  };

  // Quick match: no shareable code, no start button — just the search state.
  // The game starts on its own the moment the table fills.
  if (isQuick) return <QuickMatchSearch />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      {/* Code, seat list and the start block do not fit a landscape phone.
          flexGrow leaves the space-between layout untouched wherever it fits
          and scrolls rather than clipping where it doesn't.
          A tablet has far more room than this needs, so there it keeps to the
          app's column and stays together: the auto margins under the header and
          the start block put the spare height around it, not through it. */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          width: "100%",
          maxWidth,
          alignSelf: "center",
          paddingHorizontal: space.xl,
          paddingTop: space.sm,
          // The start block's own margin is spoken for on a tablet.
          paddingBottom: isTablet ? space.lg : 0,
          justifyContent: "space-between",
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: isTablet ? "auto" : 0 }}>
          <Text style={{ fontFamily: font.display, fontSize: 22, color: palette.porcelain }}>{t("lobby.title")}</Text>
          <Button label={t("lobby.leave")} onPress={confirmLeave} variant="ghost" />
        </View>

        {/* Everyone in the room should know what they are about to play,
            above all a friend who joined by code and never saw the picker. */}
        {mode !== "classic" ? (
          <View style={{ alignItems: "center", gap: space.xs, marginTop: space.md }}>
            <ModeBadge variant={mode} />
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel }}>{t(`mode.${mode}Hint`)}</Text>
          </View>
        ) : null}

        {/* Share code */}
        <View style={{ alignItems: "center", gap: space.sm, marginTop: space.lg }}>
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel }}>{t("lobby.shareThisCode")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("lobby.copyRoomCode")}
            disabled={!roomCode}
            onPress={() => {
              if (roomCode) void handleCopy(roomCode);
            }}
          >
            {({ pressed }) => (
              <Surface3D rad={radius.lg} faceColor={palette.liftedSlate} pressed={pressed} faceStyle={{ paddingHorizontal: space.xl, paddingVertical: space.md }}>
                <Text style={{ fontFamily: font.mono, fontSize: 48, color: palette.porcelain, letterSpacing: 10 }}>{roomCode ?? "----"}</Text>
              </Surface3D>
            )}
          </Pressable>
          <Text style={{ fontFamily: font.regular, fontSize: 14, color: copied ? palette.porcelain : palette.mutedSteel }}>
            {copied ? t("common.copiedToClipboard") : t("lobby.tapCodeToCopy")}
          </Text>
          {roomCode ? (
            <View style={{ alignSelf: "stretch", gap: space.sm }}>
              {/* WhatsApp first: it is where most players' families and friend
                  groups already are, and a new player has no in-app friends
                  yet. It falls back to the share sheet without WhatsApp. */}
              <Button label={t("invite.whatsapp")} onPress={() => void inviteRoomOnWhatsApp(roomCode, stake)} />
              {/* Any other app (Messenger, Viber, IMO, SMS): the OS share sheet
                  with the same code and link. */}
              <Button label={t("invite.shareLink")} variant="ghost" onPress={() => void shareInvite(roomCode, stake)} />
              {/* Opens the friends list in place. It used to go straight to the
                  OS share sheet, so inviting an in-app friend meant leaving the
                  lobby for the Friends screen to invite them back to it. */}
              <Button label={t("lobby.inviteFriends")} variant="ghost" onPress={() => setInviting(true)} />
            </View>
          ) : null}
        </View>

        {/* The pot. Quoted for the table as it stands, so it grows visibly as
            friends arrive rather than jumping at start. */}
        <View style={{ alignItems: "center", gap: 2, marginTop: space.md }}>
          {stake > 0 ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <CoinGlyph size={16} />
                <Text style={{ fontFamily: font.mono, fontSize: 18, color: "#F5C542" }}>
                  {formatCompact(potFor(stake, Math.max(lobby.length, 2)))}
                </Text>
                <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel }}>{t("lobby.pot")}</Text>
              </View>
              <Text style={{ fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel }}>
                {t("lobby.everyonePays", { coins: formatCompact(stake) })}
              </Text>
            </>
          ) : (
            <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel }}>
              {t("lobby.friendlyGame")}
            </Text>
          )}
        </View>

        {/* Players */}
        <View style={[{ gap: space.sm }, isTablet ? { marginVertical: space.xxl } : { flexGrow: 1, justifyContent: "center" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel }}>
              {t("game.players").toUpperCase()} ({lobby.length}/4)
            </Text>
            {lobby.some((p) => !p.is_bot && p.user_id !== userId) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("chat.title")}
                onPress={() => setChatOpen(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.xs,
                  paddingHorizontal: space.md,
                  paddingVertical: space.xs,
                  borderRadius: radius.pill,
                  backgroundColor: palette.liftedSlate,
                }}
              >
                <Text style={{ fontFamily: font.semibold, fontSize: 13, color: palette.porcelain }}>{t("chat.title")}</Text>
                {chatUnread > 0 ? (
                  <View style={{ minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: teamColor.red, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: font.semibold, fontSize: 11, color: "#FFFFFF" }}>{chatUnread > 9 ? "9+" : chatUnread}</Text>
                  </View>
                ) : null}
              </Pressable>
            ) : null}
          </View>
          {lobby.map((p, i) => {
            const color = previewColors[i] ?? p.color;
            // A filled bot seat is a colour and a tag, never a name and a face.
            // Its identity comes from a pool kept apart from the hidden
            // quick-match one (0062); showing a borrowed name here is how a
            // player would learn to spot the same name in matchmaking.
            const profile = p.is_bot ? undefined : profiles[p.user_id];
            const said = latestBubbles[p.user_id];
            const isTyping = !p.is_bot && p.user_id !== userId && p.user_id in typing;
            return (
              <Surface3D
                key={p.id}
                edge={2}
                faceStyle={{ flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md }}
              >
                {/* The seat's colour rings the face, so who sits where reads at a glance. */}
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: radius.pill,
                    borderWidth: 3,
                    borderColor: teamColor[color],
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: palette.liftedSlate,
                  }}
                >
                  {profile ? (
                    <AvatarGlyph id={profile.avatar_id} size={34} />
                  ) : (
                    <View style={{ width: 18, height: 18, borderRadius: radius.pill, backgroundColor: teamColor[color] }} />
                  )}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 16, color: palette.porcelain }}>
                    {profile?.display_name ?? colorLabel(color)}
                  </Text>
                  {/* One fixed-height line, so a message or the typing dots
                      arriving never moves the rows below. */}
                  <View style={{ height: 18, justifyContent: "center" }}>
                    {isTyping ? (
                      <TypingDotsRow />
                    ) : said?.kind === "text" ? (
                      <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 13, color: palette.porcelain }}>
                        {said.value}
                      </Text>
                    ) : said?.kind === "reaction" ? (
                      <Text numberOfLines={1} style={{ fontSize: 13 }}>{said.value}</Text>
                    ) : profile ? (
                      <Text style={{ fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel }}>{colorLabel(color)}</Text>
                    ) : null}
                  </View>
                </View>
                {p.is_bot ? <Tag label={t("lobby.bot")} /> : null}
                {!p.is_bot && !p.is_connected && p.user_id !== userId ? <Tag label={t("lobby.away")} /> : null}
                {p.user_id === userId ? <Tag label={t("lobby.you")} /> : null}
                {p.is_host ? <Tag label={t("lobby.host")} /> : null}
                {/* No friend request to a bot. */}
                {p.user_id !== userId && !p.is_bot ? <AddFriendButton userId={p.user_id} /> : null}
              </Surface3D>
            );
          })}
          {Array.from({ length: emptySlots }, (_unused, i) => (
            <View
              key={`empty-${i}`}
              style={{ flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: palette.hairline, borderStyle: "dashed" }}
            >
              <View style={{ width: 18, height: 18, borderRadius: radius.pill, backgroundColor: palette.liftedSlate }} />
              <Text style={{ fontFamily: font.regular, fontSize: 15, color: palette.mutedSteel }}>{t("lobby.waitingForPlayer")}</Text>
            </View>
          ))}
        </View>

        {/* Start / wait */}
        <View style={{ gap: space.sm, marginBottom: isTablet ? "auto" : space.lg }}>
          <ConnectionStrip showErrors={false} />
          {error ? <Text style={{ fontFamily: font.regular, fontSize: 13, color: teamColor.red, textAlign: "center" }}>{error}</Text> : null}
          {isHost ? (
            <>
              {/* Waiting on a fourth who isn't coming is the common case here,
                  so the host can fill the empty chairs with bots instead. They
                  are labelled for everyone (unlike quick match's hidden
                  fill-ins) — in a private room an unexplained extra name would
                  read as a stranger walking in. */}
              {canFill ? (
                <SettingRow
                  label={plural("lobby.fill_one", "lobby.fill_other", emptySlots)}
                  hint={t("lobby.botsVisibleHint")}
                  value={fillWithBots}
                  onChange={setFillWithBots}
                />
              ) : null}
              <Button
                label={
                  starting || full
                    ? t("common.starting")
                    : fill
                      ? plural("lobby.startWithBots_one", "lobby.startWithBots_other", emptySlots, { people: lobby.length })
                      : lobby.length < 2
                        ? t("lobby.needTwoPlayers")
                        : t("lobby.startWith", { count: lobby.length })
                }
                onPress={() => void start(fill)}
                disabled={!canStart}
              />
              <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
                {fill
                  ? t("lobby.botsFillSeats")
                  : stake > 0 && !full
                    ? t("lobby.botsFriendlyOnly")
                    : t("lobby.startsWhenFull")}
              </Text>
            </>
          ) : (
            <Text style={{ fontFamily: font.medium, fontSize: 15, color: palette.porcelain, textAlign: "center" }}>
              {t("lobby.waitingHostStart")}
            </Text>
          )}
        </View>
      </ScrollView>

      {chatOpen ? (
        <ChatSheet
          events={chat}
          myUserId={userId}
          senderOf={senderOf}
          turn={{ mine: false, name: null, color: "blue", clock: null, action: null, onTakeOver: null }}
          initialDraft={chatDraft.current}
          onDraftChange={(draft) => {
            chatDraft.current = draft;
          }}
          onTyping={notifyTyping}
          onSend={sendMessage}
          onQuick={(text) => {
            setChatOpen(false);
            sendMessage(text);
          }}
          onRetry={retryMessage}
          onReport={(uid, message) => void reportPlayer(uid, message)}
          onRoll={() => setChatOpen(false)}
          onClose={() => setChatOpen(false)}
        />
      ) : null}

      {inviting && roomCode ? (
        <InviteFriendsSheet
          roomCode={roomCode}
          stake={stake}
          seatedUserIds={lobby.map((p) => p.user_id)}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Tag({ label }: { label: string }) {
  return (
    <View style={{ paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: palette.liftedSlate }}>
      <Text style={{ fontFamily: font.medium, fontSize: 12, color: palette.mutedSteel }}>{label}</Text>
    </View>
  );
}
