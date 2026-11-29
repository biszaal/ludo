/**
 * The daily bonus, promoted from a 7px dot to a real doorway: a compact
 * raised pill with a drawn chest that opens when a claim is waiting. Claiming
 * itself stays in GetCoinsSheet — one claim surface, no duplicated logic.
 */

import { Pressable, Text, View } from "react-native";
import { Surface3D } from "./Surface3D";
import { ChestGlyph } from "./HomeGlyphs";
import { CoinGlyph } from "./CoinsPill";
import { font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

interface DailyChestTileProps {
  onPress: () => void;
  claimable: boolean;
  /** Banked streak days (0 on a fresh streak). */
  streakDay: number;
  /** What the next claim pays — quoted only while claimable. */
  nextBonus: number;
  /** Total height from the hub's budget; natural size when unset. */
  height?: number;
  /** Take an equal share of its row (beside the spin tile) instead of its natural width. */
  fill?: boolean;
  /** The wallet has not been read yet: show a flat bar where the streak line
   *  goes. Without it the tile's defaults (day 0, not claimable) read as
   *  "Back tomorrow" for the first second or two, even on a claimable day. */
  loading?: boolean;
}

export function DailyChestTile({ onPress, claimable, streakDay, nextBonus, height = 48, fill = false, loading = false }: DailyChestTileProps) {
  const t = useT();
  // The chest keeps its share of the pill as the pill resizes; the two text
  // lines are already at their floor, so only the glyph moves.
  const glyph = Math.max(18, Math.min(30, Math.round(24 * (height / 48))));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        loading ? t("home.dailyBonus") : claimable ? `Daily bonus ready, ${nextBonus} coins` : `Daily bonus, day ${streakDay}`
      }
      onPress={onPress}
      style={fill ? { flex: 1, minWidth: 0 } : { alignSelf: "flex-start" }}
    >
      {({ pressed }) => (
        <Surface3D
          rad={radius.md}
          pressed={pressed}
          faceStyle={{
            height: height - 3,
            flexDirection: "row",
            alignItems: "center",
            gap: space.sm,
            paddingHorizontal: space.md,
          }}
        >
          <ChestGlyph size={glyph} open={claimable} color={claimable ? "#C8951B" : palette.mutedSteel} />
          <View style={{ gap: 1 }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 12, color: palette.porcelain }}>{t("home.dailyBonus")}</Text>
            {loading ? (
              <View style={{ width: 52, height: 8, marginVertical: 3, borderRadius: 4, backgroundColor: palette.liftedSlate, opacity: 0.6 }} />
            ) : claimable ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <CoinGlyph size={10} />
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: "#F5C542" }}>+{nextBonus}</Text>
              </View>
            ) : (
              <Text style={{ fontFamily: font.mono, fontSize: 11, color: palette.mutedSteel }}>
                {streakDay > 0 ? t("home.dayN", { day: streakDay }) : t("home.backTomorrow")}
              </Text>
            )}
          </View>
        </Surface3D>
      )}
    </Pressable>
  );
}
