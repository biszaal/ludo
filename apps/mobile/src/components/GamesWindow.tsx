/** The player's games on this phone: how many, how many won, and the last of them. */

import { useState } from "react";
import { Text, View } from "react-native";
import { GameList, MODES } from "./GameRow";
import { PictureWindow, WHITE_KEY, WindowWords } from "./PictureWindow";
import { Stat } from "./Stat";
import { goToTab } from "./TabDock";
import { TextKey } from "./TextKey";
import { WhiteKey } from "./WhiteKey";
import { gameTotals } from "../lib/accountCard";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { useStats, type MatchMode } from "../store/statsStore";
import { font } from "../theme";
import { plural, useT } from "../i18n";

/** The list grows by this many. Thirty are kept, and nobody has asked for all of them yet. */
const PAGE = 6;
const ORDER: MatchMode[] = ["online", "ai", "pass"];

export function GamesWindow({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { height, scale } = useLayout();
  const { slim, gap } = windowArt({ height, scale });
  const totals = useStats((s) => s.totals);
  const recent = useStats((s) => s.recent);
  const [shown, setShown] = useState(PAGE);
  const { games, wins, rate } = gameTotals(totals);

  if (games === 0) {
    const play = () => {
      onClose();
      goToTab("home");
    };
    return (
      <PictureWindow
        picture="cup"
        title={t("stats.yourGames")}
        onClose={onClose}
        footer={<WhiteKey height={WHITE_KEY * scale} textSize={18 * scale} label={t("stats.playGame")} onPress={play} />}
      >
        <WindowWords scale={scale}>{t("stats.firstHere")}</WindowWords>
      </PictureWindow>
    );
  }

  const size = { scale, slim };
  const ofMode = (mode: MatchMode) => {
    const { played, won } = totals[mode];
    if (played === 0) return t("stats.noneYet");
    return mode === "pass" ? plural("stats.games_one", "stats.games_other", played) : t("stats.wonOf", { won, count: played });
  };
  return (
    <PictureWindow picture="cup" title={t("stats.yourGames")} onClose={onClose}>
      {/* A short phone keeps the numbers of each mode and the games themselves in sight. */}
      {slim ? null : (
        <View style={{ flexDirection: "row", gap }}>
          <Stat {...size} picture="clock" value={`${games}`} label={t("stats.played")} large />
          <Stat {...size} picture="cup" value={`${wins}`} label={t("stats.won")} large />
          {rate === null ? null : <Stat {...size} picture="bars" value={`${rate}%`} label={t("stats.winRate")} large />}
        </View>
      )}
      <View style={{ flexDirection: "row", gap }}>
        {ORDER.map((mode) => (
          <Stat key={mode} {...size} picture={MODES[mode].picture} value={t(MODES[mode].label)} label={ofMode(mode)} />
        ))}
      </View>
      {recent.length > 0 ? (
        <>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14 * scale, color: "#C3CBD8", paddingLeft: 4, marginTop: 4 }}>
            {t("stats.lastPlayed")}
          </Text>
          <GameList games={recent.slice(0, shown)} scale={scale} />
          {recent.length > shown ? <TextKey label={t("common.showMore")} scale={scale} onPress={() => setShown(shown + PAGE)} /> : null}
        </>
      ) : null}
    </PictureWindow>
  );
}
