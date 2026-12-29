/**
 * The reward spin's doorway on Home, beside the daily chest (server: 0086;
 * design: Claude Design canvas "Ludo spin wheel redesign", Home row board).
 *
 * Three faces, from lib/spin's tileView:
 *   - spins owed: the next wheel in miniature, its name, a gold edge and a count;
 *   - nothing owed: the same wheel dimmed, and a countdown to the 00:00 UTC reset;
 *   - first-game spin still locked: a grey wheel with a lock, and what unlocks it.
 * The countdown ticks here, so Home itself never re-renders on a timer. It
 * shares the chest's row equally and keeps the chest's height, so Home's height
 * budget is unchanged.
 */

import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { LOADING_BAR, rewardTile, Slab, slabSink } from "./Slab";
import { MiniWheel } from "./SpinWheel";
import { formatCountdown, tileTickMs, tileView, type SpinState } from "../lib/spin";
import { useSpin } from "../store/spinStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const GOLD = "#F5C542";

interface SpinTileProps {
  state: SpinState | null;
  onPress: () => void;
  /** Total height from the hub's budget (the chest's). */
  height: number;
}

export function SpinTile({ state, onPress, height }: SpinTileProps) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  const view = tileView(state, now);

  // The countdown re-reads the clock once a minute, and just after the reset
  // when it is near. At the reset the server is asked what the new day owes;
  // without that the tile sat on "0h 1m" until something else refreshed it.
  const countdownMs = view.kind === "countdown" ? view.ms : null;
  useEffect(() => {
    if (countdownMs === null) return;
    if (countdownMs === 0) void useSpin.getState().refresh();
    const timer = setTimeout(() => setNow(Date.now()), tileTickMs(countdownMs));
    return () => clearTimeout(timer);
  }, [countdownMs]);

  if (view.kind === "hidden") return null;

  const live = view.kind === "ready";
  const wheel = state?.next?.wheel ?? state?.tier ?? "silver";
  let title: string;
  let detail: string;
  let mono = false;
  if (view.kind === "ready") {
    title = t("spin.tileReadyTitle");
    detail =
      wheel === "firstGame"
        ? t("spin.source.first")
        : t("spin.tileWheel", { tier: t(`spin.tier.${wheel === "gold" || wheel === "bronze" ? wheel : "silver"}`) });
  } else if (view.kind === "locked") {
    title = t("spin.tileLockedTitle");
    detail = t("spin.tileLockedSub");
  } else {
    const { h, m } = formatCountdown(view.ms);
    title = t("spin.tileNextTitle");
    detail = t("spin.tileIn", { time: t("spin.countdown", { h, m }) });
    mono = true;
  }
  const { k, edge, rad, face, title: titleStyle, detail: detailStyle } = rewardTile(height);
  const size = Math.round(WHEEL * k);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={live ? `${title}, ${detail}, ${view.count}` : `${title}, ${detail}`}
      onPress={onPress}
      style={{ flex: 1, minWidth: 0 }}
    >
      {({ pressed }) => (
        <>
          <Slab rad={rad} edge={edge} pressed={pressed} faceStyle={face}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={titleStyle}>
              {title}
            </Text>
            <Text
              numberOfLines={view.kind === "locked" ? 2 : 1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={[detailStyle, mono ? { fontFamily: font.mono } : null, live ? { color: "#FFD45C" } : null]}
            >
              {detail}
            </Text>
          </Slab>
          {live ? <ReadyGlow rad={rad} sunk={pressed ? slabSink(edge) : 0} /> : null}
          <View pointerEvents="none" style={[wheelSpot(k, pressed ? 1 : edge), { width: size, height: size }]}>
            {/* Waiting, the wheel keeps its colours and dims; grey is for a spin not earned yet.
                Never flattened away: at full opacity this view would vanish from the native
                tree, and moving the wheel to a new parent blanked it. */}
            <View collapsable={false} style={{ opacity: view.kind === "countdown" ? 0.7 : 1 }}>
              <MiniWheel size={size} wheel={wheel} muted={view.kind === "locked"} />
            </View>
            {view.kind === "locked" ? <Lock /> : null}
          </View>
          {view.kind === "ready" ? <Count n={view.count} /> : null}
        </>
      )}
    </Pressable>
  );
}

/** The wheel on a full-size tile, in points. */
const WHEEL = 64;

/** Where it stands: on the tile, and a little taller than it. */
const wheelSpot = (k: number, edge: number) => ({ position: "absolute", left: 5 * k, bottom: edge - k }) as const;

function Lock() {
  return (
    <View
      style={{
        position: "absolute",
        right: 0,
        bottom: 2,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: palette.liftedSlate,
        borderWidth: 2,
        borderColor: palette.raisedSlate,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: 6,
          height: 4,
          borderWidth: 1.4,
          borderBottomWidth: 0,
          borderColor: palette.mutedSteel,
          borderTopLeftRadius: 3,
          borderTopRightRadius: 3,
          marginBottom: -0.5,
        }}
      />
      <View style={{ width: 8, height: 5, borderRadius: 1.2, backgroundColor: palette.mutedSteel }} />
    </View>
  );
}

/** How many spins are owed, on the tile's corner. */
function Count({ n }: { n: number }) {
  return (
    <View
      style={{
        position: "absolute",
        right: -5,
        top: -7,
        minWidth: 22,
        height: 22,
        paddingHorizontal: 5,
        borderRadius: 11,
        backgroundColor: GOLD,
        borderWidth: 1,
        borderColor: "#C8951B",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: font.display, fontSize: 12, color: palette.feltCharcoal }}>{n}</Text>
    </View>
  );
}

/**
 * A slow gold breathing ring while a spin is owed. New players walked past the
 * still tile: 4 of 99 took a daily spin in their first day, though one was owed
 * from the first launch. Held at a steady glow, not looping, where motion is
 * reduced (the same rule as PlayerChip's Breathe).
 */
function ReadyGlow({ rad, sunk }: { rad: number; sunk: number }) {
  const fullMotion = useFullMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    // From the dim end each time: a ring already at full would breathe from full to full.
    pulse.value = fullMotion ? 0 : 1;
    if (fullMotion) pulse.value = withRepeat(withTiming(1, { duration: 1400 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, fullMotion]);
  const style = useAnimatedStyle(() => ({ opacity: 0.25 + pulse.value * 0.6 }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", left: -2, right: -2, top: sunk - 2, bottom: -2, borderRadius: rad + 2, borderWidth: 2, borderColor: GOLD },
        style,
      ]}
    />
  );
}

/**
 * The tile's shape before the server has said what is owed: a muted wheel and
 * two flat bars at the real tile's size, not pressable. Home draws this from
 * the first frame so the row never re-flows when the answer lands (the tile
 * used to pop in about two seconds after launch and shove the chest aside).
 */
export function SpinTilePlaceholder({ height }: { height: number }) {
  const { k, edge, rad, face } = rewardTile(height);
  const size = Math.round(WHEEL * k);
  const bar = { height: 8, borderRadius: 4, backgroundColor: LOADING_BAR } as const;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, minWidth: 0 }}>
      <Slab rad={rad} edge={edge} faceStyle={[face, { gap: 6 }]}>
        <View style={[bar, { width: "70%" }]} />
        <View style={[bar, { width: "45%" }]} />
      </Slab>
      <View style={[wheelSpot(k, edge), { width: size, height: size, opacity: 0.5 }]}>
        <MiniWheel size={size} wheel="bronze" muted />
      </View>
    </View>
  );
}
