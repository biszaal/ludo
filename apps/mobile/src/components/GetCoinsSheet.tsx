/**
 * Where coins come from: every way the app has, in one window. The daily bonus, the
 * spin, a video, gems, a friend and, only when truly at zero, the once-a-day grant that
 * is enough for one more game.
 *
 * Everything offered here buys ACCESS (match entry) or APPEARANCE. Nothing in this
 * window, now or later, may improve anyone's chance of winning a match.
 *
 * Only the video and the zero-coins grant pay here. The bonus, the spin and the gems are
 * doorways: each has one place that pays it (DailyBonusSheet, SpinSheet, the shop's Gems
 * tab), so there is one set of edge cases.
 *
 * What each tile says is decided in lib/getCoins.ts.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { CoinWayTile } from "./CoinWayTile";
import { centreOf, type ViewRef } from "./GiftNoteSheet";
import { HomePiece, SquarePiece } from "./HomePiece";
import { RaisedWindow } from "./RaisedWindow";
import { RewardFlight, flying, type Flight } from "./RewardFlight";
import { PROBLEM } from "./SetupParts";
import { WELL } from "./Slab";
import { goToTab } from "./TabDock";
import { useWalletPulse } from "./WalletPulse";
import { adRewardQuota, type AdRewardQuota } from "../net/api";
import { useConfig } from "../store/configStore";
import { useCosmeticsUI } from "../store/cosmeticsUI";
import { useFriends } from "../store/friendsStore";
import { useReferrals } from "../store/referralStore";
import { useSpin } from "../store/spinStore";
import { useWallet } from "../store/walletStore";
import { watchForReward } from "../lib/ads/rewarded";
import { useAdsReady } from "../lib/ads/useAdsReady";
import { dailyRoad } from "../lib/dailyRoad";
import { formatExact } from "../lib/format";
import { HOARD, coinRows, coinWays, coinsFit, type CoinWayId } from "../lib/getCoins";
import { shareFriendCode } from "../lib/invite";
import { tileWidth } from "../lib/setupWindow";
import { playSound } from "../lib/sound";
import { tileView } from "../lib/spin";
import { useLayout } from "../lib/useLayout";
import { useEffectsTier } from "../lib/useMotion";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** The pile's drawing leaves room for its shadow on the right; this puts the coins themselves in the middle. */
const HOARD_ASIDE = 0.037;

interface GetCoinsSheetProps {
  onClose: () => void;
  /** Opens the daily road, which owns the claim. */
  onDailyBonus: () => void;
  /** Opens the wheel. */
  onSpin: () => void;
}

export function GetCoinsSheet({ onClose, onDailyBonus, onSpin }: GetCoinsSheetProps) {
  const t = useT();
  const balance = useWallet((s) => s.balance);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const pityAvailable = useWallet((s) => s.pityAvailable);
  const economy = useConfig((s) => s.config.economy);
  const gems = useConfig((s) => s.config.gems);
  const adOn = useConfig((s) => s.config.ads.rewarded.coinGrant);
  const adReady = useAdsReady();
  const spin = useSpin((s) => s.state);
  const referral = useReferrals((s) => s.data?.config);
  const still = useEffectsTier() === "still";

  const [quota, setQuota] = useState<AdRewardQuota | null>(null);
  // Asked again after a video instead of counted here: only the server knows whether
  // that one was paid. No answer leaves the tile as it is.
  const loadQuota = () => void adRewardQuota("coins").then(setQuota, () => {});
  useEffect(() => {
    void useWallet.getState().refresh();
    void useSpin.getState().refresh();
    void useReferrals.getState().load();
    void useFriends.getState().loadMyCode();
    loadQuota();
  }, []);

  /** The way being paid, from the press until its coins are home. */
  const [taking, setTaking] = useState<CoinWayId | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);

  const wheel = spin?.next?.wheel ?? spin?.tier ?? "silver";
  const rows = coinRows(
    coinWays({
      known: balance !== null,
      // Its tile stays until the coins have left it: the window would jump under them.
      rescue: pityAvailable || taking === "rescue" ? economy.quickStake : null,
      road: dailyRoad({ streakDay, bonusClaimable }, economy, gems.enabled),
      spin: tileView(spin, Date.now()),
      wheel,
      ad: adOn ? { ready: adReady, quota } : null,
      coinsPerGem: gems.enabled ? gems.exchangeRate : null,
      invite: referral?.enabled ? { coins: referral.inviterCoins, games: referral.gamesRequired } : null,
    }),
  );
  const fit = useCoinsFit(rows);
  const { scale } = fit;

  const [note, setNote] = useState<{ text: string; problem: boolean } | null>(null);
  const say = (text: string, problem = false) => setNote({ text, problem });
  /** The coins are paid and still on their way up: the balance waits for them. */
  const [paying, setPaying] = useState(false);
  const pulse = useWalletPulse(balance, 0, paying);
  const counter = useRef<ViewRef>(null);
  const tiles = useRef<Partial<Record<CoinWayId, ViewRef | null>>>({});

  /** Take the coins `claim` answers with, and fly them from its tile to the balance. */
  const collect = async (id: CoinWayId, claim: () => Promise<number>) => {
    if (taking) return;
    setTaking(id);
    setNote(null);
    setPaying(true);
    let got = 0;
    try {
      got = await claim();
    } catch {
      say(t("coins.notAvailable"), true);
    }
    if (got > 0) {
      playSound("ding");
      say(t("gems.gainedCoins", { coins: got }));
      const trip: Flight = { from: { coin: centreOf(tiles.current[id] ?? null) ?? undefined }, to: { coin: centreOf(counter.current) ?? undefined } };
      if (!still && flying(trip).length > 0) return setFlight(trip);
    }
    setPaying(false);
    setTaking(null);
  };

  const watchAd = async () => {
    const res = await watchForReward("coins");
    loadQuota();
    if (res.status === "granted") return res.coins;
    if (res.status === "pending") say(t("coins.rewardOnWay"));
    // Closed before the reward point: nothing was earned, and saying nothing left
    // people thinking the reward had been lost.
    if (res.status === "dismissed") say(t("coins.watchFullAd"), true);
    if (res.status === "unavailable") say(res.message ?? t("coins.noAdAvailable"), true);
    return 0;
  };

  const rescue = async () => {
    const got = await useWallet.getState().claimPity();
    if (got === 0) say(t("coins.notAvailable"), true);
    return got;
  };

  const press: Record<CoinWayId, () => void | Promise<void>> = {
    rescue: () => void collect("rescue", rescue),
    bonus: onDailyBonus,
    spin: onSpin,
    // A dead tile explains nothing, so it answers in both of its dimmed states.
    ad: () => {
      if (quota?.remaining === 0) return say(t("coins.capReached"), true);
      if (!adReady) return say(t("coins.noAdAvailable"), true);
      void collect("ad", watchAd);
    },
    gems: () => {
      onClose();
      useCosmeticsUI.getState().setTab("gems");
      goToTab("shop");
    },
    invite: async () => {
      if (!(await shareFriendCode())) say(t("coins.notAvailable"), true);
    },
  };

  const landed = () => {
    setFlight(null);
    setTaking(null);
  };

  return (
    <RaisedWindow
      title={t("coins.getCoins")}
      onClose={onClose}
      scale={scale}
      gap={fit.gap}
      padTop={fit.padTop}
      padBottom={fit.padBottom}
      art={{
        node: <HomePiece name="hoard" width={HOARD.w * fit.art * scale} style={{ marginLeft: HOARD.w * HOARD_ASIDE * 2 * fit.art * scale }} />,
        height: HOARD.h * fit.art * scale,
        inside: (HOARD.h - HOARD.up) * fit.art * scale,
      }}
      over={flight ? <RewardFlight flight={flight} onLand={() => setPaying(false)} onDone={landed} /> : null}
      footer={
        // Two lines high whatever it says, so that nothing moves when a word replaces it.
        <View style={{ minHeight: fit.foot, justifyContent: "center" }}>
          <Text
            accessibilityLiveRegion={note ? "polite" : "none"}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={1.3}
            style={{ fontFamily: note ? font.semibold : font.medium, fontSize: 12.5 * scale, color: note ? (note.problem ? PROBLEM : palette.porcelain) : palette.mutedSteel, textAlign: "center", marginHorizontal: 6 }}
          >
            {note?.text ?? t("coins.neverAffectsPlay")}
          </Text>
        </View>
      }
    >
      <Animated.View style={[{ alignSelf: "center" }, pulse.style]}>
        <View
          ref={counter}
          collapsable={false}
          accessible
          accessibilityLabel={t("coins.count", { count: formatExact(balance ?? 0) })}
          style={{
            height: fit.balance,
            flexDirection: "row",
            alignItems: "center",
            gap: 7 * scale,
            paddingLeft: 10 * scale,
            paddingRight: 15 * scale,
            borderRadius: fit.balance / 2,
            ...WELL,
          }}
        >
          <SquarePiece name="coin" size={21 * scale} />
          {/* Exact here: this is where the compact pill's tap-to-reveal lands. */}
          <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: font.mono, fontSize: 18 * scale, color: palette.porcelain }}>
            {balance === null ? "…" : formatExact(pulse.shown ?? balance)}
          </Text>
        </View>
      </Animated.View>
      {rows.map((row) => (
        <View key={row[0]!.id} style={{ flexDirection: "row", gap: fit.gap }}>
          {row.map((way) => (
            <CoinWayTile
              key={way.id}
              ref={(view) => {
                tiles.current[way.id] = view;
              }}
              way={way}
              width={tileWidth(fit.inner, row.length, fit.gap)}
              height={row.length > 1 ? fit.tile : fit.wide}
              wide={row.length === 1}
              scale={scale}
              wheel={wheel}
              working={taking === way.id && !flight}
              onPress={() => void press[way.id]()}
            />
          ))}
        </View>
      ))}
    </RaisedWindow>
  );
}

/** The sizes for this screen, as it was on opening: a tile that changes size under a finger is worse than scrolling. */
function useCoinsFit(rows: { length: number }[]) {
  const { width, height } = useSafeAreaFrame();
  const { insets, scale } = useLayout();
  const [opened, setOpened] = useState(rows);
  // More rows than that can still arrive with the server's answers.
  if (rows.length > opened.length) setOpened(rows);
  return useMemo(
    () => coinsFit({ width, height, top: insets.top, bottom: insets.bottom, scale, rows: opened }),
    [width, height, insets.top, insets.bottom, scale, opened],
  );
}
