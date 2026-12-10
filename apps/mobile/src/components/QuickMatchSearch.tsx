/**
 * The matchmaking wait for a quick match: your avatar is already in its seat and
 * the table ripples while the remaining seats look for someone. Each arrival
 * springs into their corner with a tap and a pop, so the wait has a visible
 * shape instead of a spinner counting nothing (DESIGN.md §4).
 *
 * Every seat shows the real player behind it — yours from the local profile
 * (instantly), everyone else's from the profile the store fetches when they
 * join. A seat whose profile has not arrived yet stays faceless rather than
 * borrowing the default character; see SeatOccupant.
 *
 * The player-count text tracks the real lobby, which the online store keeps live
 * over the realtime `players` subscription.
 */

import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { TableBackground } from "./TableBackground";
import { Button } from "./Button";
import { AdSlot } from "./AdSlot";
import { TableSeats, type SeatOccupant } from "./TableSeats";
import { useOnlineStore } from "../store/onlineStore";
import { ModeBadge } from "./ModeBadge";
import { useProfile } from "../store/profileStore";
import { tapLight } from "../lib/haptics";
import { playSound } from "../lib/sound";
import { font, palette, space, teamColor } from "../theme";
import type { Color as PlayerColor } from "@ludo/engine";
import { useT } from "../i18n";
import { useFullMotion } from "../lib/useMotion";

export function QuickMatchSearch() {
  const t = useT();
  const lobby = useOnlineStore((s) => s.lobby);
  const profiles = useOnlineStore((s) => s.profiles);
  const userId = useOnlineStore((s) => s.userId);
  const quickSize = useOnlineStore((s) => s.quickSize);
  const mode = useOnlineStore((s) => s.mode);
  const error = useOnlineStore((s) => s.error);
  const leave = useOnlineStore((s) => s.leave);
  const myAvatarId = useProfile((s) => s.avatarId);
  const search = useOnlineStore((s) => s.search);

  const size: 2 | 4 = quickSize === 4 ? 4 : 2;
  const seated = Math.min(lobby.length, size);

  // Cheer arrivals, but only ones we actually witness — the lobby we mount with
  // already has us (and possibly an opponent) in it, and chirping on entry
  // would make the screen feel like it fired twice.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(lobby.map((p) => p.user_id));
    const previous = seen.current;
    seen.current = ids;
    if (previous === null) return;
    let joined = false;
    ids.forEach((id) => {
      if (!previous.has(id) && id !== userId) joined = true;
    });
    if (joined) {
      tapLight();
      playSound("pop");
    }
  }, [lobby, userId]);

  // My own face comes from the local profile, not the fetched one. The server
  // copy is the same data taking a round trip to come back, and until it lands
  // `profiles[userId]` is missing — so the player used to sit down and watch
  // someone else's character occupy their seat. The device already knows who
  // they are; there is nothing to wait for.
  const occupants: Partial<Record<PlayerColor, SeatOccupant>> = {};
  for (const p of lobby) {
    occupants[p.color] = {
      avatarId: p.user_id === userId ? myAvatarId : profiles[p.user_id]?.avatar_id,
    };
  }

  // Once the seat fill is on its way the wait has an answer, so say so: the
  // screen used to sit unchanged while that request was in flight, and most
  // cancelled searches end right then (median 5.4 s; the fill fires at 3-6 s).
  const filling = !!search?.filling && !error;
  const headline = filling
    ? size === 4 ? t("match.playersFound") : t("match.opponentFound")
    : size === 4 ? t("match.findingPlayers", { seated }) : t("match.findingOpponent");

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <View style={{ flex: 1, paddingHorizontal: space.xl, paddingTop: space.sm }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontFamily: font.display, fontSize: 22, color: palette.porcelain }}>{t("home.quickMatch")}</Text>
          <Button label={t("common.cancel")} onPress={() => void leave(true)} variant="ghost" />
        </View>

        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: space.xl }}
          accessibilityRole="progressbar"
          accessibilityLabel={`Finding players, ${seated} of ${size} seated`}
        >
          <TableSeats size={size} occupants={occupants} searching boardSize={230} />

          <View style={{ alignItems: "center", gap: space.sm }}>
            <ModeBadge variant={mode} />
            <Text style={{ fontFamily: font.semibold, fontSize: 18, color: palette.porcelain }}>{headline}</Text>
            <SearchProgress startedAt={search?.startedAt ?? null} dueAt={search?.fillDueAt ?? null} filling={filling} />
            <Text style={{ fontFamily: font.regular, fontSize: 14, color: palette.mutedSteel, textAlign: "center" }}>
              {size === 4 ? t("lobby.filling4") : t("match.matchingYou")}
              {"\n"}{t("match.searchHint")}
            </Text>
            {error ? (
              <Text style={{ fontFamily: font.regular, fontSize: 13, color: teamColor.red, textAlign: "center" }}>{error}</Text>
            ) : null}
          </View>
        </View>

        {/* Matchmaking parks the player here for 8-14s on an otherwise empty
            screen — the best banner inventory in the app. */}
        <View style={{ paddingBottom: space.lg }}>
          <AdSlot slot="lobby" />
        </View>
      </View>
    </SafeAreaView>
  );
}

const BAR_WIDTH = 180;

/**
 * A thin bar that runs to most of its length by the time the seat fill is due,
 * then completes while the table is being set. It gives the wait a visible end
 * instead of an open-ended "finding…". With reduced motion it jumps between the
 * same positions instead of gliding.
 */
function SearchProgress({ startedAt, dueAt, filling }: { startedAt: number | null; dueAt: number | null; filling: boolean }) {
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
  const style = useAnimatedStyle(() => ({ width: BAR_WIDTH * progress.value }));
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: BAR_WIDTH, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" }}
    >
      <Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: palette.porcelain }, style]} />
    </View>
  );
}
