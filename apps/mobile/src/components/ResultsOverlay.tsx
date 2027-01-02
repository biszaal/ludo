/**
 * The results: a gold card for the winner, a row for everybody else, and the keys.
 * lib/results.ts says what stands in them. It fades in after a beat, so the winning move
 * finishes on the board first.
 *
 * It can also be opened early (`live`), by a player who is home while the others still race.
 * Their own place is settled, so they never have to sit out the rest to see it. Everything
 * that isn't settled says so: no coins for those still racing, no confetti (that belongs to
 * the end), and no rematch, because there is nothing to play again yet.
 *
 * Online, Rematch is a question to the whole table and not a command (lib/rematch.ts). The
 * answers go on the faces, so everybody sees who the table is waiting for, and the key says
 * how long is left.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import type { GameState } from "@ludo/engine";
import { FriendBadge, FriendKey } from "./AddFriend";
import { ComeBackTomorrow } from "./ComeBackTomorrow";
import { Confetti } from "./Confetti";
import { DarkKey } from "./DarkKey";
import { HomePiece, SquarePiece, TallPiece } from "./HomePiece";
import { NightBackground } from "./NightBackground";
import { PlaceDisc, SeatFace, VoteMark } from "./PlaceMarks";
import { Slab } from "./Slab";
import { WhiteKey } from "./WhiteKey";
import { arrive } from "../lib/arrive";
import { endSizes } from "../lib/endSizes";
import { flagEmoji } from "../lib/flags";
import { formatExact, shortName } from "../lib/format";
import { friendAsk, type FriendAsk } from "../lib/friendship";
import type { Proposal, RematchVote } from "../lib/rematch";
import { answers, resultKeys, resultRows, type MainKey, type ResultRow } from "../lib/results";
import { useLayout } from "../lib/useLayout";
import { befriend, useFriends } from "../store/friendsStore";
import type { HomeSheet } from "../store/homeSheetStore";
import { font, palette, teamColor, teamTint } from "../theme";
import { colorLabel, placeShort, placeWord, plural, useT } from "../i18n";

/** On gold. */
const INK = "#3A2300";
const WON = "#FFD45C";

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
  /** The seat of the player holding the phone. Null when several share it. */
  me: string | null;
  /** Display name for a seat; defaults to the color label. */
  nameFor?: (playerId: string) => string | null;
  /** Avatar id for a seat (null → its color). */
  avatarFor?: (playerId: string) => string | null;
  /** ISO country for the flag after each name (0083). */
  countryFor?: (playerId: string) => string | null;
  /** Hidden when undefined (local play with no previous setup to repeat).
   *  Ignored when `rematch` is supplied — online, the button opens a vote. */
  onRematch?: () => void;
  /** Online: turn Rematch into a proposal every remaining seat votes on. */
  rematch?: RematchVoting;
  /** Online only: offer "Add friend" on other players (real auth users). */
  canAddFriends?: boolean;
  /** Coins each seat staked (0/undefined = friendly game, no payout lines). */
  stake?: number;
  /** The match is still running and a finished seat opened this early. */
  live?: boolean;
  /** `live` only: return to watching the rest of the match. */
  onBackToGame: () => void;
  /** Entry delay (ms) — long by default so the winning move lands on the board
   *  first; short when revealed from the finish card (a tapped button
   *  must answer immediately). */
  enterDelayMs?: number;
  /** The viewer won: offer "Challenge a friend" (shares their friend link). */
  onChallenge?: () => void;
  /** Open a free room and send its link on WhatsApp. Shown where Challenge a friend
   *  would be (the winner has that one), so there is never a key more. */
  onPlayWithFriends?: () => void;
  /** Leave for Home and open the chest or spin sheet there (homeSheetStore). */
  onCollect: (sheet: HomeSheet) => void;
  onHome: () => void;
}

export function ResultsOverlay({ state, me, nameFor, avatarFor, countryFor, onRematch, rematch, canAddFriends = false, stake = 0, live = false, onBackToGame, enterDelayMs = 900, onChallenge, onPlayWithFriends, onCollect, onHome }: ResultsOverlayProps) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const sizes = endSizes(useLayout());
  const friendships = useFriends((s) => s.friendships);
  const friendsMe = useFriends((s) => s.userId);

  const rows = resultRows(state, stake);
  const winner = rows[0]!;
  const iWon = me !== null && winner.playerId === me;
  const proposal = (!live && rematch?.proposal) || null;
  const said = answers(state, proposal);
  const keys = resultKeys({
    live,
    rematch: !!rematch || !!onRematch,
    asked: !!proposal,
    answer: rematch?.myUserId ? proposal?.votes[rematch.myUserId] : undefined,
    challenge: !!onChallenge,
    friends: !!onPlayWithFriends,
  });

  const seats = rows.map((row): Seat => {
    const named = nameFor?.(row.playerId) ?? null;
    const userId = state.players.find((p) => p.id === row.playerId)?.userId;
    const isMe = row.playerId === me;
    return {
      ...row,
      me: isMe,
      name: named ?? colorLabel(row.color),
      avatar: avatarFor?.(row.playerId) ?? null,
      flag: flagEmoji(countryFor?.(row.playerId)),
      answer: said[row.playerId] ?? null,
      // A bot that goes by its colour has nobody behind it to ask.
      friend: canAddFriends && !isMe && named && !row.left && userId ? friendAsk(friendships, friendsMe, userId) : null,
      onAdd: () => userId && befriend(userId),
    };
  });
  const mine = rows.find((row) => row.playerId === me);
  const asker = proposal && seats.find((seat) => state.players.find((p) => p.id === seat.playerId)?.userId === proposal.byUserId);
  const title = proposal
    ? proposal.byUserId === rematch?.myUserId
      ? t("game.rematchAsked")
      : t("game.wantsRematch", { name: asker ? shortName(asker.name) : t("game.someone") })
    : live && mine?.place && !iWon
      ? t("game.youFinishedPlace", { place: placeWord(mine.place) })
      : null;

  // Coins won rain gold. A friendly win bursts in the winner's colour.
  const confetti = useMemo(
    () => (stake > 0 ? ["#F5C542", "#FFE08A", "#C8951B"] : [teamColor[winner.color], palette.porcelain, teamTint[winner.color]]),
    [stake, winner.color],
  );

  const press: Record<Exclude<MainKey, "vote" | "in" | "out"> | "leave", () => void> = {
    watch: onBackToGame,
    rematch: rematch ? rematch.onPropose : () => onRematch?.(),
    challenge: () => onChallenge?.(),
    friends: () => onPlayWithFriends?.(),
    home: onHome,
    leave: onHome,
  };
  const words = {
    watch: t("game.watchTheRest"),
    rematch: t("game.rematch"),
    challenge: t("results.challenge"),
    friends: t("home.playWithFriends"),
    home: t("home.home"),
    leave: t("lobby.leave"),
  };
  const picture = (key: string): ReactNode =>
    key === "challenge" || key === "friends" ? <TallPiece name={key === "challenge" ? "cup" : "chat"} height={(sizes.slim ? 25 : 29) * sizes.scale} /> : null;
  const { main } = keys;

  return (
    <Animated.View
      // Android: fade each of these as one picture, or the shadows show through the pieces.
      needsOffscreenAlphaCompositing
      entering={arrive(FadeIn.delay(enterDelayMs).duration(450))}
      accessibilityViewIsModal
      // Above the game HUD — the corner-chip rows carry zIndex (for chat
      // bubbles) and would otherwise draw over this overlay on iOS.
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 40 }}
    >
      <NightBackground light={iWon || me === null ? "gold" : "green"} />
      {live ? null : <Confetti width={width} height={height} originX={width / 2} originY={height * 0.3} colors={confetti} />}

      <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ flexGrow: 1, ...sizes.page }}>
        {title ? (
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            maxFontSizeMultiplier={1.3}
            style={{ fontFamily: font.display, fontSize: (sizes.slim ? 23 : 27) * sizes.scale, color: palette.porcelain, textAlign: "center" }}
          >
            {title}
          </Text>
        ) : null}
        <View style={{ flexGrow: 1, justifyContent: "center", paddingVertical: 12, ...sizes.column }}>
          <Animated.View needsOffscreenAlphaCompositing entering={arrive(FadeInDown.delay(enterDelayMs + 150).duration(320).easing(Easing.out(Easing.cubic)))}>
            <WinnerCard seat={seats[0]!} />
          </Animated.View>
          {seats.slice(1).map((seat) => (
            <Row key={seat.playerId} seat={seat} racing={live && !seat.left && !seat.place} />
          ))}
        </View>

        <View style={{ gap: sizes.gap, ...sizes.column }}>
          {live ? null : <ComeBackTomorrow onCollect={onCollect} />}
          {rematch?.notice && main === "rematch" ? (
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 14 * sizes.scale, color: "#D6DDEA", textAlign: "center" }}>
              {rematch.notice}
            </Text>
          ) : null}
          {main === "vote" || main === "in" || main === "out" ? (
            <VoteKeys
              main={main}
              endsAt={proposal?.endsAt ?? null}
              accepted={Object.values(said).filter((a) => a === "yes").length}
              total={Object.keys(said).length}
              onAnswer={(yes) => rematch?.onAnswer(yes)}
            />
          ) : (
            <WhiteKey label={words[main]} height={sizes.key} textSize={sizes.keyText} icon={picture(main)} onPress={press[main]} />
          )}
          {keys.more.length > 0 ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {keys.more.map((key) => (
                <View key={key} style={{ flex: key === "home" && keys.more.length > 1 ? 0.56 : 1 }}>
                  <DarkKey
                    label={words[key]}
                    spoken={key === "friends" ? t("results.playWithFriends") : undefined}
                    tone={key === "leave" ? "red" : "tile"}
                    height={sizes.low}
                    scale={sizes.scale}
                    icon={picture(key)}
                    onPress={press[key]}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Animated.View>
  );
}

interface Seat extends ResultRow {
  me: boolean;
  name: string;
  avatar: string | null;
  flag: string | null;
  /** During a vote. Null for a player without a say. */
  answer: RematchVote | "open" | null;
  /** The plus, if there is one. */
  friend: FriendAsk | null;
  onAdd: () => void;
}

const signed = (coins: number) => `${coins > 0 ? "+" : "−"}${formatExact(Math.abs(coins))}`;

const ANSWER = { yes: "results.saidYes", no: "results.saidNo", open: "results.saidNothing" } as const;

/** Everything a row shows, in one sentence for a screen reader. */
function useSpoken({ place, me, name, coins, left, answer }: Seat, more: string | null): string {
  const t = useT();
  return [place ? placeShort(place) : null, me ? t("lobby.you") : name, left ? t("game.left") : null, coins !== null ? signed(coins) : null, more, answer ? t(ANSWER[answer]) : null]
    .filter(Boolean)
    .join(", ");
}

function WinnerCard({ seat }: { seat: Seat }) {
  const t = useT();
  const { slim, scale } = endSizes(useLayout());
  const homeLine = seat.coins === null ? t("results.homeCount", { n: seat.home, goal: seat.goal }) : null;
  const spoken = useSpoken(seat, homeLine);
  const cup = (slim ? 80 : 104) * scale;
  return (
    <Slab
      rad={26}
      tone="gold"
      style={{ marginBottom: (slim ? 8 : 12) * scale }}
      faceStyle={{ flexDirection: "row", alignItems: "center", gap: 14 * scale, paddingVertical: (slim ? 10 : 16) * scale, paddingHorizontal: (slim ? 12 : 14) * scale }}
    >
      <View>
        <SeatFace avatar={seat.avatar} color={seat.color} size={Math.round((slim ? 70 : 88) * scale)} />
        {seat.answer ? <VoteMark answer={seat.answer} size={28 * scale} style={{ position: "absolute", right: -7 * scale, top: -4 * scale }} /> : null}
        {seat.friend ? <FriendBadge size={(slim ? 24 : 27) * scale} state={seat.friend} name={seat.name} onPress={seat.onAdd} style={{ position: "absolute", right: -6 * scale, bottom: -4 * scale }} /> : null}
      </View>
      <View accessible accessibilityLabel={spoken} style={{ flex: 1, gap: 7 * scale }}>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.65} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: (slim ? 21 : 25) * scale, color: INK }}>
          {seat.me ? t("results.youWon") : t("stats.nameWon", { name: shortName(seat.name) })}
        </Text>
        {seat.coins !== null ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <SquarePiece name="coin" size={25 * scale} />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: font.mono, fontSize: 20 * scale, color: INK }}>
              {signed(seat.coins)}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: INK, opacity: 0.85 }}>
            {homeLine}
          </Text>
        )}
      </View>
      <HomePiece name="cup" width={cup} style={{ marginTop: (slim ? -14 : -26) * scale, marginRight: -6 * scale, marginLeft: -12 * scale }} />
    </Slab>
  );
}

function Row({ seat, racing }: { seat: Seat; racing: boolean }) {
  const t = useT();
  const { slim, scale } = endSizes(useLayout());
  const count = { n: seat.home, goal: seat.goal };
  const below = racing ? t("results.homeRacing", count) : seat.coins === null && !seat.left ? t("results.homeCount", count) : null;
  const spoken = useSpoken(seat, below);
  return (
    <Slab
      rad={18}
      edge={5}
      tone="tile"
      style={{ marginBottom: (slim ? 9 : 11) * scale }}
      faceStyle={{ flexDirection: "row", alignItems: "center", gap: 11 * scale, paddingVertical: (slim ? 4 : 7) * scale, paddingHorizontal: 12 * scale, opacity: seat.left ? 0.55 : 1 }}
    >
      <PlaceDisc place={seat.place} size={34 * scale} />
      <View>
        <SeatFace avatar={seat.avatar} color={seat.color} size={Math.round((slim ? 42 : 50) * scale)} />
        {seat.answer ? <VoteMark answer={seat.answer} size={21 * scale} style={{ position: "absolute", right: -8 * scale, top: -5 * scale }} /> : null}
      </View>
      <View accessible accessibilityLabel={spoken} style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 16.5 * scale, color: palette.porcelain }}>
            {seat.me ? t("lobby.you") : seat.name}
          </Text>
          {seat.flag ? (
            <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 14 * scale }}>
              {seat.flag}
            </Text>
          ) : null}
        </View>
        {below ? (
          <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: palette.mutedSteel }}>
            {below}
          </Text>
        ) : null}
      </View>
      {seat.friend ? <FriendKey scale={scale} state={seat.friend} name={seat.name} onPress={seat.onAdd} /> : null}
      {seat.coins !== null || seat.left ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          maxFontSizeMultiplier={1.2}
          // A paid place is the point of playing a losing game out, so it is gold too.
          style={{ minWidth: 54 * scale, textAlign: "right", fontFamily: seat.left ? font.medium : font.mono, fontSize: 15 * scale, color: (seat.coins ?? 0) > 0 ? WON : palette.mutedSteel }}
        >
          {seat.coins !== null ? signed(seat.coins) : t("game.left")}
        </Text>
      ) : null}
    </Slab>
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

interface VoteKeysProps {
  main: "vote" | "in" | "out";
  endsAt: number | null;
  accepted: number;
  total: number;
  onAnswer: (yes: boolean) => void;
}

/** Yes or no, and once that is answered what was said and how long the others have. */
function VoteKeys({ main, endsAt, accepted, total, onAnswer }: VoteKeysProps) {
  const t = useT();
  const sizes = endSizes(useLayout());
  const s = useSecondsLeft(endsAt);
  const left = plural("game.rematchLeft_one", "game.rematchLeft_other", s, { s });
  const line = (text: string, color: string) => (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.medium, fontSize: 13.5 * sizes.scale, color }}>
      {text}
    </Text>
  );
  const head = (text: string, color: string) => (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: sizes.keyText, color }}>
      {text}
    </Text>
  );
  if (main === "vote") {
    return (
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <WhiteKey label={t("game.rematch")} height={sizes.key} onPress={() => onAnswer(true)}>
            {head(t("game.rematch"), palette.feltCharcoal)}
            {line(left, "#566074")}
          </WhiteKey>
        </View>
        <View style={{ flex: 1 }}>
          <DarkKey label={t("common.noThanks")} height={sizes.key} scale={sizes.scale} onPress={() => onAnswer(false)} />
        </View>
      </View>
    );
  }
  return (
    <Slab rad={20} tone="table" faceStyle={{ height: sizes.key - 6, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 12 }}>
      {head(t(main === "in" ? "game.rematchIn" : "game.rematchOut"), palette.porcelain)}
      {line(main === "in" ? plural("game.rematchTally_one", "game.rematchTally_other", s, { accepted, total, s }) : left, palette.mutedSteel)}
    </Slab>
  );
}
