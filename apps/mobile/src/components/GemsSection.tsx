/**
 * Everything gems: where they come from, and the one thing they turn into.
 *
 * This is the Shop's fourth tab rather than a sheet. Gems used to live behind a
 * slide-up that every gem pill opened, which put a whole surface between
 * wanting gems and getting them — and then a second confirm dialog in front of
 * the store's own. The tab is the destination now: the pill navigates here, and
 * a pack tap goes straight to the store's confirmation.
 *
 * Two kinds of action, deliberately treated differently:
 *
 *   BUYING  the store shows the price and takes the approval, so asking first
 *           would be one decision confirmed twice.
 *   EXCHANGING  one-way, irreversible, and no system dialog stands behind it,
 *           so this one asks — the only place a prompt earns its place here.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { Canvas, Path } from "@shopify/react-native-skia";
import { HomePiece, SquarePiece } from "./HomePiece";
import { FitPiece } from "./PictureTile";
import { Price, inWords } from "./Price";
import { TILE_RAD } from "./ShopTile";
import { Slab } from "./Slab";
import { WorkingSheen } from "./WorkingSheen";
import { gemAdRowView } from "../lib/gemAdRow";
import { gemPriceView } from "../lib/gemPricing";
import { gemWaysView } from "../lib/gemWays";
import { gemPicture, type HomePicture } from "../lib/homeArt";
import { formatCompact } from "../lib/format";
import { useLayout } from "../lib/useLayout";
import { playSound } from "../lib/sound";
import { getGemProducts, isPurchasesConfigured } from "../lib/purchases";
import { watchForReward } from "../lib/ads/rewarded";
import { adRewardQuota, type AdRewardQuota } from "../net/api";
import { useAdsReady } from "../lib/ads/useAdsReady";
import { confirm, notice } from "../store/confirmStore";
import { buyGemsPrompt, exchangeGemsPrompt } from "../lib/gemPrompts";
import { useWallet } from "../store/walletStore";
import { useConfig } from "../store/configStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** What can be exchanged at once, and the pile of coins each is drawn with. */
const EXCHANGES: { gems: number; pile: HomePicture }[] = [
  { gems: 10, pile: "day1" },
  { gems: 50, pile: "day3" },
  { gems: 100, pile: "day5" },
];
const GAP = 10;

export function GemsSection() {
  const t = useT();
  const { scale } = useLayout();
  const have = useWallet((s) => s.gems) ?? 0;
  const buyGems = useWallet((s) => s.buyGems);
  const exchangeGems = useWallet((s) => s.exchangeGems);
  const cfg = useConfig((s) => s.config.gems);
  const rewarded = useConfig((s) => s.config.ads.rewarded);
  const adsAvailable = useAdsReady();

  const [quota, setQuota] = useState<AdRewardQuota | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [pricesLoaded, setPricesLoaded] = useState(false);
  /** The row whose request is in flight; it shows the working sheen. */
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  const [note, setNote] = useState<string | null>(null);

  /** Re-read the allowance rather than decrementing locally: only a settled
   *  SSV callback actually spends a slot, and the client cannot know whether
   *  one landed. */
  const loadQuota = () => void adRewardQuota("gems").then(setQuota, () => {});

  useEffect(() => {
    let live = true;
    void useWallet.getState().refresh();
    void adRewardQuota("gems").then((q) => live && setQuota(q), () => {});
    void getGemProducts(cfg.products.map((p) => p.id))
      .then((products) => {
        if (!live) return;
        const next: Record<string, string> = {};
        for (const [id, product] of Object.entries(products)) next[id] = product.priceString;
        setPrices(next);
      })
      .finally(() => live && setPricesLoaded(true));
    return () => {
      live = false;
    };
  }, [cfg.products]);

  /** Run an op and say what it gained. `none` is the message for a zero
   *  outcome; undefined keeps whatever note the op set for itself. */
  const run = async (key: string, op: () => Promise<number>, gained: (n: number) => string, none?: string) => {
    if (busy) return;
    setDoing(key);
    setNote(null);
    try {
      const got = await op();
      if (got > 0) {
        playSound("ding");
        setNote(gained(got));
      } else if (none !== undefined) {
        setNote(none);
      }
    } finally {
      setDoing(null);
    }
  };

  const ad = gemAdRowView({
    flagOn: rewarded.gemGrant,
    tierOn: cfg.enabled,
    adsAvailable,
    busy,
    cap: quota?.cap ?? cfg.adGrant.dailyCap,
    remaining: quota?.remaining,
    serverEnabled: quota?.enabled,
  });

  const packs = cfg.products.map((p) => ({
    ...p,
    view: gemPriceView({
      purchasesEnabled: cfg.purchasesEnabled,
      storeConfigured: isPurchasesConfigured(),
      storePrice: prices[p.id],
      pricesLoaded,
      dev: typeof __DEV__ !== "undefined" && __DEV__,
    }),
  }));

  const ways = gemWaysView({
    tierOn: cfg.enabled,
    packsBuyable: cfg.purchasesEnabled && (isPurchasesConfigured() || (typeof __DEV__ !== "undefined" && __DEV__)),
    adVisible: ad.visible,
  });

  const adGems = quota?.amount ?? cfg.adGrant.amount;
  const adOff = ad.spent || ad.unavailable;

  const buyPack = async ({ id, gems, view }: (typeof packs)[number]) => {
    // Normally straight to the store's own sheet: it names the price and takes the
    // approval, so asking first would confirm one decision twice. The dev stub has no
    // sheet, and without this a tap would grant a pack with nothing in between, which
    // is exactly what it looked like.
    if (busy) return;
    if (view.confirmFirst && !(await confirm(buyGemsPrompt(gems, prices[id])))) return;
    await run(
      `pack:${id}`,
      async () => {
        const credited = await buyGems(id);
        const status = useWallet.getState().gemPurchaseStatus;
        if (status === "pending") setNote(t("gems.purchasePending"));
        else if (status === "unavailable" || status === "error") setNote(t("gems.purchaseUnavailable"));
        return credited;
      },
      gained,
    );
  };

  const watchAd = () => {
    // Both greyed states still take the tap, because a dead button explains nothing and
    // these are the two a player pokes twice.
    if (ad.unavailable) return void notice({ title: t("coins.adsNotReady"), message: t("coins.adsNotReadyBody") });
    if (ad.spent) return void notice({ title: t("coins.thatsAllToday"), message: t("coins.capReached") });
    void run(
      "ad",
      async () => {
        const res = await watchForReward("gems");
        loadQuota();
        if (res.status === "granted") return res.coins; // the amount, in gems
        if (res.status === "pending") setNote(t("coins.rewardOnWay"));
        if (res.status === "dismissed") setNote(t("coins.watchFullAd"));
        if (res.status === "unavailable") setNote(res.message ?? t("coins.noAdAvailable"));
        return 0;
      },
      gained,
      // No `none`: an empty string here overwrote the note the op had just set, so
      // "reward on its way" and "watch the whole ad" never reached the screen.
    );
  };

  const exchange = async (gems: number) => {
    // The one prompt that earns its place: irreversible, and no system dialog stands
    // behind it to ask on our behalf.
    if (busy) return;
    if (!(await confirm(exchangeGemsPrompt(gems, gems * cfg.exchangeRate)))) return;
    await run(`exchange:${gems}`, () => exchangeGems(gems), (c) => t("gems.gainedCoins", { coins: formatCompact(c) }), t("gems.exchangeFailed"));
  };

  return (
    <View>
      {note ? (
        <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: palette.porcelain, textAlign: "center", marginBottom: 10 }}>
          {note}
        </Text>
      ) : null}

      {ways.showPacks ? (
        <View style={{ flexDirection: "row", gap: GAP, marginBottom: GAP }}>
          {packs.map((pack, i) => (
            <PackTile
              key={pack.id}
              gems={pack.gems}
              price={pack.view.label}
              picture={gemPicture(i, packs.length)}
              scale={scale}
              disabled={!pack.view.buyable || busy}
              working={doing === `pack:${pack.id}`}
              onPress={() => void buyPack(pack)}
            />
          ))}
        </View>
      ) : null}

      {ways.showAd ? (
        <Tile label={`${t("coins.watchAd")}, ${adOff ? "" : `${inWords(adGems, "gems")}, `}${ad.label}`} disabled={busy} faded={adOff || busy} working={doing === "ad"} height={74 * scale} row onPress={watchAd}>
          <HomePiece name="adScreen" width={66 * scale} />
          <View style={{ flex: 1, gap: 2 }}>
            <Line size={16 * scale} family={font.semibold} left>{t("coins.watchAd")}</Line>
            <Line size={12.5 * scale} family={font.medium} color={palette.mutedSteel} left>{ad.label}</Line>
          </View>
          {adOff ? null : (
            <Chip scale={scale} pad={13 * scale}>
              <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: font.display, fontSize: 15 * scale, color: palette.feltCharcoal }}>{`+${adGems}`}</Text>
              <SquarePiece name="gem" size={18 * scale} />
            </Chip>
          )}
        </Tile>
      ) : null}

      <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: "#DCE2EC", marginTop: 15, marginBottom: 8, marginLeft: 4 }}>
        {t("gems.exchangeForCoins")}
      </Text>
      <View style={{ flexDirection: "row", gap: GAP }}>
        {EXCHANGES.map(({ gems, pile }) => {
          const coins = gems * cfg.exchangeRate;
          const cant = have < gems || gems < cfg.exchangeMin;
          return (
            <Tile
              key={gems}
              label={t("gems.exchangeA11y", { gems: inWords(gems, "gems"), coins: inWords(coins) })}
              disabled={busy || cant}
              faded={cant || (busy && doing !== `exchange:${gems}`)}
              working={doing === `exchange:${gems}`}
              height={112 * scale}
              onPress={() => void exchange(gems)}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 * scale, height: 46 * scale, marginTop: 4 * scale }}>
                <SquarePiece name="gem" size={28 * scale} />
                <Arrow size={13 * scale} />
                <FitPiece name={pile} box={{ width: 46 * scale, height: 44 * scale }} />
              </View>
              <Line size={14 * scale} family={font.semibold}>{inWords(gems, "gems")}</Line>
              <Price amount={coins} size={13.5 * scale} />
            </Tile>
          );
        })}
      </View>

      <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel, marginTop: 14, marginHorizontal: 4 }}>
        {t("gems.neverBack")} {t("gems.neverAffectsPlay")}
      </Text>
    </View>
  );
}

const gained = (gems: number) => `+${inWords(gems, "gems")}`;

interface TileProps {
  label: string;
  disabled: boolean;
  faded: boolean;
  /** Its request is on the way. */
  working: boolean;
  /** Under-edge included. */
  height: number;
  /** The whole width, with its parts side by side. */
  row?: boolean;
  onPress: () => void;
  children: ReactNode;
}

const EDGE = 5;

function Tile({ label, disabled, faded, working, height, row = false, onPress, children }: TileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: working }}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: row ? undefined : 1, opacity: faded && !working ? 0.5 : 1 }}
    >
      {({ pressed }) => (
        <Slab
          rad={TILE_RAD}
          edge={EDGE}
          tone="tile"
          pressed={pressed && !disabled}
          faceStyle={{
            height: height - EDGE,
            alignItems: "center",
            overflow: "hidden",
            ...(row ? { flexDirection: "row", gap: 12, paddingLeft: 10, paddingRight: 14 } : { gap: 3, paddingHorizontal: 5 }),
          }}
        >
          {working ? <WorkingSheen color={palette.porcelain} /> : null}
          {children}
        </Slab>
      )}
    </Pressable>
  );
}

interface PackTileProps {
  gems: number;
  price: string;
  picture: "gems1" | "gems2" | "gems3";
  scale: number;
  disabled: boolean;
  working: boolean;
  onPress: () => void;
}

/**
 * One pack, sold by its hoard rather than its number: a few stones, a heap, a chest, so
 * the eye picks a pack before it reads a digit. No badge and no "best value" ribbon.
 */
function PackTile({ gems, price, picture, scale, disabled, working, onPress }: PackTileProps) {
  const t = useT();
  return (
    <Tile label={t("gems.buyA11y", { gems: inWords(gems, "gems"), price })} disabled={disabled} faded={disabled} working={working} height={182 * scale} onPress={onPress}>
      <View style={{ height: 80 * scale, marginTop: 7 * scale, justifyContent: "center" }}>
        <FitPiece name={picture} box={{ width: 100 * scale, height: 80 * scale }} />
      </View>
      <Line size={22 * scale} family={font.display}>{String(gems)}</Line>
      <Line size={12.5 * scale} family={font.medium} color={palette.mutedSteel}>{t("gems.unit")}</Line>
      <Chip scale={scale} style={{ alignSelf: "stretch", marginHorizontal: 3 * scale, marginTop: "auto", marginBottom: 9 * scale }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.15} style={{ flexShrink: 1, fontFamily: font.display, fontSize: 15 * scale, color: palette.feltCharcoal }}>
          {price}
        </Text>
      </Chip>
    </Tile>
  );
}

/** The white piece a price stands on. The tile it is on takes the press. */
function Chip({ scale, pad = 6, style, children }: { scale: number; pad?: number; style?: ViewStyle; children: ReactNode }) {
  return (
    <View style={[{ borderRadius: 12, backgroundColor: "#97A0B0", paddingBottom: 4 }, style]}>
      <View
        style={{
          height: 32 * scale,
          borderRadius: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          paddingHorizontal: pad,
          backgroundImage: "linear-gradient(#FFFFFF, #E9EDF3)",
        }}
      >
        {children}
      </View>
    </View>
  );
}

function Line({ size, family, color = palette.porcelain, left = false, children }: { size: number; family: string; color?: string; left?: boolean; children: string }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: family, fontSize: size, color, textAlign: left ? "left" : "center" }}>
      {children}
    </Text>
  );
}

function Arrow({ size }: { size: number }) {
  return (
    <Canvas style={{ width: size, height: size }}>
      <Path
        path={`M ${size * 0.12} ${size * 0.5} H ${size * 0.86} M ${size * 0.55} ${size * 0.2} L ${size * 0.86} ${size * 0.5} L ${size * 0.55} ${size * 0.8}`}
        color={palette.mutedSteel}
        style="stroke"
        strokeWidth={size * 0.17}
        strokeCap="round"
        strokeJoin="round"
      />
    </Canvas>
  );
}
