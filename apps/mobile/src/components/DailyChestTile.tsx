/**
 * The daily bonus, promoted from a 7px dot to a real doorway: a wooden chest on a
 * raised tile, that stands open and stirs now and then while a claim is waiting.
 * Claiming itself stays in GetCoinsSheet — one claim surface, no duplicated logic.
 */

import { useEffect, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { HomePiece } from "./HomePiece";
import { LOADING_BAR, rewardTile, Slab } from "./Slab";
import { CoinGlyph } from "./CoinsPill";
import { chestPicture } from "../lib/homeArt";
import { useFullMotion } from "../lib/useMotion";
import { font } from "../theme";
import { useT } from "../i18n";

interface DailyChestTileProps {
  onPress: () => void;
  claimable: boolean;
  /** Banked streak days (0 on a fresh streak). */
  streakDay: number;
  /** What the next claim pays — quoted only while claimable. */
  nextBonus: number;
  /** Total height from the hub's budget. */
  height: number;
  /** Take an equal share of its row (beside the spin tile) instead of its natural width. */
  fill?: boolean;
  /** The wallet has not been read yet: show a flat bar where the streak line
   *  goes. Without it the tile's defaults (day 0, not claimable) read as
   *  "Back tomorrow" for the first second or two, even on a claimable day. */
  loading?: boolean;
}

export function DailyChestTile({ onPress, claimable, streakDay, nextBonus, height, fill = false, loading = false }: DailyChestTileProps) {
  const t = useT();
  const { k, edge, rad, face, title, detail } = rewardTile(height);
  const picture = chestPicture(claimable, loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        loading
          ? t("home.dailyBonus")
          : claimable
            ? `${t("home.dailyBonusReady")}, ${t("coins.count", { count: nextBonus })}`
            : `${t("home.dailyBonus")}, ${t("home.dayN", { day: streakDay })}`
      }
      onPress={onPress}
      style={fill ? { flex: 1, minWidth: 0 } : { alignSelf: "flex-start" }}
    >
      {({ pressed }) => (
        <>
          <Slab rad={rad} edge={edge} pressed={pressed} faceStyle={face}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={title}>
              {t("home.dailyBonus")}
            </Text>
            {loading ? (
              <View style={{ width: 52, height: 8, marginVertical: 3, borderRadius: 4, backgroundColor: LOADING_BAR }} />
            ) : claimable ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <CoinGlyph size={Math.round(12 * k)} />
                <Text style={[detail, { fontFamily: font.mono, color: "#FFD45C" }]}>+{nextBonus}</Text>
              </View>
            ) : (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[detail, { fontFamily: font.mono }]}>
                {streakDay > 0 ? t("home.dayN", { day: streakDay }) : t("home.backTomorrow")}
              </Text>
            )}
          </Slab>
          <Stir on={picture === "chestOpen"} style={{ left: 5 * k, bottom: (pressed ? 1 : edge) + 4 * k }}>
            <HomePiece name={picture} width={64 * k} />
          </Stir>
        </>
      )}
    </Pressable>
  );
}

const quick = (to: number) => withTiming(to, { duration: 145, easing: Easing.inOut(Easing.quad) });

/** Rocks what it holds for a moment every few seconds, and not at all where motion
 *  is reduced. Drawn after the tile, so it may stand taller than it. */
function Stir({ on, style, children }: { on: boolean; style: { left: number; bottom: number }; children: ReactNode }) {
  const moving = useFullMotion() && on;
  const lean = useSharedValue(0);
  useEffect(() => {
    lean.value = moving
      ? withRepeat(withSequence(withDelay(2600, quick(-5)), quick(4), quick(-3), quick(2), quick(0)), -1)
      : 0;
    return () => cancelAnimation(lean);
  }, [lean, moving]);
  const rock = useAnimatedStyle(() => ({
    transform: [{ rotate: `${lean.value}deg` }, { scale: 1 + Math.abs(lean.value) * 0.01 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", transformOrigin: "50% 90%" }, style, rock]}>
      {children}
    </Animated.View>
  );
}
