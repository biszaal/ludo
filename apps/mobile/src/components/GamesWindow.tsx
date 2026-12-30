/** The player's games on this phone: how many, how many won, and the last of them. */

import { useState } from "react";
import { Text, View } from "react-native";
import { GameList, MODES } from "./GameRow";
import { FitPiece } from "./PictureTile";
import { PictureWindow, WHITE_KEY, WindowWords } from "./PictureWindow";
import { Slab } from "./Slab";
import { goToTab } from "./TabDock";
import { TextKey } from "./TextKey";
import { WhiteKey } from "./WhiteKey";
import { gameTotals } from "../lib/accountCard";
import type { HomePicture } from "../lib/homeArt";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { useStats, type MatchMode } from "../store/statsStore";
import { font, palette } from "../theme";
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

interface StatProps {
  picture: HomePicture;
  value: string;
  label: string;
  /** The value is a number, and what the piece is about. */
  large?: boolean;
  scale: number;
  slim: boolean;
}

/** One number on a raised piece. It takes no press. */
function Stat({ picture, value, label, large = false, scale, slim }: StatProps) {
  const art = (slim ? 46 : 56) * scale;
  return (
    <View accessible accessibilityLabel={`${value}, ${label}`} style={{ flex: 1 }}>
      <Slab rad={18} edge={5} tone="tile" style={{ flex: 1 }} faceStyle={{ flex: 1, minHeight: (slim ? 107 : 121) * scale, alignItems: "center", paddingTop: 8 * scale, paddingBottom: 6, paddingHorizontal: 4, gap: 2 }}>
        <View style={{ height: art, alignItems: "center", justifyContent: "center", marginBottom: 2 }}>
          <FitPiece name={picture} box={{ width: art * 1.3, height: art }} />
        </View>
        <Text
          numberOfLines={large || !value.includes(" ") ? 1 : 2}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.3}
          style={{ fontFamily: large ? font.display : font.semibold, fontSize: (large ? 22 : 14.5) * scale, color: palette.porcelain, textAlign: "center" }}
        >
          {value}
        </Text>
        <Text numberOfLines={label.includes(" ") ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel, textAlign: "center" }}>
          {label}
        </Text>
      </Slab>
    </View>
  );
}
