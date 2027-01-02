/**
 * The search for a quick match: the same table as in a waiting room, with the player already
 * at it. In each free seat a magnifying glass looks around, and whoever is found drops onto
 * the seat. So the wait has a visible shape, and not a dial that counts nothing.
 *
 * A seat shows the face and the name of whoever sits there. Until their profile has arrived
 * it shows none, and never somebody else's.
 *
 * There is no chat, because this lasts a few seconds. The words under the table keep their
 * place when somebody is found, and so does the ad below them.
 */

import { useEffect } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { COLOR_ORDER } from "@ludo/engine";
import { AdSlot, useAdSlotHeight } from "./AdSlot";
import { ContentColumn } from "./ContentColumn";
import { ModeBadge } from "./ModeBadge";
import { PageHead } from "./PageHead";
import { RoomTable, type RoomPerson } from "./RoomTable";
import { PROBLEM } from "./SetupParts";
import { SmallKey } from "./SmallKey";
import { TableBackground } from "./TableBackground";
import { potFor } from "../lib/economy";
import { PANEL_TOP } from "../lib/panel";
import { quickFit } from "../lib/roomFit";
import { useLayout } from "../lib/useLayout";
import { useFullMotion } from "../lib/useMotion";
import { setBackInterceptor } from "../store/navStore";
import { useOnlineStore } from "../store/onlineStore";
import { useProfile } from "../store/profileStore";
import { font, palette, space } from "../theme";
import { colorLabel, useT } from "../i18n";

export function QuickMatchSearch() {
  const t = useT();
  const { width, height, insets, maxWidth, scale } = useLayout();
  const lobby = useOnlineStore((s) => s.lobby);
  const profiles = useOnlineStore((s) => s.profiles);
  const userId = useOnlineStore((s) => s.userId);
  const quickSize = useOnlineStore((s) => s.quickSize);
  const stake = useOnlineStore((s) => s.stake);
  const mode = useOnlineStore((s) => s.mode);
  const error = useOnlineStore((s) => s.error);
  const search = useOnlineStore((s) => s.search);
  const leave = useOnlineStore((s) => s.leave);
  const myAvatar = useProfile((s) => s.avatarId);
  const ad = useAdSlotHeight("lobby");

  // Cancelling is cheap and the coins come back, so Android's back key doesn't ask.
  useEffect(() => {
    setBackInterceptor(() => {
      void leave();
      return true;
    });
    return () => setBackInterceptor(null);
  }, [leave]);

  const size: 2 | 4 = quickSize === 4 ? 4 : 2;
  const found = lobby.slice(0, size);
  const seated = found.length;
  const people = found.map((p): RoomPerson => ({
    id: p.user_id,
    name: profiles[p.user_id]?.display_name ?? colorLabel(p.color),
    // The player's own face comes from this phone. The server's copy takes a round trip.
    avatar: p.user_id === userId ? myAvatar : (profiles[p.user_id]?.avatar_id ?? null),
  }));
  const colors = found.map((p) => p.color);
  // At the table from the first moment, before the server's list has come.
  if (userId && seated < size && !found.some((p) => p.user_id === userId)) {
    people.push({ id: userId, name: t("lobby.you"), avatar: myAvatar });
    colors.push(COLOR_ORDER.find((c) => !colors.includes(c)) ?? COLOR_ORDER[0]!);
  }

  // Once the free seats are being filled the wait has an answer, so it says so. Most
  // cancelled searches end right then (the median is 5.4 s; filling starts at 3 to 6 s).
  const filling = !!search?.filling && !error;
  const headline = filling
    ? t(size === 4 ? "match.playersFound" : "match.opponentFound")
    : size === 4 ? t("match.findingPlayers", { seated }) : t("match.findingOpponent");
  const detail = filling ? t("match.settingUp") : `${size === 4 ? t("lobby.filling4") : t("match.matchingYou")}\n${t("match.searchHint")}`;

  const fit = quickFit({ width, height, top: insets.top, bottom: insets.bottom, maxWidth, scale }, { ad, mode: mode !== "classic" });
  const { slim } = fit;
  // The words have one height, because the ad below them never moves.
  const largest = slim ? 1 : 1.1;
  const table = (
    <View style={{ alignItems: "center", gap: fit.gap }}>
      {mode !== "classic" ? (
        <View style={{ height: fit.note, marginBottom: -fit.gap, justifyContent: "center" }}>
          <ModeBadge variant={mode} />
        </View>
      ) : null}
      <RoomTable k={fit.k} size={size} people={people} me={userId} colors={colors} pot={stake > 0 ? potFor(stake, size) : 0} searching />
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${headline} ${error ?? t("match.searchA11y", { seated, size })}`}
        style={{ height: fit.words, alignItems: "center", gap: slim ? 7 : 11, paddingHorizontal: space.xl }}
      >
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={largest} style={{ fontFamily: font.display, fontSize: (slim ? 19 : 22) * scale, color: palette.porcelain }}>
          {headline}
        </Text>
        <SearchProgress startedAt={search?.startedAt ?? null} dueAt={search?.fillDueAt ?? null} filling={filling} scale={scale} />
        <Text
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={largest}
          style={{ fontFamily: font.medium, fontSize: (slim ? 13 : 14.5) * scale, color: error ? PROBLEM : "#B9C3D6", textAlign: "center" }}
        >
          {error ?? detail}
        </Text>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: insets.top + PANEL_TOP }}>
        <PageHead title={t("home.quickMatch")}>
          <SmallKey tone="dark" label={t("common.cancel")} height={34} textSize={14.5} scale={scale} onPress={() => void leave(true)} />
        </PageHead>
        {fit.fits ? (
          <View style={{ flex: 1, justifyContent: "center" }}>{table}</View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            {table}
          </ScrollView>
        )}
      </ContentColumn>
      {/* The player waits here for a few seconds on a screen with nothing to press: the best
          place for an ad in the app. It is far from Cancel, and stays there. */}
      <View style={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.lg }}>
        <AdSlot slot="lobby" />
      </View>
    </View>
  );
}

/** The bar's hollow, and the light in it. */
const BAR = { width: 220, height: 14, inset: 3 };

/**
 * It runs to most of its length by the time the seats are due to be filled, and to the end
 * while the table is being set, so the wait has an end that can be seen. With reduced motion
 * it jumps between the same places.
 */
function SearchProgress({ startedAt, dueAt, filling, scale }: { startedAt: number | null; dueAt: number | null; filling: boolean; scale: number }) {
  const fullMotion = useFullMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (startedAt === null) return;
    if (filling) {
      progress.value = fullMotion ? withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }) : 1;
    } else if (dueAt !== null) {
      const total = Math.max(1, dueAt - startedAt);
      const left = Math.max(0, dueAt - Date.now());
      const target = 0.85;
      const from = Math.min(target, target * (1 - left / total));
      progress.value = from;
      if (fullMotion && left > 0) progress.value = withTiming(target, { duration: left, easing: Easing.linear });
      else progress.value = target;
    }
    return () => cancelAnimation(progress);
  }, [startedAt, dueAt, filling, fullMotion, progress]);

  const width = BAR.width * scale;
  const light = { width: width - BAR.inset * 2, height: BAR.height - BAR.inset * 2 };
  // Never shorter than it is high, so its round ends stay round.
  const style = useAnimatedStyle(() => ({ width: light.height + (light.width - light.height) * progress.value }), [light.width, light.height]);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width, height: BAR.height, borderRadius: 99, padding: BAR.inset, backgroundColor: "#0E1218", boxShadow: "inset 0 2px 4px rgba(0,0,0,0.55), 0 1px 0 rgba(255,255,255,0.14)" }}
    >
      <Animated.View style={[{ height: light.height, borderRadius: 99, backgroundImage: "linear-gradient(#FFFFFF, #C9D3F2)" }, style]} />
    </View>
  );
}
