/**
 * One day on the daily road. Claimed is red with a tick, today is gold, later is white
 * with the coins it will pay. The last one is as wide as the road and holds the chest.
 */

import { memo } from "react";
import { Text, View } from "react-native";
import { HomePiece } from "./HomePiece";
import { Price } from "./Price";
import { Tick } from "./Tick";
import { PICTURE_SIZE, dayPicture } from "../lib/homeArt";
import type { Prize, RoadDay } from "../lib/dailyRoad";
import { font } from "../theme";
import { plural, t as say, useT } from "../i18n";

export const SQUARE_EDGE = 5;
/** The road's own red, not the board's: the marks on it can always be read. */
export const ROAD_RED = "#DE4A63";

/** Face, its light top, the edge under it, and the day and the amount on it. */
const LOOK = {
  done: { face: `linear-gradient(#FF8FA0, ${ROAD_RED})`, lit: "rgba(255,255,255,0.6)", under: "#8E2439", day: "#4A0A1A", amount: "#330510" },
  today: { face: "linear-gradient(#FFD868, #F0A81E)", lit: "rgba(255,255,255,0.7)", under: "#9A6206", day: "#5C3A00", amount: "#3A2300" },
  later: { face: "linear-gradient(#FDFEFF, #DDE3EE)", lit: "#FFFFFF", under: "#8A94A6", day: "#566073", amount: "#3F4757" },
} as const;

/** What a screen reader says for it. */
export function spokenPrize({ coins, gems }: Prize): string {
  return [say("coins.count", { count: coins }), ...(gems > 0 ? [plural("gems.count_one", "gems.count_other", gems)] : [])].join(", ");
}

interface RoadSquareProps {
  day: RoadDay;
  /** The last square, and whether the pawn has reached it. */
  last: boolean;
  home: boolean;
  /** The pawn stands here, so there is no room for a tick. */
  taken: boolean;
  width: number;
  height: number;
  scale: number;
  slim: boolean;
}

export const RoadSquare = memo(function RoadSquare({ day, last, home, taken, width, height, scale, slim }: RoadSquareProps) {
  const t = useT();
  const look = LOOK[day.state];
  const prize = spokenPrize(day);
  const label =
    day.state === "done" ? t("bonus.dayDone", { day: day.day })
    : day.state === "today" ? t("bonus.dayToday", { day: day.day, prize })
    : t("bonus.dayLater", { day: day.day, prize });
  const face = { day, look, scale, slim };
  return (
    <View accessible accessibilityLabel={label} style={{ width, borderRadius: 16, backgroundColor: look.under, paddingBottom: SQUARE_EDGE }}>
      <View style={{ height, borderRadius: 16, backgroundImage: look.face, borderTopWidth: 1.5, borderTopColor: look.lit }}>
        {last ? <HomeFace {...face} home={home} /> : <DayFace {...face} taken={taken} />}
      </View>
    </View>
  );
});

interface FaceProps {
  day: RoadDay;
  look: (typeof LOOK)[RoadDay["state"]];
  scale: number;
  slim: boolean;
}
/** The amount, in points before the tablet scale. */
const AMOUNT = 13.5;

function DayFace({ day, look, scale, slim, taken }: FaceProps & { taken: boolean }) {
  const pile = dayPicture(day.day);
  // Day 6's piles stand 55 points tall, and every coin is the size it is there.
  const k = ((slim ? 43 : 55) * scale) / PICTURE_SIZE.day6[1];
  return (
    <>
      <Text maxFontSizeMultiplier={1.15} style={{ position: "absolute", left: 7, top: 4, fontFamily: font.display, fontSize: 13 * scale, color: look.day }}>
        {day.day}
      </Text>
      {day.state === "done" ? (
        taken ? null : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Tick size={26 * scale} color="#FFFFFF" />
          </View>
        )
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", paddingBottom: (slim ? 2 : 4) * scale, gap: slim ? 0 : 1 }}>
          <HomePiece name={pile} width={PICTURE_SIZE[pile][0] * k} style={{ marginLeft: 6 * scale, marginBottom: -3 * scale }} />
          <Price amount={day.coins} size={AMOUNT * scale} color={look.amount} />
        </View>
      )}
    </>
  );
}

function HomeFace({ day, look, scale, slim, home }: FaceProps & { home: boolean }) {
  const t = useT();
  const chest = day.state === "later" ? "chestShut" : "chestOpen";
  const [w, h] = PICTURE_SIZE[chest];
  const tall = (slim ? 70 : 88) * scale;
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 * scale, paddingLeft: 8 * scale, paddingRight: 14 * scale }}>
      <HomePiece name={chest} width={(tall * w) / h} style={{ marginTop: -(slim ? 14 : 20) * scale }} />
      <View style={{ flex: 1, gap: 4 * scale }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.display, fontSize: 16 * scale, color: look.amount }}>
          {home ? t("bonus.home") : t("bonus.dayHome", { day: day.day })}
        </Text>
        <View style={{ flexDirection: "row", gap: 9 * scale }}>
          <Price amount={day.coins} size={AMOUNT * scale} color={look.amount} />
          {day.gems > 0 ? <Price amount={day.gems} currency="gems" size={AMOUNT * scale} color={look.amount} /> : null}
        </View>
      </View>
    </View>
  );
}
