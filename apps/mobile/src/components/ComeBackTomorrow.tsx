/**
 * The results screen's reason to open the app tomorrow (growth plan a2).
 *
 * With today's bonus claimed, it shows exactly what tomorrow's claim pays (the
 * next rung of the ladder, plus the finale's gems when tomorrow arrives at
 * them) and the free spin when spin is on, over a 7-dot streak with tomorrow's
 * dot marked. With today's still unclaimed it only points at it: the app can't
 * tell whether the streak survived, so it promises no amount (lib/economy
 * tomorrowsBonus). Nothing at all until the wallet has been read.
 */

import { Text, View } from "react-native";
import { CoinGlyph } from "./CoinsPill";
import { GemGlyph } from "./GemGlyph";
import { MiniWheel } from "./SpinWheel";
import { tomorrowsBonus } from "../lib/economy";
import { useConfig } from "../store/configStore";
import { useSpin } from "../store/spinStore";
import { useWallet } from "../store/walletStore";
import { font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

const GOLD = "#F5C542";

export function ComeBackTomorrow() {
  const t = useT();
  const loaded = useWallet((s) => s.balance !== null);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const economy = useConfig((s) => s.config.economy);
  const gemsOn = useConfig((s) => s.config.gems.enabled);
  const spinOn = useSpin((s) => !!s.state?.enabled);
  if (!loaded) return null;

  const bonus = tomorrowsBonus({ streakDay, bonusClaimable }, economy, gemsOn);
  if (bonus.kind === "waiting") {
    return (
      <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
        {t("results.bonusWaiting")}
      </Text>
    );
  }

  return (
    <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.xs }}>
      <Text style={{ fontFamily: font.semibold, fontSize: 14, color: palette.porcelain, textAlign: "center" }}>
        {t("home.keepStreak")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.sm }}>
        <Chip>
          <CoinGlyph size={14} />
          <Text style={{ fontFamily: font.mono, fontSize: 13, color: GOLD }}>+{bonus.coins}</Text>
        </Chip>
        {bonus.gems > 0 ? (
          <Chip>
            <GemGlyph size={14} />
            <Text style={{ fontFamily: font.mono, fontSize: 13, color: palette.porcelain }}>+{bonus.gems}</Text>
          </Chip>
        ) : null}
        {spinOn ? (
          <Chip>
            <MiniWheel size={16} wheel="bronze" />
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.porcelain }}>{t("spin.tileReadyTitle")}</Text>
          </Chip>
        ) : null}
      </View>
      <StreakDots streak={bonus.streak} max={bonus.maxDay} label={`${t("home.dayN", { day: bonus.streak })} / ${bonus.maxDay}`} />
    </View>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: space.sm + 2,
        paddingVertical: 5,
        borderRadius: radius.pill,
        backgroundColor: palette.liftedSlate,
        borderTopWidth: 1,
        borderTopColor: "rgba(255,255,255,0.10)",
      }}
    >
      {children}
    </View>
  );
}

/** Banked days filled gold; tomorrow's ringed; the rest empty. At the top of the
 *  ladder every dot is filled and none is ringed (tomorrow repeats the top). */
function StreakDots({ streak, max, label }: { streak: number; max: number; label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: "row", gap: 6 }}>
      {Array.from({ length: max }, (_, i) => {
        const banked = i < streak;
        const next = i === streak && streak < max;
        return (
          <View
            key={i}
            style={{
              width: 9,
              height: 9,
              borderRadius: 4.5,
              backgroundColor: banked ? GOLD : "transparent",
              borderWidth: banked ? 0 : 1.5,
              borderColor: next ? GOLD : palette.hairline,
            }}
          />
        );
      })}
    </View>
  );
}
