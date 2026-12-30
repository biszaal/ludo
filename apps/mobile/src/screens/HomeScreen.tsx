/**
 * Home hub — a genuinely no-scroll arcade lobby in the app's own felt language:
 * status header, the equipped-cosmetics diorama in the lamplight over one
 * dominant PLAY CTA, a terse mode-tile row, and the drawn-glyph dock.
 *
 * The hub fits the window it is given rather than assuming one. We measure the
 * column (window minus safe area minus whatever the ad strip actually claims)
 * and homeMetrics budgets the tower into it: the furniture compresses on a
 * short phone, grows a little on a tall one, and the still-life takes what is
 * left. No ScrollView — on every screen the dock is on screen, not under a fold.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Canvas, Group } from "@shopify/react-native-skia";
import { TableBackground } from "../components/TableBackground";
import { PawnShape } from "../components/Board";
import { HeroDiorama } from "../components/HeroDiorama";
import { PlayCta } from "../components/PlayCta";
import { ModeTile } from "../components/ModeTile";
import { HomeDock } from "../components/HomeDock";
import { DailyChestTile } from "../components/DailyChestTile";
import { RoomSheet } from "../components/RoomSheet";
import { QuickSetupSheet } from "../components/QuickSetupSheet";
import { PlaySetupSheet, type PlayMode } from "../components/PlaySetupSheet";
import { ProfileChip } from "../components/ProfileChip";
import { CoinsPill } from "../components/CoinsPill";
import { GemsPill } from "../components/GemsPill";
import { GetCoinsSheet } from "../components/GetCoinsSheet";
import { DailyBonusSheet } from "../components/DailyBonusSheet";
import { SpinTile, SpinTilePlaceholder } from "../components/SpinTile";
import { useSpinWindowReady } from "../components/SpinWindow";
import { SpinSheet } from "../components/SpinSheet";
import { useSpin } from "../store/spinStore";
import { firstSpinDue, tileView } from "../lib/spin";
import { AccountSheet } from "../components/AccountSheet";
import { GuestBanner, useGuestStrip } from "../components/GuestBanner";
import { useSavePrompt } from "../lib/useSavePrompt";
import { savePromptCopy } from "../lib/savePrompt";
import { AdSlot, useAdSlotHeight } from "../components/AdSlot";
import { CycleGlyph, PeopleGlyph } from "../components/HomeGlyphs";
import { ContentColumn } from "../components/ContentColumn";
import { stillDieColors } from "../components/DieStill";
import { useLayout } from "../lib/useLayout";
import { applyPendingUpdate } from "../lib/updates";
import { homeMetrics, HOME_EVENT_STRIP, HOME_GUEST_STRIP } from "../lib/layout";
import { useWallet } from "../store/walletStore";
import { useConfig } from "../store/configStore";
import { resolveBoardTheme, type BoardTheme } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { useGameStore } from "../store/gameStore";
import { useFrenzyStore } from "../store/frenzyStore";
import { useOnlineStore } from "../store/onlineStore";
import { pollPresence, useFriends } from "../store/friendsStore";
import { useNav } from "../store/navStore";
import { useProfile } from "../store/profileStore";
import { useRoomInvite } from "../store/roomInviteStore";
import { useHomeSheet } from "../store/homeSheetStore";
import { inviteRoomOnWhatsApp } from "../lib/invite";
import { useSettings } from "../store/settingsStore";
import { incomingRequests, onlineFriendCount } from "../lib/friendship";
import { eventBanner, nextDailyBonus, utcDay, weekendEventBanner } from "../lib/economy";
import { EventBanner } from "../components/EventBanner";
import { shouldAutoShow, useDailyBonus } from "../store/dailyBonusStore";
import { useStats, useStatsLoaded } from "../store/statsStore";
import { introEntry, playedAnyGame } from "../lib/firstGame";
import { headedForGame, stageOnHome } from "../lib/firstGameFlow";
import { claimFirstGame } from "../lib/firstGameClaimLive";
import { FirstGameRewardSheet } from "../components/FirstGameRewardSheet";
import { GiftNoteSheet, centreOf, type PrizePoints, type ViewRef } from "../components/GiftNoteSheet";
import { RewardFlight, flying, type Flight } from "../components/RewardFlight";
import { useGifts } from "../store/giftStore";
import { useFullMotion } from "../lib/useMotion";
import type { Currency, GiftNote } from "../lib/gifts";
import { useWelcomeIntro } from "../lib/useWelcomeIntro";
import { introStep } from "../lib/firstRun";
import { markFirstRun } from "../lib/firstRunTracker";
import { WelcomeIntro, type IntroChoice } from "../components/WelcomeIntro";
import { unannounced } from "../lib/referrals";
import { useReferrals } from "../store/referralStore";
import { ReferralNotice } from "../components/ReferralNotice";
import { font, palette, space } from "../theme";
import { useT } from "../i18n";

export function HomeScreen() {
  const t = useT();
  const [sheetMode, setSheetMode] = useState<PlayMode | null>(null);
  const [coinsSheet, setCoinsSheet] = useState(false);
  const [roomSheet, setRoomSheet] = useState(false);
  const [quickSheet, setQuickSheet] = useState(false);
  const [quickSize, setQuickSize] = useState<2 | 4>(2);
  const [bonusSheet, setBonusSheet] = useState(false);
  const [spinSheet, setSpinSheet] = useState(false);
  // Reward spin (0086). Its slot is held from the first frame, as a placeholder
  // until the server answers, so the row does not re-flow when the tile lands.
  // Only a definite "off" from the server (spin disabled for this player) hands
  // the chest the whole row. A null state is "not read yet" or "read failed",
  // and Home re-reads on every visit, so it keeps the placeholder.
  const spinState = useSpin((s) => s.state);
  useSpinWindowReady(!!spinState?.next);
  const spinShown = tileView(spinState, Date.now()).kind !== "hidden";
  const spinOff = spinState !== null && !spinShown;
  const firstSpinShown = useProfile((s) => s.firstSpinShown);
  const firstSpinPending = firstSpinDue(spinState, firstSpinShown);
  /**
   * The one place the save-account prompt is raised.
   *
   * Home, and only Home. The triggers behind it are a purchase, a balance worth
   * losing and a few games played — all of which are TRUE for a while, so the
   * question is not when they become true but when it is decent to interrupt.
   * Landing back on Home is that moment: a match has ended, nothing is at stake
   * on screen, and a dialog costs the player nothing. Firing it where the
   * triggers actually happen would put it over a results screen or a purchase
   * confirmation, both of which are somebody's good news.
   */
  const savePrompt = useSavePrompt();
  useEffect(() => {
    savePrompt.check();
  }, [savePrompt]);
  const [dioramaBox, setDioramaBox] = useState({ w: 0, h: 0 });
  const newLocalGame = useGameStore((s) => s.newLocalGame);
  const boardTheme = resolveBoardTheme(useSettings((s) => s.boardThemeId));
  const diceSkin = resolveDiceSkin(useProfile((s) => s.diceSkinId));
  // Entry fee is server-tunable; the store's constant is only an offline floor.
  const stake = useConfig((s) => s.config.economy.quickStake);
  const economy = useConfig((s) => s.config.economy);

  const onlineStatus = useOnlineStore((s) => s.status);
  const invitePending = useRoomInvite((s) => s.pending);
  const sheetRequested = useHomeSheet((s) => s.pending);
  const connecting = onlineStatus === "connecting";

  // A brand-new player meets the welcome intro, which ends on the choice of
  // game, and sees no calendar before their first game (lib/firstGame.ts).
  // PLAY itself is the setup popup for everyone.
  const balance = useWallet((s) => s.balance);
  const statsLoaded = useStatsLoaded();
  const totals = useStats((s) => s.totals);
  const playedBefore = playedAnyGame(statsLoaded ? totals : null);
  const intro = useWelcomeIntro();

  // The welcome gift (lib/firstGameFlow.ts). With the server switch on, closing
  // the intro puts it on offer, and the first game finished after that, online
  // or offline, earns it. The claim goes when that game finishes; Home shows
  // what was paid.
  const firstStage = useProfile((s) => s.firstGameStage);
  const firstPayout = useProfile((s) => s.firstGamePayout);
  const atHome = useNav((s) => s.stack[s.stack.length - 1]?.name === "home");
  const [firstReward, setFirstReward] = useState<{ coins: number; gems: number } | null>(null);
  const claimingFirst = useRef(false);
  const finishedGames = totals.ai.played + totals.pass.played + totals.online.played;
  useEffect(() => {
    if (!statsLoaded) return;
    // An online pick from the intro searches from Home before the lobby or
    // board opens, and a friend's room code is typed into a sheet on Home. Both
    // count as in a game, or the name screen would cover them.
    const atGame = headedForGame({ atHome, connecting, enteringCode: roomSheet });
    const next = stageOnHome(firstStage, finishedGames, atGame);
    if (next !== firstStage) useProfile.getState().setFirstGameStage(next);
  }, [firstStage, finishedGames, atHome, connecting, roomSheet, statsLoaded]);
  useEffect(() => {
    if (firstStage !== "reward" || !atHome || firstReward) return;
    if (firstPayout) {
      setFirstReward(firstPayout);
      return;
    }
    // No answer kept: the call at the game's end failed, or that game finished
    // before this build. Claim from here; a payment lands in firstPayout and
    // brings this effect back to show it.
    if (claimingFirst.current) return;
    claimingFirst.current = true;
    void claimFirstGame()
      .then((outcome) => {
        // Offline here too: no reward screen, and the name step carries on.
        if (outcome === "failed") useProfile.getState().setFirstGameStage("done");
      })
      .finally(() => {
        claimingFirst.current = false;
      });
  }, [firstStage, atHome, firstReward, firstPayout]);
  const nameSeen = useProfile((s) => s.namePromptSeen);
  useEffect(() => {
    // After the name step (or its skip), offer to keep the progress: the
    // existing save-account rule decides, and the gem just paid makes it ask.
    // "owed" counts too: a gift still waiting on a finished game must not hold
    // the save-your-account prompt back indefinitely.
    if ((firstStage === "done" || firstStage === "owed") && nameSeen) savePrompt.check();
  }, [firstStage, nameSeen, savePrompt]);
  const openQuick = (size: 2 | 4) => {
    setQuickSize(size);
    setQuickSheet(true);
  };
  const onIntroPick = (choice: IntroChoice) => {
    markFirstRun(choice === "ai" ? "pick_computer" : choice === 2 ? "pick_online_2" : "pick_online_4");
    intro.done();
    if (choice === "ai") {
      newLocalGame({ players: 2, bots: 1, rules: {} });
      return;
    }
    const entry = introEntry(balance, economy.stakeTiers);
    // Not covered: the popup is where "not enough coins" and the ad entry live.
    if (entry === null) return openQuick(choice);
    void useOnlineStore
      .getState()
      .quickMatch(choice, entry, "classic")
      .then(() => {
        // The popup is where a quick-match error is shown, so a failure lands there.
        if (useOnlineStore.getState().status === "error") openQuick(choice);
      });
  };

  const onIntroScreen = (index: number) => {
    const step = introStep(index);
    if (step) markFirstRun(step);
  };
  const introDone = intro.done;
  const onIntroSkip = useCallback(() => {
    markFirstRun("skip");
    introDone();
  }, [introDone]);

  // Referral rewards (0082): fetched at most every 5 minutes, because Home
  // remounts after every game. One pop-up at a time, and only when no other
  // Home sheet is open: it is the least urgent thing this screen can say.
  const referralData = useReferrals((s) => s.data);
  const announcedReferrals = useReferrals((s) => s.announced);
  useEffect(() => {
    void useReferrals.getState().load();
  }, []);
  const referralNotice =
    referralData?.config.enabled === true ? (unannounced(referralData, announcedReferrals)[0] ?? null) : null;

  // A gift with a note (0104). It opens by itself when Home has nothing else up
  // or on its way, and once open it stays until the player closes it.
  const gift = useGifts((s) => s.notes[0] ?? null);
  const [giftOpen, setGiftOpen] = useState<GiftNote | null>(null);
  const fullMotion = useFullMotion();
  const coinsPill = useRef<ViewRef>(null);
  const gemsPill = useRef<ViewRef>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [landed, setLanded] = useState<Record<Currency, number>>({ coin: 0, gem: 0 });
  const land = useCallback((kind: Currency) => setLanded((n) => ({ ...n, [kind]: n[kind] + 1 })), []);
  useEffect(() => {
    void useGifts.getState().load();
  }, []);
  // Nothing else opens by itself until the letter is closed and its coins are up.
  const giftTurn = gift !== null || giftOpen !== null || flight !== null;
  const giftMustWait =
    flight !== null || !atHome || connecting || invitePending || sheetRequested !== null || intro.show ||
    firstStage === "reward" || firstReward !== null || savePrompt.reason !== null ||
    sheetMode !== null || coinsSheet || roomSheet || quickSheet || bonusSheet || spinSheet;
  useEffect(() => {
    if (gift && !giftOpen && !giftMustWait) setGiftOpen(gift);
  }, [gift, giftOpen, giftMustWait]);
  const closeGift = (note: GiftNote, from: PrizePoints) => {
    setGiftOpen(null);
    useGifts.getState().close(note.id);
    void refreshWallet();
    const trip: Flight = { from, to: { coin: centreOf(coinsPill.current) ?? undefined, gem: centreOf(gemsPill.current) ?? undefined } };
    if (fullMotion && flying(trip).length > 0) return setFlight(trip);
    if (note.coins > 0) land("coin");
    if (note.gems > 0) land("gem");
  };

  const push = useNav((s) => s.push);
  const friendships = useFriends((s) => s.friendships);
  const myUserId = useFriends((s) => s.userId);
  const presence = useFriends((s) => s.presence);
  const requestCount = incomingRequests(friendships, myUserId).length;
  const onlineCount = onlineFriendCount(friendships, myUserId, presence, Date.now());

  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  // Unread wallet: the chest shows a placeholder line, not its defaults.
  const walletLoading = useWallet((s) => s.balance === null);

  const { insets, height: windowH, scale } = useLayout();
  const s = (n: number) => Math.round(n * scale);

  // The guest strip is furniture like the rest, so the budget has to know about
  // it before it runs. Asked here rather than inside the strip because a strip
  // that sized itself would have to float, and the only place left to float
  // over is the dock.
  const guest = useGuestStrip();
  // The event banner is budgeted the same way: the Double Daily Bonus weekend
  // (0091) when it runs, otherwise the weekend events (0098).
  const doubleDaily = useWallet((st) => st.doubleDaily);
  const weekendStreak = useWallet((st) => st.weekendStreak);
  const friendsWeekend = useWallet((st) => st.friendsWeekend);
  const eventKind = eventBanner(doubleDaily, bonusClaimable) ?? weekendEventBanner(weekendStreak, friendsWeekend, bonusClaimable);
  const eventCoins = (eventKind?.startsWith("friends") ? friendsWeekend?.coins : weekendStreak?.coins) ?? 0;
  const eventH = eventKind ? s(HOME_EVENT_STRIP) : 0;
  const stripH = (guest.visible ? s(HOME_GUEST_STRIP) : 0) + eventH;

  // The banner sits in the tower, just above the dock (owner request,
  // 2026-11-16 — it used to be anchored under the dock, at the bottom edge). So
  // like the guest strip it is furniture the budget must know about before it
  // runs: its reserved height from the first frame, then its measured box, which
  // also carries the gap above it and any extra points the SDK's banner takes.
  const adReserve = useAdSlotHeight("home");
  const [adBoxH, setAdBoxH] = useState<number | null>(null);
  const adH = adReserve > 0 ? (adBoxH ?? adReserve) : 0;

  // The tower's own box. The window-minus-insets estimate only covers the first
  // frame, before onLayout lands.
  const [columnH, setColumnH] = useState(0);
  const metrics = homeMetrics((columnH || windowH - insets.top - insets.bottom) - stripH - adH, scale);
  // Tile art tracks the budgeted tile, so a compressed row shrinks its glyphs
  // with it instead of pressing fixed-size art against the label.
  const tileK = metrics.tile / Math.round(96 * scale);

  // Balance freshness: on mount, and again whenever a game hands us back home
  // (the online store refreshes on finish; this catches stake debits too).
  const refreshWallet = useWallet((s) => s.refresh);
  useEffect(() => {
    void refreshWallet();
    // What spins are owed changes with the same events (a finished game, a new day).
    void useSpin.getState().refresh();
  }, [refreshWallet, onlineStatus]);

  // Show the streak calendar once a day, after the wallet read settles — the
  // claimable flag is server-derived, so opening before it lands would flash a
  // stale state. The store only guards against re-popping: Home remounts on
  // every popTo("home"), and a calendar that reopens after each match nags.
  useEffect(() => {
    // Never on top of the spin sheet or the intro; this runs again when they close.
    // The first-game spin goes first when it is about to open by itself, and so
    // does a gift waiting to be read.
    if (!bonusClaimable || giftTurn || spinSheet || intro.show || firstSpinPending || invitePending || sheetRequested || firstStage === "reward") return;
    const today = utcDay();
    if (!shouldAutoShow(useDailyBonus.getState(), true, today, playedBefore)) return;
    useDailyBonus.getState().noteAutoShown(today);
    setBonusSheet(true);
  }, [bonusClaimable, giftTurn, playedBefore, spinSheet, intro.show, firstSpinPending, invitePending, sheetRequested, firstStage]);

  // The first-game spin opens by itself, once per device, the first time Home
  // finds it owed: right after a player's first finished game, the reward
  // moment the tile alone was not delivering (0 of 5 new finishers claimed it
  // within a day). Dismissed, it never opens itself again; the tile keeps its
  // badge. Never over the intro or the bonus calendar.
  useEffect(() => {
    if (!firstSpinPending || giftTurn || spinSheet || bonusSheet || intro.show || invitePending || sheetRequested || firstStage === "reward") return;
    useProfile.getState().markFirstSpinShown();
    setSpinSheet(true);
  }, [firstSpinPending, giftTurn, spinSheet, bonusSheet, intro.show, invitePending, sheetRequested, firstStage]);

  // "Collect today's chest" / "Take your free spin" on a results screen: the
  // game has been left, so open the sheet the player asked for. Ahead of the
  // automatic ones above, which wait while a request is parked; cleared first,
  // so a remount can't open it twice.
  useEffect(() => {
    if (!sheetRequested || giftOpen || flight || spinSheet || bonusSheet || intro.show || invitePending || firstStage === "reward") return;
    useHomeSheet.getState().clear();
    if (sheetRequested === "spin") {
      if (firstSpinPending) useProfile.getState().markFirstSpinShown();
      setSpinSheet(true);
    } else {
      useDailyBonus.getState().noteAutoShown(utcDay());
      setBonusSheet(true);
    }
  }, [sheetRequested, giftOpen, flight, spinSheet, bonusSheet, intro.show, invitePending, firstStage, firstSpinPending]);

  // "Play with friends on WhatsApp" from a results screen: the game has been
  // left, so once the online store is idle, open a free room (create() takes
  // the player to its lobby) and hand its link to WhatsApp. Cleared first, so
  // a remount can't open a second room.
  useEffect(() => {
    if (!invitePending || (onlineStatus !== "idle" && onlineStatus !== "error")) return;
    useRoomInvite.getState().clear();
    void (async () => {
      await useOnlineStore.getState().create(0);
      const room = useOnlineStore.getState();
      if (room.status === "lobby" && room.roomCode) await inviteRoomOnWhatsApp(room.roomCode, 0);
    })();
  }, [invitePending, onlineStatus]);

  // Warm the presence map so the friends-online line is real, not stale.
  useEffect(() => pollPresence(), []);

  // Landing on Home is the moment an unsafe app becomes a safe one: no game of
  // either kind is alive and nothing is half-finished, which is the only state
  // an OTA reload may interrupt. Home remounts on every popTo("home"), so a
  // player who finishes a match and stays in the app picks up a waiting update
  // here rather than at some cold launch days away. No-ops when nothing is
  // pending, which is almost always.
  useEffect(() => applyPendingUpdate(), []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />

      {/* The whole hub sits in a centered column: on a tablet it holds a
          comfortable width instead of stretching chips to the far edges; on a
          phone the column is full-width (a no-op). */}
      {/* The tower is measured as one box — hub, banner and dock — so the budget
          sees exactly the room there is. Inside it, the hub and the dock each
          hold the centered column; the banner between them spans the full
          width, which is what an anchored adaptive banner is sized for. */}
      <View style={{ flex: 1 }} onLayout={(e) => setColumnH(e.nativeEvent.layout.height)}>
      <ContentColumn style={{ flex: 1 }}>
      {/* Status header — wallet left, identity + settings right. The wordmark
          is dropped here (the diorama and app icon carry the brand; the
          animated mark still opens on the loading screen), so the two edges
          balance instead of piling four chips against the right. */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.lg, paddingTop: metrics.headerPad }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <View ref={coinsPill} collapsable={false}>
            <CoinsPill placeholder onPress={() => setCoinsSheet(true)} nudge={landed.coin} />
          </View>
          <View ref={gemsPill} collapsable={false}>
            <GemsPill placeholder nudge={landed.gem} />
          </View>
        </View>
        <ProfileChip />
      </View>

      {/* Event banner, only inside an event's window. A waiting claim (the
          2x one, or the chest that moves the weekend streak along) opens the
          bonus calendar; a friend game still to play opens a free room and
          sends its link on WhatsApp; anything already won, the spin. */}
      {eventKind ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: metrics.gap }}>
          <EventBanner
            kind={eventKind}
            height={eventH - metrics.gap}
            coins={eventCoins}
            onPress={() => {
              if (eventKind === "claim" || eventKind === "streakClaim" || eventKind === "streakFinish") setBonusSheet(true);
              else if (eventKind === "friendsPlay") useRoomInvite.getState().request();
              else setSpinSheet(true);
            }}
          />
        </View>
      ) : null}

      {/* Hero zone — the only part of the column that flexes, so any slack the
          budget leaves (or any point it misjudges) lands on the felt around the
          still-life rather than pushing the dock off the bottom. */}
      <View style={{ flex: 1, minHeight: 0, paddingHorizontal: space.lg, paddingTop: metrics.gap, gap: metrics.gap }}>
        {/* The spin tile shares the chest's row and height, so the hub's budget
            is the same with it or without it. */}
        {!spinOff ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <DailyChestTile
              onPress={() => setBonusSheet(true)}
              claimable={bonusClaimable}
              streakDay={streakDay}
              nextBonus={nextDailyBonus(streakDay, economy)}
              height={metrics.chest}
              fill
              loading={walletLoading}
            />
            {spinShown ? (
              <SpinTile state={spinState} onPress={() => setSpinSheet(true)} height={metrics.chest} />
            ) : (
              <SpinTilePlaceholder height={metrics.chest} />
            )}
          </View>
        ) : (
          <DailyChestTile
            onPress={() => setBonusSheet(true)}
            claimable={bonusClaimable}
            streakDay={streakDay}
            nextBonus={nextDailyBonus(streakDay, economy)}
            height={metrics.chest}
            loading={walletLoading}
          />
        )}

        <View
          style={{ flex: 1, minHeight: 0, alignSelf: "stretch", justifyContent: "center" }}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setDioramaBox({ w: width, h: height });
          }}
        >
          <HeroDiorama theme={boardTheme} diceSkin={diceSkin} width={dioramaBox.w} height={dioramaBox.h} scale={scale} />
        </View>

        <PlayCta stake={stake} busy={connecting} onPress={() => openQuick(2)} height={metrics.cta} />

        {/* Real presence only — invisible (not collapsed) at zero so the layout
            never reflows and the number is never faked. The budget drops the
            row entirely on a screen too short to spare it. */}
        {metrics.presence > 0 && (
          <View style={{ height: metrics.presence, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: onlineCount > 0 ? 1 : 0 }}>
            <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: "#4ADE80" }} />
            <Text style={{ fontFamily: font.medium, fontSize: s(13), color: palette.mutedSteel }}>
              {onlineCount === 1 ? "1 friend online" : `${onlineCount} friends online`}
            </Text>
          </View>
        )}
      </View>

      {/* Mode tiles — three across, deliberately equal (hub-only allowance). */}
      <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingTop: metrics.gap }}>
        <ModeTile
          label={t("home.playVsAi")}
          glyph={<VsAiGlyph theme={boardTheme} scale={scale * tileK} />}
          onPress={() => setSheetMode("ai")}
          height={metrics.tile}
        />
        <ModeTile
          label={t("home.passAndPlay")}
          glyph={<CycleGlyph size={Math.round(28 * scale * tileK)} />}
          onPress={() => setSheetMode("pass")}
          height={metrics.tile}
        />
        <ModeTile
          label={t("home.friendsRoom")}
          glyph={<PeopleGlyph size={Math.round(28 * scale * tileK)} />}
          onPress={() => setRoomSheet(true)}
          height={metrics.tile}
        />
      </View>

      {/* The guest strip sits between the tiles and the dock: last thing before
          the doorways, where it used to appear to be — but in the column, so it
          covers none of them. */}
      {guest.visible && (
        <View style={{ paddingHorizontal: space.lg, paddingTop: metrics.gap }}>
          <GuestBanner scale={scale} onSave={() => push("account")} onDismiss={guest.dismiss} />
        </View>
      )}

      </ContentColumn>

      {/* Banner — directly above the dock, never under it. It holds its height
          from the first frame (and nothing at all for a player with Remove Ads),
          so the hub's budget does not jump when an ad lands. */}
      {adReserve > 0 && (
        <View style={{ paddingTop: metrics.gap }} onLayout={(e) => setAdBoxH(e.nativeEvent.layout.height)}>
          <AdSlot slot="home" />
        </View>
      )}

      {/* Dock — doorways to everything that isn't playing. */}
      <ContentColumn>
      <View style={{ paddingHorizontal: space.lg, paddingTop: metrics.gap, paddingBottom: metrics.gap }}>
        {/* Home is the room you are already in: its item is lit, and inert. */}
        <HomeDock
          onHome={() => {}}
          onShop={() => push("shop")}
          onFriends={() => push("friends")}
          onAccount={() => push("account")}
          active="home"
          requestCount={requestCount}
          onlineCount={onlineCount}
          equipped={stillDieColors(diceSkin, boardTheme)}
          height={metrics.dock}
        />
      </View>
      </ContentColumn>
      </View>

      {sheetMode && (
        <PlaySetupSheet
          mode={sheetMode}
          onClose={() => setSheetMode(null)}
          onStart={(players, bots, rules, variant) => {
            setSheetMode(null);
            if (variant === "frenzy") useFrenzyStore.getState().newFrenzyGame({ players });
            else newLocalGame({ players, bots, rules, variant: variant === "blitz" ? "blitz" : undefined });
          }}
        />
      )}

      {firstReward && (
        <FirstGameRewardSheet
          coins={firstReward.coins}
          gems={firstReward.gems}
          onClose={() => {
            setFirstReward(null);
            useProfile.setState({ firstGameStage: "done", firstGamePayout: null });
          }}
        />
      )}
      {giftOpen && <GiftNoteSheet key={giftOpen.id} note={giftOpen} onClose={(from) => closeGift(giftOpen, from)} />}
      {flight && <RewardFlight flight={flight} onLand={land} onDone={() => setFlight(null)} />}
      {savePrompt.reason && !intro.show && !firstReward && !giftOpen && !flight && (
        <AccountSheet
          initialMode="save"
          heading={savePromptCopy(savePrompt.reason)}
          onClose={savePrompt.dismiss}
        />
      )}
      {coinsSheet && <GetCoinsSheet onClose={() => setCoinsSheet(false)} onDailyBonus={() => { setCoinsSheet(false); setBonusSheet(true); }} />}
      {bonusSheet && <DailyBonusSheet onClose={() => setBonusSheet(false)} />}
      {spinSheet && (
        <SpinSheet
          onClose={() => {
            setSpinSheet(false);
            void useSpin.getState().refresh();
          }}
        />
      )}
      {roomSheet && <RoomSheet onClose={() => setRoomSheet(false)} />}
      {referralNotice &&
        referralData &&
        !giftTurn &&
        !bonusSheet &&
        !spinSheet &&
        !coinsSheet &&
        !roomSheet &&
        !quickSheet &&
        !sheetMode &&
        !intro.show &&
        !savePrompt.reason && (
          <ReferralNotice
            item={referralNotice}
            gamesRequired={referralData.config.gamesRequired}
            onClose={() => {
              useReferrals.getState().markAnnounced([referralNotice.key]);
              void refreshWallet();
            }}
          />
        )}
      {quickSheet && (
        <QuickSetupSheet
          initialSize={quickSize}
          onClose={() => setQuickSheet(false)}
          onNeedCoins={() => {
            setQuickSheet(false);
            setCoinsSheet(true);
          }}
        />
      )}
      {/* Last, so it covers Home and every sheet: it is the first thing a new
          player sees, and Skip is the way out of it. */}
      {intro.show && (
        <WelcomeIntro
          entry={economy.stakeTiers[0] ?? 100}
          onPick={onIntroPick}
          onScreen={onIntroScreen}
          onSkip={onIntroSkip}
          onHaveCode={() => {
            markFirstRun("have_code");
            intro.done();
            setRoomSheet(true);
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** Two pawns squaring off — the vs-AI tile art, in the equipped theme. */
function VsAiGlyph({ theme, scale = 1 }: { theme: BoardTheme; scale?: number }) {
  return (
    <Canvas style={{ width: 44 * scale, height: 32 * scale }}>
      <Group transform={[{ scale }]}>
        <Group transform={[{ translateX: 30 }, { translateY: 20 }]}>
          <PawnShape r={9} color={theme.team.blue} />
        </Group>
        <Group transform={[{ translateX: 14 }, { translateY: 22 }]}>
          <PawnShape r={11} color={theme.team.red} />
        </Group>
      </Group>
    </Canvas>
  );
}
