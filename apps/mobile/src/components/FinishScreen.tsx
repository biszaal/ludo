/**
 * A player's race is over: a large card with their face, what the place pays, and what they
 * can do now. Gold with a crown for first place, silver and bronze below it.
 *
 * The winner's comes with fireworks and confetti. With two players the winning move ends the
 * game, so the other player sees the same card with the winner on it, and the only way on is
 * to the results. GameView keeps it away from anybody who is still racing: a player must not
 * be stopped in the middle of a turn because somebody else won.
 *
 * Whoever comes home after the winner used to be left watching a game they were done with,
 * not knowing that leaving costs them nothing. The engine keeps them in `finishedOrder` and
 * the server pays the place when the game ends, so the card says so, and watching, the
 * standings so far and leaving are all one press away.
 *
 * GameView decides when it shows.
 */

import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { Color } from "@ludo/engine";
import { Confetti } from "./Confetti";
import { DarkKey } from "./DarkKey";
import { Fireworks } from "./Fireworks";
import { HomePiece, TallPiece } from "./HomePiece";
import { NightBackground } from "./NightBackground";
import { PlaceDisc, SeatFace } from "./PlaceMarks";
import { Slab } from "./Slab";
import { WhiteKey } from "./WhiteKey";
import { arrive } from "../lib/arrive";
import { formatExact } from "../lib/format";
import { endSizes } from "../lib/endSizes";
import { useLayout } from "../lib/useLayout";
import { useFullMotion } from "../lib/useMotion";
import { font, palette, teamColor, teamTint } from "../theme";
import { placeWord, useT } from "../i18n";

const METAL = { 1: "gold", 2: "silver", 3: "bronze" } as const;
const INK = { gold: "#3A2300", silver: "#1E2430", bronze: "#33190A" } as const;

/** In milliseconds after the last move: the screen, the card, the keys. The winner's waits
 *  longer, and the fireworks wait for it too, so the first burst is not spent unseen. */
const WINNER = { screen: 700, fade: 400, card: 850, keys: 1400 };
const OTHERS = { screen: 500, fade: 320, card: 620, keys: 900 };

interface FinishScreenProps {
  place: 1 | 2 | 3;
  /** Null for the player holding the phone. */
  name: string | null;
  color: Color;
  /** Null for a seat that goes by its colour. */
  avatar: string | null;
  /** What the place pays, 0 in a friendly game. */
  coins: number;
  /** The names of everybody still racing. Nobody once the game is over. */
  racing: string[];
  /** Several players share the phone, so after the first is home the others play on. */
  shared: boolean;
  /** Watch the rest. Once the game is over there is none, and this opens the results. */
  onStay: () => void;
  /** Left out for somebody who has no place in them: players who share the phone, or who left. */
  onStandings?: () => void;
  onLeave: () => void;
}

export function FinishScreen({ place, name, color, avatar, coins, racing, shared, onStay, onStandings, onLeave }: FinishScreenProps) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const sizes = endSizes(useLayout());
  const over = racing.length === 0;
  const first = place === 1;
  const at = first ? WINNER : OTHERS;
  const metal = METAL[place];
  // A touch anywhere ends the fireworks, on a key too.
  const [fireworks, setFireworks] = useState(first && name === null);
  const colors = useMemo(() => [teamColor[color], palette.porcelain, "#F5C542", teamTint[color]], [color]);

  const title = !first ? t("game.youFinishedPlace", { place: placeWord(place) }) : name === null ? t("results.youWon") : t("stats.nameWon", { name });
  const [a = "", b = "", c] = racing;
  const text = over ? null : !first ? t(coins > 0 ? "game.placeLockedCoins" : "game.placeLocked") : c ? t("results.racing3", { a, b, c }) : t("results.racing2", { a, b });

  return (
    <Animated.View
      onTouchStart={fireworks ? () => setFireworks(false) : undefined}
      // Android: fade each of these as one picture, or the shadows show through the pieces.
      needsOffscreenAlphaCompositing
      entering={arrive(FadeIn.delay(at.screen).duration(at.fade))}
      accessibilityViewIsModal
      // Over everything else of the game: the rows of players carry a zIndex for what they say.
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 50 }}
    >
      <NightBackground light={metal} />
      {fireworks ? <Fireworks width={width} height={height} delayMs={WINNER.screen} colors={colors} /> : null}
      {first ? <Confetti width={width} height={height} originX={width / 2} originY={height * 0.28} colors={colors} /> : null}

      <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ flexGrow: 1, ...sizes.page }}>
        <View style={{ flexGrow: 1, justifyContent: "center", ...sizes.column }}>
          <Animated.View needsOffscreenAlphaCompositing entering={arrive(FadeInDown.delay(at.card).duration(320).easing(Easing.out(Easing.cubic)))}>
            <PlaceCard place={place} avatar={avatar} color={color} title={title} coins={coins} text={text} />
          </Animated.View>
        </View>
        <Animated.View needsOffscreenAlphaCompositing entering={arrive(FadeIn.delay(at.keys).duration(300))} style={{ gap: sizes.gap, ...sizes.column }}>
          {over ? (
            <WhiteKey label={t("game.seeResults")} height={sizes.key} textSize={sizes.keyText} onPress={onStay} />
          ) : (
            <>
              <WhiteKey label={t(shared ? "game.keepPlaying" : "game.watchTheRest")} height={sizes.key} textSize={sizes.keyText} onPress={onStay} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                {onStandings ? (
                  <View style={{ flex: 1 }}>
                    <DarkKey label={t("game.seeStandings")} height={sizes.low} scale={sizes.scale} onPress={onStandings} />
                  </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <DarkKey tone="red" label={t("lobby.leave")} height={sizes.low} scale={sizes.scale} onPress={onLeave} />
                </View>
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>
    </Animated.View>
  );
}

interface PlaceCardProps extends Pick<FinishScreenProps, "place" | "avatar" | "color" | "coins"> {
  title: string;
  text: string | null;
}

/** The face stands on the upper edge of the card, a little more than half of it above. */
function PlaceCard({ place, avatar, color, title, coins, text }: PlaceCardProps) {
  const { slim, scale } = endSizes(useLayout());
  const metal = METAL[place];
  const ink = INK[metal];
  const face = Math.round((slim ? 118 : 156) * scale);
  const above = Math.round((slim ? 70 : 88) * scale);
  const crown = Math.round((slim ? 73 : 90) * scale);
  /** How far the crown stands over the face. */
  const tall = crown * 0.54;
  return (
    <View accessible accessibilityLabel={[title, coins > 0 ? `+${formatExact(coins)}` : null, text].filter(Boolean).join(". ")} style={{ paddingTop: above + (place === 1 ? tall : 0) }}>
      <Slab
        rad={30}
        tone={metal}
        faceStyle={{ alignItems: "center", paddingTop: face - above + (slim ? 8 : 12) * scale, paddingBottom: (slim ? 15 : 20) * scale, paddingHorizontal: 18 * scale }}
      >
        <View style={{ position: "absolute", top: -above, left: 0, right: 0, alignItems: "center" }}>
          <View>
            <SeatFace avatar={avatar} color={color} size={face} />
            {place === 1 ? (
              <Crown width={crown} style={{ position: "absolute", top: -tall, left: (face - crown) / 2 }} />
            ) : (
              <PlaceDisc place={place} size={Math.round((slim ? 42 : 48) * scale)} style={{ position: "absolute", right: -4 * scale, top: face - (slim ? 46 : 52) * scale }} />
            )}
          </View>
        </View>
        <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.display, fontSize: (slim ? 26 : 31) * scale, color: ink, textAlign: "center" }}>
          {title}
        </Text>
        {coins > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: (slim ? 6 : 10) * scale }}>
            <TallPiece name={coins > 2000 ? "coins3" : "coins2"} height={34 * scale} />
            <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.mono, fontSize: 24 * scale, color: ink }}>
              +{formatExact(coins)}
            </Text>
          </View>
        ) : null}
        {text ? (
          <Text maxFontSizeMultiplier={1.5} style={{ marginTop: (slim ? 7 : 10) * scale, fontFamily: font.medium, fontSize: (slim ? 14 : 15) * scale, color: ink, opacity: 0.85, textAlign: "center" }}>
            {text}
          </Text>
        ) : null}
      </Slab>
    </View>
  );
}

/** The winner's crown, bobbing gently. */
function Crown({ width, style }: { width: number; style: { position: "absolute"; top: number; left: number } }) {
  const full = useFullMotion();
  const bob = useSharedValue(0);
  useEffect(() => {
    // It has no end, and the screen waits for a touch: a weak phone would be asked for frames
    // for as long as it lies there. So it settles instead.
    const up = withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) });
    bob.value = withDelay(1100, full ? withRepeat(withSequence(up, withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) })), -1) : up);
  }, [bob, full]);
  const bobbing = useAnimatedStyle(() => ({ transform: [{ translateY: -bob.value * 4 }, { rotate: "-6deg" }] }));
  return (
    <Animated.View style={[style, bobbing]}>
      <HomePiece name="crown" width={width} />
    </Animated.View>
  );
}
