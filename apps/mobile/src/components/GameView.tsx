import { trackProductEvent } from "../lib/analytics";
import { rollCueFor } from "../lib/rollCue";
/**
 * Presentational game view shared by local and online play. It renders the
 * board, players, dice and the context action from props alone — the local and
 * online screens wire it to their respective stores. `canAct` gates all input
 * (false during a bot turn or an opponent's online turn).
 *
 * Overlays live here (DESIGN d5): the pause sheet and the results screen render
 * over the live board without touching game state or the realtime socket.
 * Android back pauses/resumes instead of leaving.
 */

import { shareChallenge } from "../lib/invite";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeOut, ZoomIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Color, GameState, Move } from "@ludo/engine";
import { Board } from "./Board";
import { ChatBar } from "./ChatBar";
import type { ChatTurn } from "./ChatHeader";
import { ChatSheet } from "./ChatSheet";
import { Dice } from "./Dice";
import { RollCue } from "./RollCue";
import { SixCue } from "./SixCue";
import { StatusLine } from "./StatusLine";
import { homeArrival } from "../render/boardMoments";
import { DICE_TONES, type DiceTone } from "../lib/diceSound";
import { sixCue } from "../lib/sixCue";
import { spokenStatus, statusLine } from "../lib/statusLine";
import { setDiceTable } from "../lib/sound";
import { PauseMenu } from "./PauseMenu";
import { PlayerChip } from "./PlayerChip";
import { ReactionBar } from "./ReactionBar";
import { ChatBubble } from "./ChatBubble";
import { TypingDots } from "./TypingDots";
import { ResultsOverlay, type RematchVoting } from "./ResultsOverlay";
import { WinnerCelebration } from "./WinnerCelebration";
import { RechargeMeter } from "./RechargeMeter";
import { ModeBadge } from "./ModeBadge";
import { FinishedPrompt } from "./FinishedPrompt";
import { RemovedPrompt } from "./RemovedPrompt";
import { TableBackground } from "./TableBackground";
import { CoinGlyph } from "./CoinsPill";
import { ContentColumn } from "./ContentColumn";
import { useLayout } from "../lib/useLayout";
import { PushPromptOffer } from "../lib/pushPromptOffer";
import { useRoomInvite } from "../store/roomInviteStore";
import { useHomeSheet } from "../store/homeSheetStore";
import { ReviewOffer } from "../lib/reviewOffer";
import {
  CHIP_COLUMN,
  frenzyDieSize,
  GAME_RAIL_MIN,
  gameColumnWidth,
  gameShape,
  railedBoardSize,
  railTray,
  stackedBoardSize,
  TRAY_BOTTOM,
  TRAY_COLUMNS,
  trayCell,
  trayHeight,
  traySpace,
} from "../lib/layout";
import type { ChatEvent } from "../store/onlineStore";
import type { SeatDie } from "../store/frenzyStore";
import { font, palette, radius, space, teamColor } from "../theme";
import { resolveBoardTheme } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { DIE_SHAPE } from "../render/dieRoll";
import { setBackInterceptor } from "../store/navStore";
import { useSettings } from "../store/settingsStore";
import { payoutSplit, potFor } from "../lib/economy";
import { formatCompact, formatExact, shortName } from "../lib/format";
import { latestUnread } from "../lib/chatLayout";
import { GameClock, IconButton, MenuButton } from "./GameControls";
import { seatFinish } from "../lib/seatFinish";
import { tokensToWin, variantOf } from "../lib/standings";
import { useDieHandover } from "../lib/useDieHandover";
import { useAds } from "../store/adsStore";
import { preloadInterstitial } from "../lib/ads/provider";
import { markGameLeft } from "../lib/ads/afterGameAd";
import { colorLabel, useT } from "../i18n";

/** Height the top bar ("Ludo" and its pills) occupies. Only the railed layout
 *  needs it: that one budgets the board's height by hand, where the stacked one
 *  lets flex do the measuring. */
const TOP_BAR_HEIGHT = 40;

/** How long chat takes to get out of the way. What the player asked for on the
 *  way out (a roll, a quick text) waits for it, so they see it happen. */
const CHAT_CLOSE_MS = 260;

/** Gap between the safe area and the seats once chat has slid the game up. */
const LIFTED_GAP = 2;

/** Module-level so Board's `onSelectToken` prop keeps a stable identity when
 *  taps are off — a fresh `() => {}` per render defeats Board's memo. */
const NOOP = () => {};

interface GameViewProps {
  state: GameState;
  validMoves: Move[];
  lastRoll: number | null;
  rollSeq: number;
  message: string;
  /** May the local user act right now? */
  canAct: boolean;
  /**
   * A busted third six is being held on screen before the turn hands over.
   *
   * The die needs this because the held state is still the PRE-bust one, so
   * `phase` reads "awaiting-roll" throughout — and a die told it is awaiting a
   * roll draws the swirl, wiping the six the hold exists to let people read.
   */
  bustHold?: boolean;
  /** What just happened, when it is worth a line of its own (lib/statusLine.ts). */
  news?: string | null;
  /** Said while somebody else plays, such as a bot holding this player's seat. */
  note?: string | null;
  onRoll: () => void;
  onSelectToken: (tokenId: string) => void;
  onLeave: () => void;
  /** Results: restart with the same setup. Local play only — online, a rematch
   *  is voted on (see `rematch`), not commanded. */
  onRematch?: () => void;
  /** Online: the results screen's Rematch becomes a proposal the table votes on. */
  rematch?: RematchVoting;
  /** Two-step leave confirmation (online). */
  confirmLeave?: boolean;
  /** Seat display names/avatars; fall back to color labels/chips. */
  nameFor?: (playerId: string) => string | null;
  avatarFor?: (playerId: string) => string | null;
  /** ISO country for a seat's flag (0083); null = no flag. Online only. */
  countryFor?: (playerId: string) => string | null;
  /** Seat's equipped dice skin id; unset/unknown falls back to classic (the
   *  viewer's own board theme) inside <Dice> itself. */
  diceSkinFor?: (playerId: string) => string | null;
  /** Online: has this seat's player dropped? (shows an "Away" badge). */
  offlineFor?: (playerId: string) => boolean;
  /** Online: is this seat an openly-labelled bot the host filled in? Quick
   *  match never reports true — those fill-ins stay indistinguishable. */
  botFor?: (playerId: string) => boolean;
  /** Online: has this seat's player left for good? (dims the chip, "Left"). */
  leftFor?: (playerId: string) => boolean;
  /** Online: active-turn countdown shown on the current player's panel. */
  turnTimer?: { seq: number; seconds: number; startedAt: number | null } | null;
  /** Local seat on autopilot: BOT badge on that chip; tapping it reclaims control. */
  autoPilot?: { playerId: string; onTakeControl: () => void } | null;
  /** Small line under the results buttons (e.g. "Waiting for the host…"). */
  resultsFootnote?: string | null;
  /** Slot under the top bar for a transient status line. Online play passes the
   *  connection strip here; local play has no link to report on and passes
   *  nothing, so the row costs an empty fragment and no layout. */
  notice?: ReactNode;
  /** Coins each seat staked (0 = friendly). Shows the pot in the top bar. */
  stake?: number;
  /** Local player's color — the board rotates so this seat is bottom-left. */
  viewColor?: Color;
  /** In-room reactions + chat (online only; local play omits it). */
  chat?: GameChat;
  /**
   * Frenzy: no turns, so no single table die handed between corners — every
   * seat shows its own die at its chip, and `onRoll` rolls the local seat's.
   */
  frenzy?: FrenzyView;
  /** Replaces the computed hint under the status line (Frenzy has no turn
   *  phase for it to be computed from). */
  hint?: string;
  /** Offer "Play with friends on WhatsApp" on the results: leave the usual way,
   *  then Home opens a free room and sends its link. Friend rooms get it too:
   *  a finished room's own code can't be joined (join needs a waiting room,
   *  and a rematch restarts the same row), so a fresh room is the only link
   *  that works for bringing in someone new. */
  inviteFriendsAfter?: boolean;
  /** Controlled pause, for a game whose clocks must stop with the menu
   *  (Frenzy). Omitted, the view keeps its own. */
  paused?: boolean;
  onPausedChange?: (paused: boolean) => void;
  /** False: the local player has never rolled, so their die gets the
   *  first-roll cue while it waits for them (lib/rollCue.ts). Omitted: never. */
  firstRollDone?: boolean;
}

export interface FrenzyView {
  /** The local seat. */
  me: string | null;
  seats: Record<string, SeatDie>;
}

export interface GameChat {
  events: ChatEvent[];
  unread: number;
  latestBubbles: Record<string, { value: string; kind: "reaction" | "text"; seq: number }>;
  myUserId: string | null;
  /** user_ids typing in the room right now. */
  typingUserIds?: readonly string[];
  /** The local player is typing a message. */
  onTyping?: () => void;
  onSendReaction: (value: string) => void;
  /** False if nothing was sent, so the text box keeps what was typed. */
  onSendMessage: (text: string) => boolean;
  /** Send a message marked as failed again. */
  onRetryMessage?: (id: string) => void;
  /** Block a player and report the message that prompted it. Online only —
   *  local play has nobody to report, so the sheet's gesture is inert there. */
  onReport?: (userId: string, message: string) => void;
  /** The chat came on screen or left it. While it is open nothing is unread. */
  onOpenChange?: (open: boolean) => void;
  /** Local play: reactions work but there is nobody to text — hide the chat sheet. */
  reactionsOnly?: boolean;
}


type TeamColor = "red" | "green" | "yellow" | "blue";
/** Color whose yard sits at each screen corner (CW: 0=TL,1=TR,2=BR,3=BL) with no rotation. */
const COLOR_BY_CORNER: TeamColor[] = ["red", "green", "yellow", "blue"];
/** Quarter-turns (90° CW) that bring each color's yard to the bottom-left. Mirrors Board. */
const VIEW_QUARTER: Record<TeamColor, number> = { red: 3, green: 2, yellow: 1, blue: 0 };
const TL = 0;
const TR = 1;
const BR = 2;
const BL = 3;

export function GameView({
  state,
  validMoves,
  lastRoll,
  rollSeq,
  bustHold = false,
  message,
  canAct,
  news = null,
  note = null,
  onRoll,
  onSelectToken,
  onLeave,
  onRematch,
  rematch,
  confirmLeave,
  nameFor,
  avatarFor,
  countryFor,
  diceSkinFor,
  offlineFor,
  botFor,
  leftFor,
  turnTimer,
  autoPilot,
  resultsFootnote,
  notice,
  stake = 0,
  viewColor,
  chat,
  frenzy,
  hint,
  paused: pausedProp,
  onPausedChange,
  inviteFriendsAfter = false,
  firstRollDone = true,
}: GameViewProps) {
  const t = useT();
  useEffect(() => {
    if (state.status === "active") trackProductEvent("match_started", `start:${state.gameId}`);
    if (state.status === "finished") trackProductEvent("match_completed", `finish:${state.gameId}`);
  }, [state.gameId, state.status]);
  const { width, height } = useWindowDimensions();
  const { tier, scale, insets } = useLayout();
  const theme = resolveBoardTheme(useSettings((s) => s.boardThemeId));
  const [ownPaused, setOwnPaused] = useState(false);
  const paused = pausedProp ?? ownPaused;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onPausedChangeRef = useRef(onPausedChange);
  onPausedChangeRef.current = onPausedChange;
  const setPaused = useCallback((next: boolean | ((was: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(pausedRef.current) : next;
    if (onPausedChangeRef.current) onPausedChangeRef.current(value);
    else setOwnPaused(value);
  }, []);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // Landscape flips the game screen into its railed form — board flanked by two
  // chip columns, die and buttons in a side rail. See layout.ts for why.
  const shape = gameShape(width, height);
  const railed = shape === "railed";
  // SafeAreaView eats the insets before our column sees them, and in landscape
  // a notch takes ~59pt a side — far too much to ignore the way portrait can.
  const colWidth = gameColumnWidth(shape, tier, width - insets.left - insets.right);
  // Height the board cluster actually gets in the rail: the window less the
  // insets, the top bar and the column's own top padding.
  const railedFreeHeight = height - insets.top - insets.bottom - TOP_BAR_HEIGHT - space.sm;
  const boardSize = railed
    ? railedBoardSize(colWidth, railedFreeHeight)
    : stackedBoardSize(colWidth, height, tier);
  const diceSize = Math.round(48 * scale);
  const dieShape = DIE_SHAPE[useSettings((s) => s.diceStyle)];
  const frenzySize = railed ? diceSize : frenzyDieSize(colWidth, diceSize, dieShape.width);
  // A 3D die stands out past its place above and below: what sits there needs this.
  const dieRoom = Math.round(diceSize * dieShape.overhang);

  /**
   * The seat the die is still sitting at, if the roller's pawn is mid-hop.
   * While this is set it overrides the active seat for the die ALONE — the
   * board, the chips and the turn ring all follow the real current player.
   */
  const heldDie = useDieHandover(state, lastRoll, rollSeq);
  /**
   * The last roll any die at this table has animated. The die remounts every
   * time it changes corner, and this is how the new one knows whether the roll
   * it is handed is one it must play or one it is only catching up with (see
   * moveTiming.rollsOnMount). Seeded with the roll already on screen, so
   * opening a game mid-turn does not replay it.
   */
  const rollLedger = useRef(rollSeq);
  // Frenzy's dice never change corners, but each still needs its own ledger:
  // seeded with the roll on show, so opening the screen does not replay it.
  const frenzyLedgers = useRef(new Map<string, { current: number }>());
  const ledgerFor = (playerId: string, seq: number) => {
    let ledger = frenzyLedgers.current.get(playerId);
    if (!ledger) {
      ledger = { current: seq };
      frenzyLedgers.current.set(playerId, ledger);
    }
    return ledger;
  };
  const dieSeatId = heldDie?.playerId ?? state.currentTurnPlayerId;
  const dieValue = heldDie ? heldDie.value : state.diceValue ?? lastRoll;

  /**
   * A roll is on screen that the STATE does not know about yet.
   *
   * On a folding table the die is broadcast and the state that explains it
   * arrives later carrying the roll and the move together — so for the whole of
   * an opponent's tumble the phase is still "awaiting-roll". `idle` was derived
   * from the phase alone, and Dice paints the awaiting-roll SWIRL whenever it is
   * set, so an opponent's die tumbled and then settled on a swirl: the number
   * was never drawn at all. That is the "dice glitching on other players"
   * report — tumble, swirl, tumble, swirl, no result ever readable.
   *
   * projection.ts sets `lastRoll` to the state's own die, which is null through
   * an ordinary awaiting-roll, so a number here can only have come from a
   * broadcast (or from prepareRoll on our own tap — the same situation).
   */
  const rollInFlight = state.phase === "awaiting-roll" && lastRoll !== null;
  // Idle means "nothing has been rolled — tap me", and none of the three cases
  // below is that.
  const dieIdle = !heldDie && !rollInFlight && state.phase === "awaiting-roll" && !bustHold;
  const finished = state.status === "finished";
  // The first-roll cue: only the local player's own untouched die, this turn.
  // dieIdle already rules out a held die, a roll in flight and a bust hold.
  const rollCue = rollCueFor(firstRollDone, !frenzy && !finished && canAct && !paused && dieIdle);
  const goal = tokensToWin(state);
  // Asked by SixCue as a die starts to land, so it always reads this render.
  const cueForSeat = (rollerId: string) => (value: number) =>
    sixCue(value, state, { rollerId, meId: mySeat?.id, busted: bustHold });
  // A pawn on its way home: its seat's counter waits for it to land.
  const arriving = useMemo(() => homeArrival(state), [state]);
  const variant = variantOf(state);
  // Every seat's entry, bot seats included — matches what the server pays out.
  const pot = potFor(stake, state.players.length);
  // Seat each player's profile at the board corner nearest their yard.
  const byColor = useMemo(() => new Map(state.players.map((p) => [p.color, p] as const)), [state.players]);

  // Each die sounds like the roller's own, so load what is at this table before
  // anybody rolls. In Frenzy only the player's own die is heard.
  const tones = state.players
    .filter((p) => !frenzy || p.id === frenzy.me)
    .map((p) => DICE_TONES[resolveDiceSkin(diceSkinFor?.(p.id) ?? null).id])
    .join();
  useEffect(() => setDiceTable(tones ? (tones.split(",") as DiceTone[]) : []), [tones]);

  // The board rotates so `viewColor` sits bottom-left; the corner chips follow,
  // so each color's chip stays pinned to its (rotated) yard corner on screen.
  // Screen corners in clockwise order: 0=TL, 1=TR, 2=BR, 3=BL.
  const q = viewColor ? VIEW_QUARTER[viewColor] : 0;
  const colorAtCorner = (screen: number): TeamColor => COLOR_BY_CORNER[(screen - q + 4) % 4]!;

  // Android back: close what is open over the board, then toggle the pause
  // sheet instead of abandoning the game.
  const closeTopRef = useRef<(() => void) | null>(null);
  closeTopRef.current = chatOpen ? () => setChatOpen(false) : reactionsOpen ? () => setReactionsOpen(false) : null;
  useEffect(() => {
    setBackInterceptor(() => {
      if (closeTopRef.current) closeTopRef.current();
      else setPaused((p) => !p);
      return true;
    });
    return () => setBackInterceptor(null);
  }, []);

  const championId = state.finishedOrder[0] ?? null;
  const champion = championId ? state.players.find((p) => p.id === championId) : undefined;
  // Is the local seat still racing, and has it banked a place? Every end-of-race
  // screen below gates on this — see lib/seatFinish for why each is what it is.
  const { seat: mySeat, place: myPlaceIndex, stillPlaying, placed: iFinished, removed } = seatFinish(state, viewColor);

  // Tell a player the server took out, once, the moment they are back to see
  // it. "Watch the rest" dismisses it for good; a rematch (removed goes false)
  // arms it again.
  const [removedPrompt, setRemovedPrompt] = useState(false);
  const dismissedRemoved = useRef(false);
  useEffect(() => {
    if (!removed) {
      dismissedRemoved.current = false;
      setRemovedPrompt(false);
      return;
    }
    if (dismissedRemoved.current) return;
    dismissedRemoved.current = true;
    setRemovedPrompt(true);
  }, [removed]);

  // Winner celebration: fires once when the game's champion is decided (the
  // first seat to finish all four tokens) — but only for a seat that is itself
  // done racing. Someone else's win used to throw this full-screen sheet over
  // every player mid-race, asking whether they wanted to keep playing or leave;
  // a player still walking tokens home now plays on undisturbed, and gets the
  // same question from FinishedPrompt once they bring their last token in.
  // With 2 players the winning move ends the game, so both seats are placed and
  // both see it — and there the sheet only leads on to the results leaderboard.
  const [celebrating, setCelebrating] = useState(false);
  // "See results" was tapped — the results screen must answer immediately
  // instead of waiting out its usual let-the-move-land entry delay.
  const fromCelebration = useRef(false);
  const prevFinishedCount = useRef(state.finishedOrder.length);
  useEffect(() => {
    const was = prevFinishedCount.current;
    const now = state.finishedOrder.length;
    prevFinishedCount.current = now;
    if (now === 0) {
      // Rematch reset — a fresh game gets a fresh celebration.
      setCelebrating(false);
      fromCelebration.current = false;
      return;
    }
    if (was === 0 && !stillPlaying) setCelebrating(true);
  }, [state.finishedOrder.length, stillPlaying]);

  // The soft notification ask waits until this player has seen the win
  // celebration and dismissed it, and only once the match itself is over.
  // Asking on the winning move would bury the celebration; asking while a
  // longer match is still being played would interrupt the seats still racing.
  // A winner who leaves before the match ends is asked on Home instead.
  const sawCelebration = useRef(false);
  useEffect(() => {
    if (state.finishedOrder.length === 0) sawCelebration.current = false;
    if (celebrating) sawCelebration.current = true;
  }, [state.finishedOrder.length, celebrating]);
  // Then, after a win and only if the notification sheet didn't just show, the
  // store rating ask (lib/review). Pass & play has no seat of its own, so it
  // never counts as a win here.
  const iWonRef = useRef(false);
  iWonRef.current = !!mySeat && !!championId && championId === mySeat.id;
  useEffect(() => {
    if (!finished || celebrating) return;
    // No celebration seen (say a 4-player table where this seat placed but
    // never had the sheet): a player's first finished game still gets the
    // reminder ask here, on the results screen. Home used to be the fallback,
    // where the chest and spin sheets open first and the ask stood aside.
    if (!sawCelebration.current) {
      void PushPromptOffer.presentPendingFirstGame();
      return;
    }
    const won = iWonRef.current;
    void PushPromptOffer.presentPendingWin().then((shown) => {
      if (!shown && won) void ReviewOffer.afterWin();
    });
  }, [finished, celebrating]);

  // Is the standings overlay open ahead of the final whistle? (See below — the
  // reset effect clears it, so it has to be declared first.)
  const [standingsOpen, setStandingsOpen] = useState(false);

  // Ask a player who has just come home whether they want to stay for the rest.
  // Only the champion used to be offered anything; a 2nd or 3rd place finisher
  // was left spectating a match they were done with, with no indication that
  // leaving keeps their placement (it does — see FinishedPrompt).
  const [finishPrompt, setFinishPrompt] = useState(false);
  const dismissedFinish = useRef(false);
  useEffect(() => {
    if (myPlaceIndex === -1) {
      // Fresh game or rematch — arm the prompt again.
      dismissedFinish.current = false;
      setFinishPrompt(false);
      setStandingsOpen(false);
      return;
    }
    if (dismissedFinish.current) return;
    dismissedFinish.current = true;
    // The champion is asked the very same question by WinnerCelebration ("See
    // standings" / "Watch the rest" / "Leave"), so only the minor places need
    // this.
    if (myPlaceIndex > 0) setFinishPrompt(true);
  }, [myPlaceIndex]);

  // A finished seat waits on nobody. Their placement is banked the moment their
  // last token lands (the engine keeps them in `finishedOrder` whether they
  // stay or go), so they can read the standings right now instead of sitting
  // through the minor places to find out where they came — and still go back to
  // watching, which is the whole reason the match plays on. Only meaningful
  // while the match runs: once it ends the real results screen takes over.
  const liveStandings = standingsOpen && iFinished && !finished;
  const openStandings = useCallback(() => {
    setCelebrating(false);
    setFinishPrompt(false);
    setPaused(false);
    setStandingsOpen(true);
  }, []);

  // Ad bookkeeping. Recorded once per match, on the transition into finished —
  // whether the local seat WON matters, because losing a staked match is the
  // one moment an interstitial must never follow.
  const countedFinish = useRef(false);
  useEffect(() => {
    if (!finished) {
      countedFinish.current = false;
      return;
    }
    if (countedFinish.current) return;
    countedFinish.current = true;
    const iWon = !!mySeat && championId === mySeat.id;
    useAds.getState().noteMatchFinished(stake > 0, iWon);
  }, [finished, championId, mySeat, stake]);

  // Warm an interstitial while the match plays out — matches run minutes, so
  // there is always time, and the seam never waits on the network.
  useEffect(() => {
    if (!finished) preloadInterstitial();
  }, [finished]);

  /**
   * Leave the table. Any game left — finished, placed or quit mid-race — makes
   * one interstitial due, and it plays only once the player is back on Home
   * (lib/ads/afterGameAd). Nothing is ever shown from inside the game screen.
   */
  const leaveAfterAd = useCallback(() => {
    markGameLeft();
    onLeave();
  }, [onLeave]);

  // Capture toast: a token was just sent home — flash a one-liner over the
  // board (timed near the capture sound's arrival delay).
  const [toast, setToast] = useState<{ text: string; seq: number } | null>(null);
  const prevTokensRef = useRef(state.tokens);
  useEffect(() => {
    const prev = prevTokensRef.current;
    prevTokensRef.current = state.tokens;
    if (prev === state.tokens || state.status !== "active") return;
    const wasHome = new Set(prev.filter((t) => t.position === "home").map((t) => t.id));
    const captured = state.tokens.some((t) => t.position === "home" && !wasHome.has(t.id));
    if (!captured) return;
    const lines = [t("react.gotcha"), t("react.sentHome"), t("react.boom")];
    setToast((s) => ({ text: lines[Math.floor(Math.random() * lines.length)]!, seq: (s?.seq ?? 0) + 1 }));
  }, [state.tokens, state.status]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1500);
    return () => clearTimeout(t);
  }, [toast]);

  // Stable movable lookup: a Set rebuilt only when the moves change, so Board's
  // per-token checks don't rescan validMoves on every store write.
  const movableIds = useMemo(
    () => (canAct ? new Set(validMoves.map((m) => m.tokenId)) : null),
    [canAct, validMoves],
  );
  const movable = useCallback((id: string) => canAct && !paused && (movableIds?.has(id) ?? false), [movableIds, canAct, paused]);

  // Board is memoized, so its callback props must not churn. The screens pass
  // fresh arrow functions (`onSelectToken={(id) => void selectToken(id)}`), so
  // the latest one is kept in a ref and called through a stable wrapper.
  const selectTokenRef = useRef(onSelectToken);
  selectTokenRef.current = onSelectToken;
  const selectTokenStable = useCallback((id: string) => selectTokenRef.current(id), []);
  const boardTappable = canAct && !paused;

  // The same treatment for the die, and for the same reason — Dice is memoized
  // on the premise that "every prop is a primitive or a module-constant
  // object", which was true of every prop except this one. OnlineGameScreen
  // passes `onRoll={() => void roll()}`, a fresh arrow on every store write, so
  // the shallow compare failed on it alone and the die re-rendered for every
  // chat message, presence heartbeat and lobby refresh in the match — rebuilding
  // its Skia paint kit each time for a die that had not changed.
  const rollRef = useRef(onRoll);
  rollRef.current = onRoll;
  const rollStable = useCallback(() => rollRef.current(), []);

  // Tokens each seat has brought home — the only thing PlayerChip read out of
  // the full GameState, counted once here instead of per chip.
  const finishedByPlayer = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of state.tokens) {
      if (t.position === "finished") counts.set(t.playerId, (counts.get(t.playerId) ?? 0) + 1);
    }
    return counts;
  }, [state.tokens]);

  /** Who sent a message, as the seat they sit at. */
  const senderOf = (userId: string) => {
    const pl = state.players.find((p) => p.userId === userId);
    if (!pl) return { name: t("game.player"), color: palette.mutedSteel };
    return { name: shortName(nameFor?.(pl.id) ?? colorLabel(pl.color)), color: teamColor[pl.color] };
  };

  // Chat gives way to anything that has the player's full attention: the pause
  // sheet, a win, the results.
  const chatAllowed =
    !!chat && !chat.reactionsOnly && !removed && !finished && !paused && !celebrating && !finishPrompt && !liveStandings;
  const chatShown = chatOpen && chatAllowed;
  useEffect(() => {
    if (!chatAllowed) setChatOpen(false);
  }, [chatAllowed]);
  const onChatOpenChange = useRef(chat?.onOpenChange);
  onChatOpenChange.current = chat?.onOpenChange;
  useEffect(() => {
    if (!chatShown) return;
    onChatOpenChange.current?.(true);
    return () => onChatOpenChange.current?.(false);
  }, [chatShown]);
  // A half-typed message outlives the sheet: rolling mid-sentence is normal.
  const chatDraft = useRef("");

  /** Close chat, then do this once the board is back in view. */
  const chatExit = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeChatThen = (next: () => void) => {
    setChatOpen(false);
    if (chatExit.current) clearTimeout(chatExit.current);
    chatExit.current = setTimeout(next, CHAT_CLOSE_MS);
  };
  useEffect(() => () => {
    if (chatExit.current) clearTimeout(chatExit.current);
  }, []);

  // While chat is open the seats and board slide up under the status bar, so
  // more of the game shows above the sheet. Stacked only: in landscape the
  // board already has the full height.
  const lifted = chatShown && !railed;
  // The emoji tray makes room for itself the same way, and shrinks the game a
  // little where sliding is not enough (layout.ts).
  const trayOpen = reactionsOpen && !!chat && !finished && !removed;
  const cell = trayCell(height);
  const place = useRef({ areaTop: 0, areaHeight: 0, gameTop: 0, gameHeight: 0, footer: 0 });
  const rail = useRef({ area: 0, top: 0, width: 0, buttons: 0 });
  const gameUp = useSharedValue(0);
  const gameScale = useSharedValue(1);
  const topBarShown = useSharedValue(1);
  /** Send the game to where it belongs now, from wherever it is: opening the chat
   *  from the tray is one movement. */
  const settleGame = () => {
    const at = place.current;
    const to = lifted
      ? { up: Math.max(0, at.areaTop + at.gameTop - LIFTED_GAP), scale: 1 }
      : trayOpen && !railed
        ? traySpace({ ...at, tray: trayHeight(cell, TRAY_COLUMNS), gap: LIFTED_GAP })
        : { up: 0, scale: 1 };
    const timing = { duration: 300, easing: Easing.out(Easing.cubic) };
    gameUp.value = withTiming(to.up, timing);
    gameScale.value = withTiming(to.scale, timing);
    // The bar goes once the game comes up under it.
    topBarShown.value = withTiming(to.up > Math.max(0, at.gameTop) ? 0 : 1, timing);
  };
  useEffect(settleGame, [lifted, trayOpen, railed]);
  const gameStyle = useAnimatedStyle(() => ({
    transformOrigin: "top",
    transform: [{ translateY: -gameUp.value }, { scale: gameScale.value }],
  }));
  const topBarStyle = useAnimatedStyle(() => ({ opacity: topBarShown.value }));

  // A corner profile for the player whose (rotated) yard sits at this screen
  // corner (empty spacer if that seat isn't in play, e.g. 2-player diagonal).
  // The die rides next to whoever is active — by the local user when it's their
  // turn (bottom-left), matching Ludo Club — and IS the roll control: when the
  // local user may roll, the die wiggles and tapping it rolls.
  // One seat's die in Frenzy. Only the local seat's is tappable, rattles, and
  // shows its recharge; the others roll silently on their own clocks.
  const frenzyDie = (playerId: string, color: TeamColor, seat: SeatDie) => {
    const mine = playerId === frenzy?.me;
    const recharging = !seat.ready && seat.held === null;
    const canRoll = mine && seat.ready && seat.held === null && !paused;
    return (
      <View style={{ alignItems: "center" }}>
        <View style={{ opacity: recharging ? 0.55 : 1 }}>
          <SixCue size={frenzySize} cueFor={cueForSeat(playerId)}>
            {(onLanding) => (
              <Dice
                value={seat.face}
                spinSeq={seat.rollSeq}
                size={frenzySize}
                idle={seat.ready && seat.held === null}
                theme={theme}
                skin={resolveDiceSkin(diceSkinFor?.(playerId) ?? null)}
                onRollPress={canRoll ? rollStable : null}
                pressLabel={t("game.rollTheDice")}
                rollLedger={ledgerFor(playerId, seat.rollSeq)}
                muted={!mine}
                onLanding={onLanding}
              />
            )}
          </SixCue>
        </View>
        {mine ? (
          // Beside a chip the bar hangs under the die without taking room, or
          // this die would sit higher than its neighbour. Stacked on a chip
          // (landscape) it has to take the room.
          <View style={railed ? { marginTop: dieRoom + space.xs } : { position: "absolute", top: frenzySize + dieRoom + space.xs }}>
            <RechargeMeter
              from={seat.rechargeFrom}
              until={seat.readyAt}
              visible={recharging}
              width={frenzySize}
              color={teamColor[color]}
            />
          </View>
        ) : null}
      </View>
    );
  };

  const cornerChip = (screen: number, { withDice = true }: { withDice?: boolean } = {}) => {
    const align = screen === TL || screen === BL ? "left" : "right";
    // Bubbles always pop toward the board: top chips downward (never over the
    // top bar), bottom chips upward — like Ludo King / Ludo Club.
    const vAlign = screen === TL || screen === TR ? "below" : "above";
    const p = byColor.get(colorAtCorner(screen));
    if (!p) return <View style={{ width: CHIP_COLUMN }} />;
    // Frenzy has no turn: nobody's chip is "active".
    const isActive = !frenzy && p.id === state.currentTurnPlayerId && !finished;
    const gone = leftFor?.(p.id) ?? false;
    const bubble = gone ? undefined : chat?.latestBubbles[p.userId];
    const canRoll = isActive && canAct && !paused && state.phase === "awaiting-roll";
    // Autopilot seat: BOT badge, tap reclaims, and no countdown ring — the bot
    // acts long before any deadline, so a ticking ring would be noise.
    const pilot = autoPilot?.playerId === p.id;
    // A computer opponent wears the same badge (it says the same thing) but is
    // not tappable — there is no human behind it to hand control back to.
    const filledBot = !pilot && (botFor?.(p.id) ?? false);
    const showTimer = isActive && !pilot && !filledBot && !!turnTimer;
    const seatDie = frenzy ? frenzy.seats[p.id] : undefined;
    // Railed chip columns are too narrow for a die beside the chip, so a Frenzy
    // die stacks on the board side of it instead.
    const stack = !!frenzy && railed;
    return (
      <View
        style={{
          flexDirection: stack ? (vAlign === "below" ? "column" : "column-reverse") : align === "left" ? "row" : "row-reverse",
          alignItems: stack ? (align === "left" ? "flex-start" : "flex-end") : "center",
          gap: (stack && dieRoom) || space.md,
        }}
      >
        <View>
          <PlayerChip
            seatColor={p.color}
            finished={finishedByPlayer.get(p.id) ?? 0}
            finishedInMs={arriving?.color === p.color ? arriving.ms : 0}
            goal={goal}
            active={isActive}
            label={nameFor?.(p.id) ?? undefined}
            avatarId={avatarFor?.(p.id) ?? null}
            country={countryFor?.(p.id) ?? null}
            offline={offlineFor?.(p.id) ?? false}
            left={gone}
            timerSeq={showTimer ? turnTimer!.seq : null}
            timerSeconds={showTimer ? turnTimer!.seconds : 0}
            align={align}
            botMode={pilot || filledBot}
            onPress={pilot ? autoPilot?.onTakeControl ?? null : null}
          />
          {!bubble && !gone && chat?.typingUserIds?.includes(p.userId) ? (
            <TypingDots align={align} vAlign={vAlign} />
          ) : null}
          {bubble ? (
            <ChatBubble
              value={bubble.value}
              kind={bubble.kind}
              seq={bubble.seq}
              own={p.userId === chat?.myUserId}
              hideText={chatShown}
              align={align}
              vAlign={vAlign}
            />
          ) : null}
        </View>
        {frenzy ? (
          seatDie && !finished && !state.finishedOrder.includes(p.id) && !p.hasLeft ? frenzyDie(p.id, p.color, seatDie) : null
        ) : p.id === dieSeatId && withDice ? (
          // Constant size — resizing mid-roll made the face flicker/jump.
          // On an autopilot seat the die stays tappable too: tapping it (like
          // tapping the avatar) hands control back to the human.
          //
          // While the die is HELD here after the turn moved on, this seat is no
          // longer the active one: the face must show its number rather than
          // the awaiting-roll swirl, and nothing about it may be tappable — the
          // roll it represents is already spent.
          <SixCue size={diceSize} cueFor={cueForSeat(p.id)}>
            {(onLanding) => (
              <RollCue active={rollCue && isActive} size={diceSize}>
                <Dice
                  value={dieValue}
                  spinSeq={rollSeq}
                  size={diceSize}
                  idle={dieIdle}
                  theme={theme}
                  skin={resolveDiceSkin(diceSkinFor?.(p.id) ?? null)}
                  onRollPress={heldDie ? null : canRoll ? rollStable : pilot ? autoPilot?.onTakeControl ?? null : null}
                  pressLabel={canRoll ? t("game.rollTheDice") : t("game.autopilotShort")}
                  rollLedger={rollLedger}
                  onLanding={onLanding}
                />
              </RollCue>
            )}
          </SixCue>
        ) : null}
      </View>
    );
  };

  const topBar = (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Text style={{ fontFamily: font.display, fontSize: Math.round(22 * scale), color: palette.porcelain }}>Ludo</Text>
        <ModeBadge variant={variant} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        {stake > 0 ? (
          <View
            accessibilityLabel={t("coins.pot", { pot: formatExact(pot) })}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: space.sm,
              paddingVertical: 4,
              borderRadius: radius.pill,
              backgroundColor: palette.liftedSlate,
              borderTopWidth: 1,
              borderTopColor: "rgba(255,255,255,0.10)",
            }}
          >
            <CoinGlyph size={14} />
            {/* Labelled: a bare coin and a number read as the player's balance, or the entry. */}
            <Text style={{ fontFamily: font.semibold, fontSize: 13, color: palette.porcelain }}>
              {t("coins.pot", { pot: formatCompact(pot) })}
            </Text>
          </View>
        ) : null}
        <GameClock gameId={state.gameId} running={state.status === "active"} />
      </View>
    </View>
  );

  const boardWithToast = (
      <View style={{ alignItems: "center" }}>
        <Board
          size={boardSize}
          state={state}
          theme={theme}
          isMovable={movable}
          onSelectToken={boardTappable ? selectTokenStable : NOOP}
          viewColor={viewColor}
          soundColor={frenzy ? viewColor : undefined}
        />
        {toast ? (
          <Animated.View
            key={toast.seq}
            entering={ZoomIn.delay(350).duration(220).easing(Easing.out(Easing.back(1.6)))}
            exiting={FadeOut.duration(180)}
            pointerEvents="none"
            style={{
              position: "absolute",
              top: "42%",
              paddingHorizontal: space.lg,
              paddingVertical: space.sm,
              borderRadius: radius.pill,
              backgroundColor: "rgba(20,23,28,0.88)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.14)",
              zIndex: 5,
            }}
          >
            <Text style={{ fontFamily: font.display, fontSize: 18, color: palette.porcelain }}>{toast.text}</Text>
          </Animated.View>
        ) : null}
      </View>
  );

  const line = statusLine(t, {
    finished,
    rollCue,
    hint,
    news,
    canAct,
    phase: state.phase,
    moves: validMoves.length,
    note,
  });
  const messageBlock = (
    <StatusLine text={line} spoken={spokenStatus(message, line)} loud={rollCue} bright={canAct || hint !== undefined} scale={scale} railed={railed} />
  );

  // Reactions, the message bar and menu. Stacked keeps them in the thumb zone
  // (Ludo Club convention); railed moves them into the rail, which in landscape
  // is where the right thumb already is. A removed seat only watches — the
  // server refuses its messages, so it gets nothing to send them with; the
  // bubbles from the players still at the table keep showing.
  const unread = chat ? latestUnread(chat.events, chat.myUserId, chat.unread) : null;
  const messageBar =
    chat && !removed && !chat.reactionsOnly ? (
      <ChatBar
        message={unread ? { id: unread.id, text: unread.value, ...senderOf(unread.fromUserId) } : null}
        unread={unread ? chat.unread : 0}
        onPress={() => {
          setReactionsOpen(false);
          setChatOpen(true);
        }}
        style={railed ? { alignSelf: "stretch" } : { flex: 1 }}
      />
    ) : null;
  const actionCluster = (
    <View style={{ alignSelf: "stretch", gap: space.sm, marginBottom: space.sm }}>
      {railed ? messageBar : null}
      <View style={{ flexDirection: "row", justifyContent: railed ? "center" : "flex-start", gap: space.sm }}>
        {chat && !removed ? <IconButton label={t("game.reactions")} glyph="🙂" onPress={() => setReactionsOpen((v) => !v)} /> : null}
        {railed ? null : messageBar}
        <MenuButton onPress={() => setPaused(true)} />
      </View>
    </View>
  );

  // Railed only: the die leaves the active chip for the rail, because a chip
  // column is CHIP_COLUMN wide and a die beside it would not fit. Whose turn it
  // is still reads off that chip's ring and countdown.
  const activeSeat = state.players.find((p) => p.id === state.currentTurnPlayerId) ?? null;
  const activeIsPilot = !!activeSeat && autoPilot?.playerId === activeSeat.id;
  const canRollNow = !!activeSeat && canAct && !paused && state.phase === "awaiting-roll";
  // The rail shows ONE die for the table, so a hold here is about the skin and
  // the face rather than the position: it keeps the roller's die, with their
  // number on it, until their pawn lands. Same reasoning as the corner chips.
  const dieSeat = state.players.find((p) => p.id === dieSeatId) ?? activeSeat;
  const railDie =
    dieSeat && !finished && !frenzy ? (
      // On top of the rail's own gap, so the die clears the message and the buttons.
      <View style={{ marginVertical: Math.max(0, dieRoom - space.sm) }}>
        <SixCue size={diceSize} cueFor={cueForSeat(dieSeat.id)}>
          {(onLanding) => (
            <RollCue active={rollCue} size={diceSize}>
              <Dice
                value={dieValue}
                spinSeq={rollSeq}
                size={diceSize}
                idle={dieIdle}
                theme={theme}
                skin={resolveDiceSkin(diceSkinFor?.(dieSeat.id) ?? null)}
                onRollPress={heldDie ? null : canRollNow ? rollStable : activeIsPilot ? autoPilot?.onTakeControl ?? null : null}
                pressLabel={canRollNow ? t("game.rollTheDice") : t("game.autopilotShort")}
                rollLedger={rollLedger}
                onLanding={onLanding}
              />
            </RollCue>
          )}
        </SixCue>
      </View>
    ) : null;

  // What the chat header says about the turn. The die can still be sitting at
  // the last roller's corner when the turn arrives; Roll waits for it, exactly
  // as the die itself does.
  const canRollFromChat = canRollNow && !heldDie && !rollInFlight;
  const canRollRef = useRef(canRollFromChat);
  canRollRef.current = canRollFromChat;
  const chatTurn: ChatTurn = {
    mine: !!mySeat && !finished && activeSeat?.id === mySeat.id,
    name: activeSeat && !finished ? shortName(nameFor?.(activeSeat.id) ?? colorLabel(activeSeat.color)) : null,
    color: mySeat?.color ?? "blue",
    clock:
      turnTimer && turnTimer.startedAt !== null
        ? { seq: turnTimer.seq, seconds: turnTimer.seconds, startedAt: turnTimer.startedAt }
        : null,
    action: canRollFromChat ? "roll" : canAct && state.phase === "awaiting-move" && validMoves.length > 0 ? "move" : null,
    onTakeOver: autoPilot && autoPilot.playerId === mySeat?.id ? autoPilot.onTakeControl : null,
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.table?.colors[0] ?? palette.tableBlue }}>
      <TableBackground width={width} height={height} theme={theme} />
      {/* Centered column on tablet so the board and the corner chips share one
          readable width instead of spanning the whole iPad; full-width on phone. */}
      <ContentColumn style={{ flex: 1, paddingHorizontal: space.xl, paddingTop: space.sm, maxWidth: colWidth }}>
        <Animated.View style={[{ zIndex: 3 }, topBarStyle]} pointerEvents={lifted ? "none" : "auto"}>
          {topBar}
          {/* Over the game, not above it: pushing the board down would move it mid-turn. */}
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", marginTop: space.xs, alignItems: "center" }}>
            {notice}
          </View>
        </Animated.View>

        {railed ? (
          // Board flanked by the two chip columns — each chip stays level with
          // the board corner its yard sits in, so a player still reads as
          // seated where they play. Die and actions go in the rail.
          <View
            style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: space.md }}
            onLayout={(e) => {
              rail.current.area = e.nativeEvent.layout.height;
            }}
          >
            <View style={{ width: CHIP_COLUMN, height: boardSize, justifyContent: "space-between", zIndex: 2 }}>
              {cornerChip(TL, { withDice: false })}
              {cornerChip(BL, { withDice: false })}
            </View>

            {boardWithToast}

            <View style={{ width: CHIP_COLUMN, height: boardSize, justifyContent: "space-between", zIndex: 2 }}>
              {cornerChip(TR, { withDice: false })}
              {cornerChip(BR, { withDice: false })}
            </View>

            <View
              style={{ flex: 1, minWidth: GAME_RAIL_MIN, alignItems: "center", justifyContent: "center", gap: space.md }}
              onLayout={(e) => {
                rail.current.top = e.nativeEvent.layout.y;
                rail.current.width = e.nativeEvent.layout.width;
              }}
            >
              {/* Stretched so the turn message wraps to the rail's width; left
                  to itself under alignItems:center it sizes to its longest line
                  and spills out of the rail. */}
              <View style={{ alignSelf: "stretch" }}>{messageBlock}</View>
              {railDie}
              <View
                style={{ alignSelf: "stretch" }}
                onLayout={(e) => {
                  rail.current.buttons = e.nativeEvent.layout.y;
                }}
              >
                {actionCluster}
              </View>
            </View>
          </View>
        ) : (
          <>
            <View
              style={{ flex: 1, justifyContent: "center" }}
              onLayout={(e) => {
                place.current.areaTop = e.nativeEvent.layout.y;
                place.current.areaHeight = e.nativeEvent.layout.height;
                settleGame();
              }}
            >
              <Animated.View
                style={gameStyle}
                onLayout={(e) => {
                  place.current.gameTop = e.nativeEvent.layout.y;
                  place.current.gameHeight = e.nativeEvent.layout.height;
                  settleGame();
                }}
              >
                {/* Top-of-board profiles (screen corners), then the board, then
                    bottom. zIndex keeps chat bubbles (which pop past the row's
                    bounds toward the board) drawing over the board, not under. */}
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: space.sm, zIndex: 2 }}>
                  {cornerChip(TL)}
                  {cornerChip(TR)}
                </View>

                {boardWithToast}

                {/* The local player's yard is bottom-left, so their chip + die live here. */}
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: space.sm, zIndex: 2 }}>
                  {cornerChip(BL)}
                  {cornerChip(BR)}
                </View>
              </Animated.View>
            </View>

            <View
              onLayout={(e) => {
                place.current.footer = e.nativeEvent.layout.height;
                settleGame();
              }}
            >
              {messageBlock}
              {actionCluster}
            </View>
          </>
        )}
      </ContentColumn>

      {celebrating && champion && (
        <WinnerCelebration
          winnerName={nameFor?.(champion.id) ?? colorLabel(champion.color)}
          winnerColor={champion.color}
          winnerAvatar={avatarFor?.(champion.id) ?? null}
          gameOver={finished}
          iWon={!!mySeat && champion.id === mySeat.id}
          onSeeResults={finished ? undefined : openStandings}
          pot={pot}
          onStay={() => {
            fromCelebration.current = finished;
            // Staying on the board is never an ad moment, finished or not: the
            // ad waits until the player leaves and is back on Home.
            setCelebrating(false);
          }}
          onLeave={() => {
            setCelebrating(false);
            leaveAfterAd();
          }}
        />
      )}

      {/* Only while the game runs on: once it's over the results leaderboard is
          the better answer, and the champion already has WinnerCelebration. */}
      {finishPrompt && !finished && !celebrating && mySeat && (
        <FinishedPrompt
          place={myPlaceIndex + 1}
          color={mySeat.color}
          avatarId={avatarFor?.(mySeat.id) ?? null}
          reward={payoutSplit(stake, state.players.length)[myPlaceIndex] ?? 0}
          onSeeResults={openStandings}
          // Staying to watch is mid-match by definition — never an ad here.
          onWatch={() => setFinishPrompt(false)}
          onLeave={() => {
            setFinishPrompt(false);
            leaveAfterAd();
          }}
        />
      )}

      {removedPrompt && removed && !finished && !celebrating && (
        <RemovedPrompt
          stake={stake}
          onWatch={() => setRemovedPrompt(false)}
          onHome={leaveAfterAd}
        />
      )}

      {/* The end-of-match results, or the early read a finished seat asked for.
          Live it drops the rematch controls (there is still a match on) and the
          entry delay (a tapped button has to answer at once); when the match
          does end this same overlay settles into its final form in place. */}
      {((finished && !celebrating) || liveStandings) && (
        <ResultsOverlay
          state={state}
          nameFor={nameFor}
          avatarFor={avatarFor}
          countryFor={countryFor}
          onRematch={finished ? onRematch : undefined}
          rematch={finished ? rematch : undefined}
          footnote={finished ? resultsFootnote : null}
          canAddFriends={!!chat && !chat.reactionsOnly}
          stake={stake}
          live={!finished}
          onBackToGame={() => setStandingsOpen(false)}
          enterDelayMs={fromCelebration.current || liveStandings ? 100 : 900}
          onChallenge={finished && !!mySeat && championId === mySeat.id ? () => void shareChallenge() : undefined}
          onPlayWithFriends={
            finished && inviteFriendsAfter
              ? () => {
                  useRoomInvite.getState().request();
                  leaveAfterAd();
                }
              : undefined
          }
          onCollect={
            finished
              ? (sheet) => {
                  useHomeSheet.getState().request(sheet);
                  leaveAfterAd();
                }
              : undefined
          }
          onHome={leaveAfterAd}
        />
      )}

      {paused && !finished && (
        <PauseMenu
          onResume={() => setPaused(false)}
          onLeave={() => {
            setPaused(false);
            leaveAfterAd();
          }}
          confirmLeave={confirmLeave}
          // Only a seat still racing has anything to lose: a player who already
          // finished keeps their place in finishedOrder, and the server pays it
          // out when the match ends whether or not they stayed to watch.
          forfeitCoins={stillPlaying ? stake : 0}
          // Already home: the standings are the one thing left to look at, and
          // "Watch the rest" shouldn't have been a one-way door.
          onSeeStandings={iFinished ? openStandings : undefined}
          // Online only (local play has no turn clock): the match is waiting on
          // this player while the sheet covers the board.
          yourTurn={!!turnTimer && canAct && (state.phase === "awaiting-roll" || state.phase === "awaiting-move")}
        />
      )}

      {trayOpen && (
        <ReactionBar
          columnWidth={colWidth}
          {...(railed
            ? { bottom: insets.bottom, railWidth: rail.current.width, ...railTray(rail.current.width, rail.current.area - rail.current.top - rail.current.buttons) }
            : { bottom: insets.bottom + TRAY_BOTTOM, cell, columns: TRAY_COLUMNS })}
          onSend={chat.onSendReaction}
          onClose={() => setReactionsOpen(false)}
        />
      )}

      {chatShown && chat && (
        <ChatSheet
          events={chat.events}
          myUserId={chat.myUserId}
          senderOf={senderOf}
          turn={chatTurn}
          initialDraft={chatDraft.current}
          onDraftChange={(draft) => {
            chatDraft.current = draft;
          }}
          onTyping={chat.onTyping}
          onSend={chat.onSendMessage}
          // One tap says it and gets back to the game, where it pops up by the
          // player's own avatar.
          onQuick={(text) => closeChatThen(() => chat.onSendMessage(text))}
          onRetry={chat.onRetryMessage ?? NOOP}
          onReport={chat.onReport ?? NOOP}
          onRoll={() =>
            closeChatThen(() => {
              if (canRollRef.current) rollRef.current();
            })
          }
          onClose={() => setChatOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}
