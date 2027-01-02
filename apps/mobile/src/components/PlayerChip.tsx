/**
 * A player's profile card shown at a board corner (Ludo King layout): avatar in
 * a team-colored frame, name, and finished-token count. The active player's
 * colored frame gives way to a single animated ring — the ticking countdown
 * when a turn timer runs (warming to red as time drains), a slow breathe
 * otherwise — so the avatar never wears two borders at once. A dropped online
 * player dims and shows "Away". When the seat is on autopilot, a BOT badge
 * sits on the avatar and tapping the chip hands control back to the human.
 * Avatar falls back to a team-color disc.
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { PixelRatio, Pressable, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useEffectsTier, useFullMotion } from "../lib/useMotion";
import { LOW_CLOCK, clockSteps, steppedProgress } from "../lib/clockSteps";
import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { TOKENS_PER_PLAYER, type PlayerState } from "@ludo/engine";
import { AvatarGlyph } from "./Avatar";
import { depth, font, palette, radius, teamColor } from "../theme";
import { CHIP_COLUMN } from "../lib/layout";
import { colorLabel, joinsLetters, useLocale, useT } from "../i18n";
import { flagEmoji } from "../lib/flags";
import { shortName } from "../lib/format";

const AVATAR = 48;
const RING_BOX = AVATAR + 14; // outer container; the ring hugs the frame inside it
const RING_STROKE = 3.5;
/** Where the ring's centreline sits inside RING_BOX, and its corner radius. */
const RING_INSET = RING_STROKE / 2 + 0.5;
const RING_RADIUS = radius.md + 1;
/** The ring's path length in dp: a rounded square — four straight runs and
 *  four quarter circles. Decides how many steps the countdown is drawn in. */
const RING_LENGTH = 4 * (RING_BOX - RING_INSET * 2 - RING_RADIUS * 2) + 2 * Math.PI * RING_RADIUS;

/**
 * Memoized, which it could not always be.
 *
 * The avatar used to be drawn with Skia, and the `popScale` animation below
 * dropped that canvas's native picture on every turn hand-off — only an
 * incidental re-render re-pushed it, so freezing this component blanked the
 * avatars one per turn. The art is a picture now (see AvatarGlyph), and an Image
 * has no such coupling, so the block is gone.
 *
 * Worth taking: in an online game the store is written far more often than the
 * board actually moves — every chat message, presence heartbeat and timer tick
 * — and each of those was re-rendering all four chips.
 *
 * The props are primitives (rather than `player` + the whole GameState, which
 * the engine clones on every transition), which is also what makes the memo
 * effective: the chip reads two values out of that state, and counting them
 * once in the caller beats a filter over all sixteen tokens per chip per
 * render.
 */
interface PlayerChipProps {
  seatColor: PlayerState["color"];
  /** Tokens this seat has brought home (of `goal`). */
  finished: number;
  /** How long until the pawn behind a new `finished` lands, so the count changes
   *  as it gets home rather than while it is still walking there. */
  finishedInMs?: number;
  /** Tokens a seat needs home to place: all four, or one in Blitz. */
  goal?: number;
  active: boolean;
  label?: string;
  avatarId?: string | null;
  /** ISO country for the flag before the name (0083); null = no flag. */
  country?: string | null;
  offline?: boolean;
  /** The player quit for good — dims the chip and shows "Left" (beats Away). */
  left?: boolean;
  /** Countdown ring: restarts whenever `timerSeq` changes. Null = no ring. */
  timerSeq?: number | null;
  timerSeconds?: number;
  /** Text alignment within the corner (left for left column, right otherwise). */
  align?: "left" | "right";
  /** This seat is on autopilot (local-only) — shows the BOT badge. */
  botMode?: boolean;
  /** Makes the chip tappable (autopilot reclaim). */
  onPress?: (() => void) | null;
}


/** "🇳🇵 " before the name, or nothing. Kept inside the name's own Text so the
 *  flag truncates with the line rather than pushing the chip wider. */
function flagPrefix(country: string | null): string {
  const flag = flagEmoji(country);
  return flag ? `${flag} ` : "";
}
export const PlayerChip = memo(function PlayerChip({
  seatColor,
  finished,
  finishedInMs = 0,
  goal = TOKENS_PER_PLAYER,
  active,
  label,
  avatarId,
  country = null,
  offline = false,
  left = false,
  timerSeq = null,
  timerSeconds = 0,
  align = "left",
  botMode = false,
  onPress = null,
}: PlayerChipProps) {
  // Same cut as the status line ("Waiting for …"), so a player has one name on screen.
  const shownName = label ? shortName(label) : colorLabel(seatColor);
  const t = useT();
  const color = teamColor[seatColor];

  // Turn hand-off pop: the chip that just became active scales up and settles,
  // pulling the eye to whose turn it is (the "feels alive" cue).
  const popScale = useSharedValue(1);
  useEffect(() => {
    if (!active) return;
    popScale.value = 1;
    popScale.value = withSequence(
      withTiming(1.14, { duration: 150, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 200, easing: Easing.inOut(Easing.quad) }),
    );
  }, [active, popScale]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: popScale.value }] }));

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? t("game.autopilotShort") : undefined}
      disabled={!onPress}
      onPress={onPress ?? undefined}
      style={({ pressed }) => ({
        alignItems: "center",
        width: CHIP_COLUMN,
        opacity: left ? 0.4 : offline ? 0.55 : 1,
        transform: [{ scale: pressed ? 0.93 : 1 }],
      })}
    >
      <Animated.View style={[{ width: RING_BOX, height: RING_BOX, alignItems: "center", justifyContent: "center" }, popStyle]}>
        {active && timerSeq === null && <Breathe color={color} />}
        <View
          style={{
            width: AVATAR + 8,
            height: AVATAR + 8,
            borderRadius: radius.md,
            backgroundColor: palette.liftedSlate,
            // Active: the animated ring (countdown or breathe) IS the border —
            // a second colored frame underneath read as a double border.
            borderWidth: active ? 2.5 : 2,
            borderColor: active ? "transparent" : color,
            borderTopColor: active ? depth.highlight : color,
            alignItems: "center",
            justifyContent: "center",
            ...(active ? depth.shadow : {}),
          }}
        >
          {avatarId ? (
            <AvatarGlyph id={avatarId} size={AVATAR} />
          ) : (
            <View style={{ width: AVATAR, height: AVATAR, borderRadius: radius.sm, backgroundColor: color }} />
          )}
        </View>
        {active && timerSeq !== null ? <TurnRing seq={timerSeq} seconds={timerSeconds} color={color} /> : null}
        {botMode ? <BotBadge /> : null}
      </Animated.View>

      <Text
        numberOfLines={1}
        style={{
          marginTop: 4,
          maxWidth: 92,
          textAlign: align === "right" ? "right" : "left",
          alignSelf: align === "right" ? "flex-end" : "flex-start",
          fontFamily: font.semibold,
          fontSize: 13,
          color: active ? palette.porcelain : palette.mutedSteel,
        }}
      >
        {flagPrefix(country)}
        {left
          ? t("status.seatLeft", { name: shownName })
          : offline
            ? t("status.seatAway", { name: shownName })
            : shownName}
      </Text>
      <HomeCount finished={finished} inMs={finishedInMs} goal={goal} align={align} />
    </Pressable>
  );
});

/** "2/4 home", which waits for the pawn to land and then pops once. */
function HomeCount({ finished, inMs, goal, align }: { finished: number; inMs: number; goal: number; align: "left" | "right" }) {
  const t = useT();
  const still = useEffectsTier() === "still";
  const [shown, setShown] = useState(finished);
  const pop = useSharedValue(0);
  // Read when the count changes: the next state arrives before a long walk ends
  // and says there is nothing to wait for.
  const wait = useRef(inMs);
  wait.current = inMs;
  const calm = useRef(still);
  calm.current = still;

  useEffect(() => {
    if (finished <= shown) {
      setShown(finished);
      return;
    }
    const timer = setTimeout(() => {
      setShown(finished);
      if (calm.current) return;
      pop.value = withSequence(
        withTiming(1, { duration: 130, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
        withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }),
      );
    }, wait.current);
    return () => clearTimeout(timer);
    // Only a new count starts this. `shown` is what it is compared with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, pop]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.35 * pop.value }] }));
  return (
    <Animated.View
      style={[
        {
          alignSelf: align === "right" ? "flex-end" : "flex-start",
          transformOrigin: align === "right" ? "right center" : "left center",
        },
        popStyle,
      ]}
    >
      <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 11, color: palette.mutedSteel }}>
        {t("game.homeCount", { n: shown, goal })}
      </Text>
    </Animated.View>
  );
}

/** "BOT" pill on the avatar while autopilot plays this seat (local-only). */
function BotBadge() {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  return (
    <View
      style={{
        position: "absolute",
        bottom: -5,
        alignSelf: "center",
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: radius.pill,
        backgroundColor: palette.porcelain,
        zIndex: 2,
      }}
    >
      <Text style={{ fontFamily: font.semibold, fontSize: 9, letterSpacing: joinsLetters(locale) ? 0 : 0.8, color: palette.feltCharcoal }}>{t("lobby.bot").toUpperCase()}</Text>
    </View>
  );
}

/**
 * The countdown ring: what the turn clock looks like, at the budget the device
 * can afford.
 *
 * Both tiers share the driver below — one linear `withTiming` from 1 to 0 over
 * the server's own clock for this turn — and differ only in what consumes it.
 * The split exists because this is the single largest SUSTAINED cost in a
 * match: a turn clock runs for up to thirty seconds of every turn, on the seat
 * everyone is already looking at, and whatever draws it is asked for a frame
 * the whole time.
 *
 * Neither presentation reads the driver directly. They read `shown`, the
 * driver snapped to whole steps (lib/clockSteps), which only changes when the
 * clock has visibly moved: about twenty times a second on a 30s turn instead
 * of every display frame. Profiled on a Galaxy S26 Ultra, the unsnapped ring
 * was one Skia redraw per frame for the entire match.
 */
function TurnRing({ seq, seconds, color }: { seq: number; seconds: number; color: string }) {
  const fullMotion = useFullMotion();
  const progress = useSharedValue(1);
  const shown = useSharedValue(1);
  // One step per physical pixel of whichever presentation is drawn.
  const steps = clockSteps((fullMotion ? RING_LENGTH : RING_BOX) * PixelRatio.get(), seconds);

  useEffect(() => {
    progress.value = 1;
    progress.value = withTiming(0, { duration: seconds * 1000, easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [seq, seconds, progress]);

  // Written only when the step changes. The comparison is the point: a shared
  // value assigned every frame wakes every canvas and style reading it, equal
  // or not.
  useAnimatedReaction(
    () => steppedProgress(progress.value, steps),
    (now, prev) => {
      if (now !== prev) shown.value = now;
    },
    [steps],
  );

  // Same clock, two presentations. Kept as sibling components rather than a
  // branch inside one, so each tier's hooks belong to the tier that uses them.
  return fullMotion ? <RingTrim progress={shown} color={color} /> : <DrainBar progress={shown} color={color} />;
}

/**
 * Full tier: a rounded-rect stroke tracing the avatar frame's edge, trimmed by
 * an animated `end` so the ring visibly recedes in one direction (from the path
 * start, clockwise) as the turn's time drains.
 *
 * A Skia canvas re-rasterizes whenever a shared value inside it moves — and on
 * Android that is a GPU draw and a buffer swap on the main thread. `progress`
 * arrives already snapped to whole steps, so this repaints once per pixel of
 * ring that drains rather than once per display frame, and `ringColor` is only
 * recomputed on those same steps.
 */
function RingTrim({ progress, color }: { progress: SharedValue<number>; color: string }) {
  const ringColor = useDerivedValue(() => (progress.value > LOW_CLOCK ? color : teamColor.red));

  const path = useMemo(() => {
    const p = Skia.PathBuilder.Make();
    p.addRRect(
      Skia.RRectXY(
        Skia.XYWHRect(RING_INSET, RING_INSET, RING_BOX - RING_INSET * 2, RING_BOX - RING_INSET * 2),
        RING_RADIUS,
        RING_RADIUS,
      ),
    );
    return p.detach();
  }, []);

  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: RING_BOX, height: RING_BOX }}>
      <Path path={path} style="stroke" strokeWidth={RING_STROKE} strokeCap="round" color={ringColor} start={0} end={progress} />
    </Canvas>
  );
}

/**
 * Reduced tier: the same clock as a bar draining along the bottom of the frame.
 *
 * No canvas. A `scaleX` on a plain View is applied to the native view and
 * composited, so each step costs the compositor a transform and the rasterizer
 * nothing at all. Stepped like the ring (see TurnRing): even a transform is a
 * whole-window frame on Android, and the bar is only ~170px wide, so it moves
 * a few times a second rather than every frame.
 *
 * The colour is deliberately a step and not a ramp. Reanimated only forwards
 * style props that actually changed, so two constant colours either side of the
 * 30% mark mean exactly one native colour update in a turn; interpolating the
 * hue would put a fresh colour on the view every frame and hand back most of
 * what leaving Skia just saved.
 *
 * It is absolutely positioned inside RING_BOX, so it occupies the bottom stroke
 * of the ring it replaces and changes no layout.
 */
function DrainBar({ progress, color }: { progress: SharedValue<number>; color: string }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(0, Math.min(1, progress.value)) }],
    backgroundColor: progress.value > LOW_CLOCK ? color : teamColor.red,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: RING_STROKE,
          borderRadius: RING_STROKE / 2,
          // Drains toward the left rather than shrinking toward its middle,
          // which is what makes it read as time running out.
          transformOrigin: "left center",
        },
        style,
      ]}
    />
  );
}

/** The active frame's breathing color glow (shown when no timer ring runs). */
function Breathe({ color }: { color: string }) {
  const fullMotion = useFullMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    // Held at the bright end rather than looping: the ring still marks the
    // active seat, it just stops asking the compositor for frames forever.
    pulse.value = fullMotion ? withRepeat(withTiming(1, { duration: 1600 }), -1, true) : 1;
    return () => cancelAnimation(pulse);
  }, [pulse, fullMotion]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + pulse.value * 0.4 }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.md + 3, borderWidth: 2, borderColor: color },
        style,
      ]}
    />
  );
}
