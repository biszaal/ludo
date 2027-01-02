/**
 * The reason to open the app tomorrow, as one strip of the results (growth plan a2).
 *
 * When something can be collected right now, the strip is a gold key that opens it. Otherwise
 * it says exactly what tomorrow's claim pays, and the free spin when spin is on, with the
 * days of the streak beside it: those banked filled, tomorrow's ringed.
 *
 * Nothing until the wallet has been read.
 */

import { Pressable, Text, View } from "react-native";
import { TallPiece } from "./HomePiece";
import { Slab } from "./Slab";
import { MiniWheel } from "./SpinWheel";
import { tomorrowsBonus } from "../lib/economy";
import { endSizes } from "../lib/endSizes";
import { formatExact } from "../lib/format";
import { tapLight } from "../lib/haptics";
import { collectNow } from "../lib/results";
import { playSound } from "../lib/sound";
import { tileView } from "../lib/spin";
import { useLayout } from "../lib/useLayout";
import type { HomeSheet } from "../store/homeSheetStore";
import { useConfig } from "../store/configStore";
import { useSpin } from "../store/spinStore";
import { useWallet } from "../store/walletStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const GOLD = "#FFC83A";
const EDGE = 5;

/** `onCollect`: leave for Home and open that window there. */
export function ComeBackTomorrow({ onCollect }: { onCollect: (sheet: HomeSheet) => void }) {
  const t = useT();
  const { slim, scale } = endSizes(useLayout());
  const loaded = useWallet((s) => s.balance !== null);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const economy = useConfig((s) => s.config.economy);
  const gemsOn = useConfig((s) => s.config.gems.enabled);
  const spinOn = useSpin((s) => !!s.state?.enabled);
  const firstSpinOwed = useSpin((s) => !!s.state?.enabled && s.state.owed?.first === "owed");
  const spinReady = useSpin((s) => tileView(s.state, Date.now()).kind === "ready");
  if (!loaded) return null;

  const art = (slim ? 36 : 44) * scale;
  const face = { minHeight: ((slim ? 45 : 57) - EDGE) * scale, flexDirection: "row", alignItems: "center", gap: 11 * scale, paddingLeft: 8 * scale, paddingRight: 12 * scale } as const;

  const now = collectNow({ firstSpinOwed, bonusClaimable, spinReady });
  if (now) {
    const label = t(now === "spin" ? "results.takeSpin" : "results.collectChest");
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => onCollect(now)}
        onPressIn={() => {
          playSound("tap");
          tapLight();
        }}
      >
        {({ pressed }) => (
          <Slab rad={18} edge={EDGE} tone="gold" pressed={pressed} faceStyle={face}>
            {now === "spin" ? <MiniWheel size={art} wheel="bronze" /> : <TallPiece name="chestOpen" height={art} />}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ flex: 1, fontFamily: font.display, fontSize: 17 * scale, color: "#3A2300" }}>
              {label}
            </Text>
          </Slab>
        )}
      </Pressable>
    );
  }

  const bonus = tomorrowsBonus({ streakDay, bonusClaimable }, economy, gemsOn);
  if (bonus.kind === "waiting") return null;
  const pays = { coins: formatExact(bonus.coins), gems: bonus.gems };
  const line =
    bonus.gems > 0
      ? t(spinOn ? "results.coinsGemsSpin" : "results.coinsGems", pays)
      : t(spinOn ? "results.coinsSpin" : "gems.gainedCoins", pays);
  return (
    <View accessible accessibilityLabel={`${t("results.tomorrow")}, ${line}. ${t("home.dayN", { day: bonus.streak })} / ${bonus.maxDay}`}>
      <Slab rad={18} edge={EDGE} tone="tile" faceStyle={face}>
        <TallPiece name="chestShut" height={art * 0.88} />
        <View style={{ flex: 1, paddingVertical: 3, gap: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: palette.porcelain }}>
            {t("results.tomorrow")}
          </Text>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: palette.mutedSteel }}>
            {line}
          </Text>
        </View>
        <Days banked={bonus.streak} of={bonus.maxDay} scale={scale} />
      </Slab>
    </View>
  );
}

/** At the top of the ladder every day is filled and none is ringed (tomorrow repeats the top). */
function Days({ banked, of, scale }: { banked: number; of: number; scale: number }) {
  const size = 9 * scale;
  return (
    <View style={{ flexDirection: "row", gap: 4 * scale }}>
      {Array.from({ length: of }, (_, day) => (
        <View
          key={day}
          style={{ width: size, height: size, borderRadius: size, backgroundColor: day < banked ? GOLD : "transparent", borderWidth: day < banked ? 0 : day === banked ? 2 : 1.6, borderColor: day === banked ? GOLD : "#5B677D" }}
        />
      ))}
    </View>
  );
}
