/**
 * Online game screen — wires the shared GameView to the online store. Input is
 * enabled only on the local player's turn. Seats show profile names/avatars
 * when a profile row exists (color labels otherwise — which is what a labelled
 * friend-room bot always gets). A rematch is proposed
 * from the results overlay and voted on by everyone still seated; the
 * accepters are dealt the new board.
 */

import { useEffect } from "react";
import { AppState, View } from "react-native";
import { ConnectionStrip } from "../components/ConnectionStrip";
import { DealingOverlay } from "../components/DealingOverlay";
import { GameView } from "../components/GameView";
import { useOnlineStore } from "../store/onlineStore";
import { useProfile } from "../store/profileStore";
import { colorLabel, useT } from "../i18n";
import { shortName } from "../lib/format";
import { isForeground, reportBoardShown } from "../lib/boardShown";
import { setConnected } from "../net/api";


export function OnlineGameScreen() {
  const t = useT();
  const state = useOnlineStore((s) => s.state);
  const lobby = useOnlineStore((s) => s.lobby);
  const validMoves = useOnlineStore((s) => s.validMoves);
  const lastRoll = useOnlineStore((s) => s.lastRoll);
  const rollSeq = useOnlineStore((s) => s.rollSeq);
  const message = useOnlineStore((s) => s.message);
  const news = useOnlineStore((s) => s.news);
  const myPlayerId = useOnlineStore((s) => s.myPlayerId);
  const profiles = useOnlineStore((s) => s.profiles);
  const roll = useOnlineStore((s) => s.roll);
  const selectToken = useOnlineStore((s) => s.selectToken);
  const reportPlayer = useOnlineStore((s) => s.reportPlayer);
  const rematchProposal = useOnlineStore((s) => s.rematchProposal);
  const rematchNotice = useOnlineStore((s) => s.rematchNotice);
  const proposeRematch = useOnlineStore((s) => s.proposeRematch);
  const answerRematch = useOnlineStore((s) => s.answerRematch);
  const leave = useOnlineStore((s) => s.leave);
  const userId = useOnlineStore((s) => s.userId);
  const chat = useOnlineStore((s) => s.chat);
  const chatUnread = useOnlineStore((s) => s.chatUnread);
  const latestBubbles = useOnlineStore((s) => s.latestBubbles);
  const typing = useOnlineStore((s) => s.typing);
  const notifyTyping = useOnlineStore((s) => s.notifyTyping);
  const sendReaction = useOnlineStore((s) => s.sendReaction);
  const sendMessage = useOnlineStore((s) => s.sendMessage);
  const retryMessage = useOnlineStore((s) => s.retryMessage);
  const setChatOpen = useOnlineStore((s) => s.setChatOpen);
  const turnSeq = useOnlineStore((s) => s.turnSeq);
  const turnStartedAt = useOnlineStore((s) => s.turnStartedAt);
  // The server's clock for this turn, not an assumed one: an away seat gets a
  // short one, and the ring has to sweep over what the room is actually waiting.
  const turnSeconds = useOnlineStore((s) => s.turnSeconds);
  const autoPilot = useOnlineStore((s) => s.autoPilot);
  const bustHold = useOnlineStore((s) => s.bustHold);
  const dealing = useOnlineStore((s) => s.dealing);
  const takeControl = useOnlineStore((s) => s.takeControl);
  const stake = useOnlineStore((s) => s.stake);
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatarId);
  const myDiceSkin = useProfile((s) => s.diceSkinId);
  const firstRollDone = useProfile((s) => s.firstRollDone);
  const markFirstRollDone = useProfile((s) => s.markFirstRollDone);

  // Once the board is really in front of the player (active, dealing cover
  // lifted), say so once: lib/boardShown.ts and migration 0099.
  const gameId = state?.gameId;
  const boardUp = state?.status === "active" && !dealing;
  useEffect(() => {
    if (!boardUp || !gameId || !userId) return;
    reportBoardShown(
      gameId,
      isForeground(AppState.currentState),
      (id) => void setConnected(id, userId, true).catch(() => {}),
    );
  }, [boardUp, gameId, userId]);

  if (!state) return null;

  const myTurn = state.status === "active" && state.currentTurnPlayerId === myPlayerId;
  const active = state.players.find((p) => p.id === state.currentTurnPlayerId)!;
  const myColor = state.players.find((p) => p.id === myPlayerId)?.color;

  const profileOf = (playerId: string) => {
    const player = state.players.find((p) => p.id === playerId);
    return player ? profiles[player.userId] : undefined;
  };

  /**
   * Is this seat mine? Checked against the auth user id as well as myPlayerId.
   *
   * myPlayerId is a per-game handle handed out at join time; userId comes
   * straight from the session and can't drift. When only the handle was
   * consulted and it didn't line up, my own seat fell through to the
   * "stranger" branch below — no local profile, and if the profiles cache
   * hadn't picked my row up either, the chip rendered a bare color disc
   * labelled "Red"/"Yellow" while everyone else's showed normally.
   */
  const isMe = (playerId: string): boolean => {
    if (playerId === myPlayerId) return true;
    const player = state.players.find((p) => p.id === playerId);
    return !!userId && player?.userId === userId;
  };

  // Presence comes from the live players table (fresh via realtime), not the
  // game-state snapshot. Never flag my own seat.
  const offlineOf = (playerId: string): boolean => {
    const player = state.players.find((p) => p.id === playerId);
    if (!player || isMe(playerId)) return false;
    const row = lobby.find((l) => l.user_id === player.userId);
    return row ? !row.is_connected : false;
  };

  // Gone for good (explicit leave or idled out) — from the authoritative state.
  const leftOf = (playerId: string): boolean =>
    !!state.players.find((p) => p.id === playerId)?.hasLeft;

  // Every computer opponent is labelled through the live players row.
  const botOf = (playerId: string): boolean => {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return false;
    return lobby.find((l) => l.user_id === player.userId)?.is_bot ?? false;
  };

  return (
    // The overlay sits OVER a fully rendered board rather than replacing it, so
    // the table is already there when the cover lifts — no second layout pass,
    // and nothing pops in. It also swallows taps, which is the point: the die
    // underneath is not ready to be rolled yet.
    <View style={{ flex: 1 }}>
    <GameView
      inviteFriendsAfter
      state={state}
      validMoves={validMoves}
      lastRoll={lastRoll}
      rollSeq={rollSeq}
      // Spoken, never drawn, so it says who by name rather than by colour.
      message={myTurn || news ? message : t("status.waitingFor", { name: shortName(profileOf(active.id)?.display_name ?? colorLabel(active.color)) })}
      news={news}
      note={autoPilot ? t("game.autopilot") : null}
      canAct={myTurn && !autoPilot && !bustHold}
      bustHold={bustHold}
      onRoll={() => {
        // GameView only calls this for a die that is the player's to roll.
        markFirstRollDone();
        void roll();
      }}
      firstRollDone={firstRollDone}
      onSelectToken={(id) => void selectToken(id)}
      onLeave={leave}
      confirmLeave
      rematch={{
        proposal: rematchProposal,
        myUserId: userId,
        notice: rematchNotice,
        onPropose: () => void proposeRematch(),
        onAnswer: (accept) => void answerRematch(accept),
      }}
      // A labelled bot has no identity to show, on purpose: null here falls
      // through to the seat's colour ("Red", "Blue") and a plain colour disc,
      // which is all a friend-room fill-in should ever be. Its pooled identity
      // carries no profile row either (0062) — this is the second lock on the
      // same door, so the seat reads as a colour even if a row ever appears.
      nameFor={(playerId) =>
        botOf(playerId) ? null : ((isMe(playerId) ? myName : null) ?? profileOf(playerId)?.display_name ?? null)}
      // Local-first for my own seat (like nameFor / diceSkinFor): my profile row
      // may not be in the fetched cache yet, and I always know my own avatar.
      avatarFor={(playerId) =>
        botOf(playerId) ? null : isMe(playerId) ? myAvatar : (profileOf(playerId)?.avatar_id ?? null)}
      // Flags (0083) come from the profile row for everyone, me included: the
      // server sets the country, so there is no local copy to prefer. A labelled
      // friend-room bot stays colour-only, like its name.
      countryFor={(playerId) => (botOf(playerId) ? null : (profileOf(playerId)?.country ?? null))}
      // Local-first for my own seat: the profiles cache is fetched once per
      // user per session and skips users already cached (onlineStore's
      // fetchProfiles), so it can go stale if I re-equip a skin mid-session.
      // Human opponents carry an ordinary profiles
      // row — resolves the same way a name or avatar does.
      diceSkinFor={(playerId) =>
        botOf(playerId) ? null : isMe(playerId) ? myDiceSkin : (profileOf(playerId)?.dice_skin ?? null)}
      offlineFor={offlineOf}
      leftFor={leftOf}
      botFor={botOf}
      turnTimer={state.status === "active" ? { seq: turnSeq, seconds: turnSeconds, startedAt: turnStartedAt } : null}
      autoPilot={autoPilot && myPlayerId ? { playerId: myPlayerId, onTakeControl: takeControl } : null}
      notice={<ConnectionStrip />}
      stake={stake}
      viewColor={myColor}
      chat={{
        events: chat,
        unread: chatUnread,
        latestBubbles,
        myUserId: userId,
        typingUserIds: Object.keys(typing),
        onTyping: notifyTyping,
        onSendReaction: sendReaction,
        onSendMessage: sendMessage,
        onRetryMessage: retryMessage,
        onReport: (userId, message) => void reportPlayer(userId, message),
        onOpenChange: setChatOpen,
      }}
    />
    {dealing ? <DealingOverlay /> : null}
    </View>
  );
}
