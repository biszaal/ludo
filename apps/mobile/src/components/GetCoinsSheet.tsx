/**
 * Where coins come from. Replaces 0010's invisible auto-refill with something
 * the player actually does: claim the daily bonus, or — only when truly at
 * zero — take the once-a-day rescue grant.
 *
 * Everything offered here buys ACCESS (match entry) or APPEARANCE. Nothing on
 * this sheet, now or later, may improve anyone's chance of winning a match.
 *
 * The daily bonus is NOT claimed here. It has its own calendar (DailyBonusSheet)
 * where the streak is legible, and one claim surface means one set of edge
 * cases — this row is a doorway to it.
 */

import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CoinGlyph } from "./CoinsPill";
import { Sheet } from "./Sheet";
import { WorkingSheen } from "./WorkingSheen";
import { Surface3D } from "./Surface3D";
import { useWallet } from "../store/walletStore";
import { useConfig } from "../store/configStore";
import { watchForReward } from "../lib/ads/rewarded";
import { useAdsReady } from "../lib/ads/useAdsReady";
import { nextDailyBonus } from "../lib/economy";
import { formatExact } from "../lib/format";
import { playSound } from "../lib/sound";
import { depth, font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

interface GetCoinsSheetProps {
  onClose: () => void;
  /** Opens the streak calendar, which owns the claim. */
  onDailyBonus?: () => void;
}

export function GetCoinsSheet({ onClose, onDailyBonus }: GetCoinsSheetProps) {
  const t = useT();
  const balance = useWallet((s) => s.balance);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const pityAvailable = useWallet((s) => s.pityAvailable);
  const claimPity = useWallet((s) => s.claimPity);
  const economy = useConfig((s) => s.config.economy);
  const rewarded = useConfig((s) => s.config.ads.rewarded);
  const adsAvailable = useAdsReady();

  /** The row whose request is in flight; it shows the working sheen. */
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  const [note, setNote] = useState<string | null>(null);

  // Shown so the streak reads as worth keeping rather than as a mystery number.
  const nextBonus = nextDailyBonus(streakDay, economy);

  /** `none` is the message for a zero-coin outcome; pass undefined to keep
   *  whatever note the claim already set for itself. */
  const run = async (key: string, claim: () => Promise<number>, none?: string) => {
    if (busy) return;
    setDoing(key);
    setNote(null);
    try {
      const got = await claim();
      if (got > 0) {
        playSound("ding");
        setNote(t("gems.gainedCoins", { coins: got }));
      } else if (none !== undefined) {
        setNote(none);
      }
    } finally {
      setDoing(null);
    }
  };

  return (
    <Sheet onClose={onClose} title={t("coins.getCoins")}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <CoinGlyph size={16} />
        {/* Exact here — this is where the compact pill's tap-to-reveal lands. */}
        <Text style={{ fontFamily: font.mono, fontSize: 15, color: palette.porcelain }}>{formatExact(balance ?? 0)}</Text>
        {note ? (
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel, marginLeft: space.sm }}>
            {note}
          </Text>
        ) : null}
      </View>

      <CoinRow
        title={t("home.dailyBonus")}
        subtitle={
          bonusClaimable
            ? streakDay > 0
              ? t("coins.streakOpen", { day: Math.min(streakDay + 1, economy.streakMaxDay) })
              : t("home.openToClaim")
            : t("home.keepStreak")
        }
        amount={bonusClaimable ? nextBonus : null}
        disabled={!onDailyBonus}
        onPress={() => onDailyBonus?.()}
      />

      {/* Rewarded video. Buys coins for match entry and cosmetics only —
          never an in-game advantage. */}
      {rewarded.coinGrant && adsAvailable ? (
        <CoinRow
          title={t("coins.watchAd")}
          subtitle={busy ? t("common.loading") : t("coins.adSubtitle")}
          amount={null}
          disabled={busy}
          onPress={() =>
            void run("ad", async () => {
              const res = await watchForReward("coins");
              if (res.status === "granted") return res.coins;
              if (res.status === "pending") {
                setNote(t("coins.rewardOnWay"));
                return 0;
              }
              // Closed before the reward point: nothing was earned, and saying
              // nothing left people thinking the reward had been lost.
              if (res.status === "dismissed") setNote(t("coins.watchFullAd"));
              if (res.status === "unavailable") setNote(res.message ?? t("coins.noAdAvailable"));
              return 0;
            })
          }
        />
      ) : null}

      {/* Only surfaces at zero — a safety net, not an income stream. */}
      {pityAvailable ? (
        <CoinRow
          title={t("coins.outOfCoins")}
          subtitle={t("coins.enoughForOneGame")}
          amount={economy.quickStake}
          disabled={busy}
          working={doing === "pity"}
          onPress={() => void run("pity", claimPity, t("coins.notAvailable"))}
        />
      ) : null}

      <Text style={{ fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel }}>
        {t("coins.neverAffectsPlay")}
      </Text>
    </Sheet>
  );
}

function CoinRow({
  title,
  subtitle,
  amount,
  disabled,
  working = false,
  onPress,
}: {
  title: string;
  subtitle: string;
  amount: number | null;
  disabled: boolean;
  /** This row's request is in flight: full colour plus the sheen, not greyed. */
  working?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled, busy: working }}
      disabled={disabled}
      onPress={onPress}
    >
      {({ pressed }) => (
        <Surface3D
          pressed={pressed && !disabled}
          style={{ opacity: disabled && !working ? 0.45 : 1 }}
          faceStyle={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
          }}
        >
          {working ? <WorkingSheen color={palette.porcelain} /> : null}
          <View style={{ gap: 2, flexShrink: 1, paddingRight: space.md }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 15, color: palette.porcelain }}>{title}</Text>
            <Text style={{ fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel }}>{subtitle}</Text>
          </View>
          {amount !== null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <CoinGlyph size={14} />
              <Text style={{ fontFamily: font.mono, fontSize: 14, color: palette.porcelain }}>+{amount}</Text>
            </View>
          ) : null}
        </Surface3D>
      )}
    </Pressable>
  );
}
