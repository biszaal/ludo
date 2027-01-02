/**
 * "You're home — stay or go?" — shown to a player the moment they bring their
 * last token in, while the rest of the table is still racing for the minor
 * places.
 *
 * The winner already gets WinnerCelebration. Everyone else used to get nothing:
 * a player who finished 2nd in a four-way game was simply left watching a match
 * they had no stake in, with no offer to leave and no idea whether leaving
 * would cost them the placement they had just earned. It does not — the engine
 * keeps a finished player in `finishedOrder` whether they stay or go, and the
 * server settles the pot when the match ends — so the copy says so plainly.
 *
 * Nor does a finished player have to wait the match out to see where everyone
 * stands: "See standings" opens the results now, with the places that are
 * banked ranked and the seats still racing shown as such.
 *
 * Purely presentational; GameView decides when to mount it.
 */

import { Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import type { Color } from "@ludo/engine";
import { Button } from "./Button";
import { AvatarGlyph } from "./Avatar";
import { CoinGlyph } from "./CoinsPill";
import { arrive } from "../lib/arrive";
import { useLayout } from "../lib/useLayout";
import { font, palette, radius, space, teamColor } from "../theme";
import { placeWord, useT } from "../i18n";

interface FinishedPromptProps {
  /** 1-based finishing place the local seat just took. */
  place: number;
  color: Color;
  avatarId: string | null;
  /** Coins this place pays, 0 for a friendly game. */
  reward: number;
  /** Open the standings now, without waiting for the match to end. */
  onSeeResults: () => void;
  onWatch: () => void;
  onLeave: () => void;
}

export function FinishedPrompt({ place, color, avatarId, reward, onSeeResults, onWatch, onLeave }: FinishedPromptProps) {
  const t = useT();
  const { maxWidth } = useLayout();

  return (
    <Animated.View
      entering={arrive(FadeIn.delay(500).duration(320))}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        // Above the game HUD, below WinnerCelebration (zIndex 50) — if the local
        // player IS the champion, that one speaks for the moment instead.
        zIndex: 45,
        backgroundColor: "rgba(20,23,28,0.93)",
        paddingHorizontal: space.xl,
        justifyContent: "center",
        alignItems: "center",
        gap: space.lg,
      }}
    >
      <Animated.View
        entering={arrive(FadeInDown.delay(620).duration(300).easing(Easing.out(Easing.cubic)))}
        style={{ alignItems: "center", gap: space.md }}
      >
        {avatarId ? (
          <AvatarGlyph id={avatarId} size={72} />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: radius.pill,
              backgroundColor: teamColor[color],
              borderWidth: 3,
              borderColor: palette.porcelain,
            }}
          />
        )}
        <Text style={{ fontFamily: font.display, fontSize: 28, color: palette.porcelain, textAlign: "center" }}>
          {t("game.youFinishedPlace", { place: placeWord(place) })}
        </Text>

        {reward > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <CoinGlyph size={16} />
            <Text style={{ fontFamily: font.mono, fontSize: 16, color: palette.porcelain }}>+{reward}</Text>
          </View>
        ) : null}

        <Text
          style={{
            fontFamily: font.medium,
            fontSize: 14,
            color: palette.mutedSteel,
            textAlign: "center",
            maxWidth: 300,
          }}
        >
          {reward > 0
            ? t("game.placeLockedCoins")
            : t("game.placeLocked")}
        </Text>
      </Animated.View>

      <Animated.View
        entering={arrive(FadeIn.delay(900).duration(280))}
        style={{ gap: space.sm, width: "100%", maxWidth, alignSelf: "center" }}
      >
        <Button label={t("game.seeStandings")} onPress={onSeeResults} />
        <Button label={t("game.watchTheRest")} onPress={onWatch} variant="ghost" />
        <Button label={t("lobby.leave")} onPress={onLeave} variant="ghost" />
      </Animated.View>
    </Animated.View>
  );
}
