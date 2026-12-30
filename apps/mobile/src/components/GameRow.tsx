/** Games that were played, newest first, in a hollow of the page or the window. */

import { Text, View } from "react-native";
import { FitPiece } from "./PictureTile";
import { WELL } from "./Slab";
import { howLongAgo } from "../lib/accountCard";
import type { HomePicture } from "../lib/homeArt";
import type { MatchMode, MatchRecord } from "../store/statsStore";
import { font, palette } from "../theme";
import { colorLabel, plural, t as say, useLocale, useT, type StringKey } from "../i18n";

export const MODES: Record<MatchMode, { picture: HomePicture; label: StringKey }> = {
  online: { picture: "room", label: "stats.modeOnline" },
  ai: { picture: "vs", label: "stats.modeAi" },
  pass: { picture: "pass", label: "stats.modePass" },
};

export function GameList({ games, scale }: { games: MatchRecord[]; scale: number }) {
  return (
    <View style={{ ...WELL, borderRadius: 18, paddingVertical: 4, paddingHorizontal: 12 }}>
      {games.map((g, i) => (
        <GameRow key={g.id} record={g} first={i === 0} scale={scale} />
      ))}
    </View>
  );
}

function GameRow({ record: r, first, scale }: { record: MatchRecord; first: boolean; scale: number }) {
  const t = useT();
  const won = r.didWin === true;
  const { picture, label } = MODES[r.mode];
  // A record keeps the winner's color as it was called in the language of that day.
  const winner = won ? t("stats.youWon") : t("stats.nameWon", { name: colorLabel(r.winnerColor) });
  const line = t("stats.gameLine", { mode: t(label), count: r.players, when: when(r.finishedAt) });
  return (
    <View
      accessible
      accessibilityLabel={`${winner}, ${line}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 8, paddingHorizontal: 4, borderTopWidth: first ? 0 : 1, borderTopColor: "rgba(255,255,255,0.08)" }}
    >
      <View style={{ width: 38 * scale, height: 34 * scale, alignItems: "center", justifyContent: "center" }}>
        <FitPiece name={picture} box={{ width: 38 * scale, height: 34 * scale }} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: palette.porcelain }}>
          {winner}
        </Text>
        <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel }}>
          {line}
        </Text>
      </View>
      {won ? (
        <View style={{ borderRadius: 8, backgroundColor: "#0D4527", paddingBottom: 2 }}>
          <View style={{ borderRadius: 8, backgroundImage: "linear-gradient(#1F7A48, #166239)", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.4)", paddingVertical: 4, paddingHorizontal: 9 }}>
            <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 13 * scale, color: palette.porcelain }}>
              {t("stats.win")}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function when(at: number): string {
  const { unit, n } = howLongAgo(at, Date.now());
  if (unit === "now") return say("stats.justNow");
  if (unit === "min") return say("stats.minAgo", { n });
  if (unit === "hour") return plural("stats.hourAgo_one", "stats.hourAgo_other", n);
  if (unit === "day") return plural("stats.dayAgo_one", "stats.dayAgo_other", n);
  return new Date(at).toLocaleDateString(useLocale.getState().locale, { day: "numeric", month: "short" });
}
