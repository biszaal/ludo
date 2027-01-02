/**
 * Full-screen results. Fades in after a beat so the winning move finishes on
 * the board first. Winner block up top, ranked rows, then Rematch/Home in the
 * thumb zone. Confetti bursts once in the winner's color + Porcelain + a tint.
 *
 * Two modes. Normally this is the end of the match (status === "finished") and
 * every row is settled. In `live` mode a player who has brought all four tokens
 * home has opened it early, while the rest of the table is still racing: their
 * own placement is banked and readable right now, so they never have to sit out
 * the remaining minor places to find out where they came. Everything that isn't
 * settled yet then says so — no projected payouts on seats still playing, no
 * confetti (that belongs to the final whistle), and no Rematch, because there
 * is no match to re-run until this one ends.
 *
 * Online, Rematch is a proposal rather than a command (see lib/rematch.ts): the
 * button opens it, everyone still seated answers, and the accepters get dealt a
 * fresh board. While one is standing the thumb zone becomes the ballot — who
 * has answered, how long is left, and the two buttons that are now the whole
 * question.
 */

import { useEffect, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import type { GameState } from "@ludo/engine";
import { Button } from "./Button";
import { Confetti } from "./Confetti";
import { AvatarGlyph } from "./Avatar";
import { AddFriendButton } from "./AddFriendButton";
import { ComeBackTomorrow } from "./ComeBackTomorrow";
import { Surface3D } from "./Surface3D";
import { arrive } from "../lib/arrive";
import { computeStandings, tokensToWin } from "../lib/standings";
import { eligibleSeats, type Proposal } from "../lib/rematch";
import { payoutSplit } from "../lib/economy";
import { useLayout } from "../lib/useLayout";
import { font, palette, radius, space, teamColor, teamTint } from "../theme";
import { colorLabel, joinsLetters, placeShort, useLocale, useT } from "../i18n";
import { flagEmoji } from "../lib/flags";
import type { HomeSheet } from "../store/homeSheetStore";


/** Online rematch voting. Omitted in local play, where Rematch just restarts. */
export interface RematchVoting {
  /** The standing proposal, or null when nobody has opened one. */
  proposal: Proposal | null;
  /** This device's auth user id — which of the ballot's seats is mine. */
  myUserId: string | null;
  /** Why the last proposal produced no game, if it didn't. */
  notice: string | null;
  /** Open a proposal (also counts as this seat's yes). */
  onPropose: () => void;
  /** Answer the standing proposal. */
  onAnswer: (accept: boolean) => void;
}

interface ResultsOverlayProps {
  state: GameState;
  /** Display name for a seat; defaults to the color label. */
  nameFor?: (playerId: string) => string | null;
  /** Avatar id for a seat (null → color chip). */
  avatarFor?: (playerId: string) => string | null;
  /** ISO country for the flag before each name (0083). */
  countryFor?: (playerId: string) => string | null;
  /** Hidden when undefined (local play with no previous setup to repeat).
   *  Ignored when `rematch` is supplied — online, the button opens a vote. */
  onRematch?: () => void;
  /** Online: turn Rematch into a proposal every remaining seat votes on. */
  rematch?: RematchVoting;
  /** Shown under the buttons (e.g. "Waiting for the host…"). */
  footnote?: string | null;
  /** Online only: offer "Add friend" on other players (real auth users). */
  canAddFriends?: boolean;
  /** Coins each seat staked (0/undefined = friendly game, no payout lines). */
  stake?: number;
  /** The match is still running and a finished seat opened this early: rank
   *  only what is banked, and offer the way back to the board. */
  live?: boolean;
  /** `live` only: return to watching the rest of the match. */
  onBackToGame?: () => void;
  /** Entry delay (ms) — long by default so the winning move lands on the board
   *  first; short when revealed from the celebration screen (a tapped button
   *  must answer immediately). */
  enterDelayMs?: number;
  /** The viewer won: offer "Challenge a friend" (shares their friend link). */
  onChallenge?: () => void;
  /** Open a free room and send its link on WhatsApp. Shown in the secondary
   *  slot when Challenge a friend isn't (the winner has that one), so the
   *  column never grows by a button. */
  onPlayWithFriends?: () => void;
  /** Leave for Home and open the chest or spin sheet there (homeSheetStore). */
  onCollect?: (sheet: HomeSheet) => void;
  onHome: () => void;
}

export function ResultsOverlay({ state, nameFor, avatarFor, countryFor, onRematch, rematch, footnote, canAddFriends = false, stake = 0, live = false, onBackToGame, enterDelayMs = 900, onChallenge, onPlayWithFriends, onCollect, onHome }: ResultsOverlayProps) {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  const userIdOf = (playerId: string) => state.players.find((p) => p.id === playerId)?.userId ?? null;
  const { width, height } = useWindowDimensions();
  const { maxWidth } = useLayout();
  // Keep the standings + buttons in a readable centered column on a tablet
  // instead of stretching them across the whole screen.
  const col = { width: "100%" as const, maxWidth, alignSelf: "center" as const };
  const standings = computeStandings(state);
  const goal = tokensToWin(state);
  // Seats whose placement is banked. Live, everyone else is still racing, and
  // their rank/payout is a guess this screen has no business making.
  const placed = new Set(state.finishedOrder ?? []);
  // What each place is actually credited — see payoutSplit. Index 0 is the
  // winner, so a row at rank N reads shares[N - 1].
  const shares = payoutSplit(stake, state.players.length);
  const winner = standings[0]!;
  const winnerName = nameFor?.(winner.playerId) ?? colorLabel(winner.color);
  const winnerAvatar = avatarFor?.(winner.playerId) ?? null;

  return (
    <Animated.View
      entering={arrive(FadeIn.delay(enterDelayMs).duration(450))}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        // Above the game HUD — the corner-chip rows carry zIndex (for chat
        // bubbles) and would otherwise draw over this overlay on iOS.
        zIndex: 40,
        backgroundColor: "rgba(20,23,28,0.94)",
      }}
    >
      {/* The burst is the final whistle — a mid-match peek at the standings
          doesn't get one. */}
      {live ? null : (
        <Confetti
          width={width}
          height={height}
          originX={width / 2}
          originY={height * 0.3}
          // Staked wins rain coin golds; friendly wins burst in the winner's color.
          colors={
            stake > 0
              ? ["#F5C542", "#FFE08A", "#C8951B"]
              : [teamColor[winner.color], palette.porcelain, teamTint[winner.color]]
          }
        />
      )}

      {/* Scrolls only when it must. On a tall phone the content is shorter
          than the screen and lays out as before (winner top, actions bottom);
          on a small one (iPhone SE, 360x640 Android, large text) the actions
          used to run off the bottom and the rows overlapped the text above. */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", paddingHorizontal: space.xl, gap: space.md }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
      {/* Winner block. Less air above it on a short screen. */}
      <Animated.View entering={arrive(FadeInDown.delay(enterDelayMs + 150).duration(320).easing(Easing.out(Easing.cubic)))} style={{ alignItems: "center", marginTop: height * (height < 760 ? 0.06 : 0.14), gap: space.md }}>
        {winnerAvatar ? (
          <AvatarGlyph id={winnerAvatar} size={72} />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: radius.pill,
              backgroundColor: teamColor[winner.color],
              borderWidth: 3,
              borderColor: palette.porcelain,
            }}
          />
        )}
        <View
          style={{
            paddingHorizontal: space.md,
            paddingVertical: 3,
            borderRadius: radius.pill,
            backgroundColor: palette.porcelain,
          }}
        >
          <Text style={{ fontFamily: font.semibold, fontSize: 12, letterSpacing: joinsLetters(locale) ? 0 : 1, color: palette.feltCharcoal }}>{placeShort(1).toUpperCase()}</Text>
        </View>
        <Text style={{ fontFamily: font.display, fontSize: 26, color: palette.porcelain }}>{winnerName}</Text>
        <Text style={{ fontFamily: font.medium, fontSize: 15, color: palette.mutedSteel }}>
          {stake > 0 ? t("results.takesTopShare", { coins: shares[0] ?? 0 }) : t("results.winsGame")}
        </Text>
        {live ? (
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
            {t("results.stillRacing")}
          </Text>
        ) : null}
      </Animated.View>

      {/* Ranked rows (2nd onward — the winner is the block above). Players who
          left rank last with a "Left" tag instead of a placement. */}
      <View style={{ gap: space.sm, ...col }}>
        {standings.slice(1).map((s) => {
          const gone = !!state.players.find((p) => p.id === s.playerId)?.hasLeft;
          // Live: this seat hasn't come home yet, so it has no place and no
          // share — only the progress you can see on the board behind you.
          const racing = live && !gone && !placed.has(s.playerId);
          return (
            <Surface3D
              key={s.playerId}
              edge={2}
              faceStyle={{
                flexDirection: "row",
                alignItems: "center",
                gap: space.md,
                paddingVertical: space.sm,
                paddingHorizontal: space.md,
                opacity: gone ? 0.55 : racing ? 0.75 : 1,
              }}
            >
              <Text style={{ fontFamily: font.mono, fontSize: 14, color: palette.mutedSteel, width: 36 }}>
                {gone || racing ? "—" : placeShort(s.rank)}
              </Text>
              <View style={{ width: 12, height: 12, borderRadius: radius.pill, backgroundColor: teamColor[s.color] }} />
              <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 15, color: palette.porcelain }}>
                {(() => {
                  const flag = flagEmoji(countryFor?.(s.playerId));
                  return flag ? `${flag} ` : "";
                })()}
                {nameFor?.(s.playerId) ?? colorLabel(s.color)}
              </Text>
              {!gone && canAddFriends && userIdOf(s.playerId) ? <AddFriendButton userId={userIdOf(s.playerId)!} /> : null}
              <Text
                style={{
                  fontFamily: font.mono,
                  fontSize: 13,
                  // A paid place is the point of playing a losing game out —
                  // give it the winner's colour rather than the loss grey.
                  color: !gone && !racing && stake > 0 && (shares[s.rank - 1] ?? 0) > 0 ? palette.porcelain : palette.mutedSteel,
                }}
              >
                {gone
                  ? t("game.left")
                  : racing
                    ? `${s.finished}/${goal}`
                    : stake > 0
                      ? (shares[s.rank - 1] ?? 0) > 0
                        ? `+${shares[s.rank - 1]}`
                        : `−${stake}`
                      : `${s.finished}/${goal}`}
              </Text>
            </Surface3D>
          );
        })}
      </View>

      {/* Actions — the ballot when this is an online room, where Rematch has to
          be agreed rather than announced. Live there is nothing to rematch yet;
          the offer is to go back and watch the finish, or take the place you
          have already earned and go. */}
      <View style={{ gap: space.sm, marginBottom: space.xxl, ...col }}>
        {live ? (
          onBackToGame ? <Button label={t("game.watchTheRest")} onPress={onBackToGame} /> : null
        ) : rematch ? (
          <RematchBallot state={state} rematch={rematch} nameFor={nameFor} avatarFor={avatarFor} />
        ) : onRematch ? (
          <Button label={t("game.rematch")} onPress={onRematch} />
        ) : null}
        {onChallenge && !live ? (
          // The proudest moment in the app: the primary action when there is no
          // rematch to offer, a second one beside it when there is.
          <Button
            label={t("results.challenge")}
            onPress={onChallenge}
            variant={rematch || onRematch ? "ghost" : "fill"}
          />
        ) : onPlayWithFriends && !live ? (
          <Button
            label={t("results.playWithFriends")}
            onPress={onPlayWithFriends}
            variant={rematch || onRematch ? "ghost" : "fill"}
          />
        ) : null}
        {/* Below the actions that matter now, above the way out: the reason to
            open the app tomorrow. Not while watching the rest of a live match. */}
        {!live ? <ComeBackTomorrow onCollect={onCollect} /> : null}
        <Button label={t("home.home")} onPress={onHome} variant="ghost" />
        {footnote ? (
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>{footnote}</Text>
        ) : null}
      </View>
      </ScrollView>
    </Animated.View>
  );
}

/** Whole seconds left on a proposal — 0 when there isn't one. */
function remaining(endsAt: number | null): number {
  return endsAt == null ? 0 : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

/**
 * The proposal's countdown.
 *
 * Ticked twice a second rather than once: the displayed number is a ceiling of
 * the real remainder, so a 1s interval that starts out of phase with it shows
 * each value up to a second late — which on a 30-second clock is visible as a
 * countdown that skips.
 */
function useSecondsLeft(endsAt: number | null): number {
  const [left, setLeft] = useState(() => remaining(endsAt));
  useEffect(() => {
    setLeft(remaining(endsAt));
    if (endsAt == null) return;
    const id = setInterval(() => setLeft(remaining(endsAt)), 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return left;
}

/**
 * Rematch as a question the whole table answers.
 *
 * With no proposal standing this is just the Rematch button — tapping it opens
 * one. With a proposal standing it becomes the ballot: every seat that still
 * has a say, what they've said, and (for whoever hasn't answered) the two
 * buttons. The seat strip is deliberately the same information for everyone,
 * including the people who have already voted: "am I waiting on anyone, and
 * who" is the only question left on this screen, and it should not need
 * anybody to guess.
 */
function RematchBallot({
  state,
  rematch,
  nameFor,
  avatarFor,
}: {
  state: GameState;
  rematch: RematchVoting;
  nameFor?: (playerId: string) => string | null;
  avatarFor?: (playerId: string) => string | null;
}) {
  const t = useT();
  const { proposal, myUserId, notice, onPropose, onAnswer } = rematch;
  const seconds = useSecondsLeft(proposal?.endsAt ?? null);
  const seats = eligibleSeats(state);
  const colorOf = (playerId: string) => state.players.find((p) => p.id === playerId)!.color;
  const labelOf = (playerId: string) => nameFor?.(playerId) ?? colorLabel(colorOf(playerId));

  if (!proposal) {
    return (
      <>
        <Button label={t("game.rematch")} onPress={onPropose} />
        {notice ? (
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
            {notice}
          </Text>
        ) : null}
      </>
    );
  }

  const myVote = myUserId ? proposal.votes[myUserId] : undefined;
  const proposer = seats.find((seat) => seat.userId === proposal.byUserId);
  const accepted = seats.filter((seat) => proposal.votes[seat.userId] === "yes").length;

  return (
    <>
      <Text style={{ fontFamily: font.semibold, fontSize: 15, color: palette.porcelain, textAlign: "center" }}>
        {proposal.byUserId === myUserId
          ? t("game.rematchAsked")
          : t("game.wantsRematch", { name: proposer ? labelOf(proposer.playerId) : t("game.someone") })}
      </Text>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: space.lg, paddingVertical: space.xs }}>
        {seats.map((seat) => {
          const vote = proposal.votes[seat.userId];
          const avatar = avatarFor?.(seat.playerId) ?? null;
          return (
            // Undecided seats sit back rather than disappear: the empty chair
            // is the reason the clock is running.
            <View key={seat.playerId} style={{ alignItems: "center", gap: space.xs, opacity: vote ? 1 : 0.45 }}>
              <View>
                {avatar ? (
                  <AvatarGlyph id={avatar} size={36} />
                ) : (
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: radius.pill,
                      backgroundColor: teamColor[colorOf(seat.playerId)],
                    }}
                  />
                )}
                {vote ? (
                  <View
                    style={{
                      position: "absolute",
                      right: -3,
                      bottom: -3,
                      width: 17,
                      height: 17,
                      borderRadius: radius.pill,
                      backgroundColor: vote === "yes" ? teamColor.green : teamColor.red,
                      alignItems: "center",
                      justifyContent: "center",
                      // Cut the badge out of the avatar rather than letting it
                      // sit on the edge of one.
                      borderWidth: 2,
                      borderColor: palette.feltCharcoal,
                    }}
                  >
                    <Text style={{ fontFamily: font.semibold, fontSize: 9, lineHeight: 12, color: palette.porcelain }}>
                      {vote === "yes" ? "✓" : "✕"}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={{ fontFamily: font.medium, fontSize: 11, color: palette.mutedSteel, maxWidth: 68 }}
              >
                {labelOf(seat.playerId)}
              </Text>
            </View>
          );
        })}
      </View>

      {myVote ? (
        <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
          {myVote === "yes"
            ? t("game.rematchWaiting", { accepted, total: seats.length, s: seconds })
            : t("game.rematchPassed", { s: seconds })}
        </Text>
      ) : (
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Button label={t("game.rematchTimer", { s: seconds })} onPress={() => onAnswer(true)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t("common.noThanks")} variant="ghost" onPress={() => onAnswer(false)} />
          </View>
        </View>
      )}
    </>
  );
}
