/**
 * The top of the chat sheet, which doubles as the turn clock.
 *
 * Someone typing has the die and their own avatar ring covered, so the one
 * thing they must not miss is said here: on their turn the header fills with
 * their colour and drains, counts the seconds, and offers the way back to the
 * board in one tap. On anybody else's turn it is just the title.
 */

import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  ReduceMotion,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import type { Color } from "@ludo/engine";
import { CloseGlyph } from "./Sheet";
import { arrive } from "../lib/arrive";
import { CHAT_HEADER, isLowOnTime, turnLeft } from "../lib/chatLayout";
import { clockSteps, steppedProgress } from "../lib/clockSteps";
import { tapLight } from "../lib/haptics";
import { useFullMotion } from "../lib/useMotion";
import { useT } from "../i18n";
import { font, palette, radius, space, teamColor } from "../theme";

export interface TurnClock {
  seq: number;
  seconds: number;
  /** When this turn began on this device's clock (ms). */
  startedAt: number;
}

export interface ChatTurn {
  /** The local player's own turn. */
  mine: boolean;
  /** Whose turn it is, already shortened. Null when nobody is on the clock. */
  name: string | null;
  /** The local seat's colour. */
  color: Color;
  clock: TurnClock | null;
  /** What the player can do right now; null while the die or a pawn is moving. */
  action: "roll" | "move" | null;
  /** Set while the bot is playing this player's seat. */
  onTakeOver: (() => void) | null;
}

interface ChatHeaderProps {
  turn: ChatTurn;
  /** Close chat, then roll. */
  onRoll: () => void;
  onClose: () => void;
}

export function ChatHeader({ turn, onRoll, onClose }: ChatHeaderProps) {
  const t = useT();
  const auto = turn.onTakeOver !== null;
  const mine = turn.mine && !auto;
  const title = auto ? t("chat.autoplay") : mine ? t("chat.yourTurn") : t("chat.title");
  return (
    <View style={{ height: CHAT_HEADER, overflow: "hidden", borderTopLeftRadius: radius.lg - 1, borderTopRightRadius: radius.lg - 1 }}>
      {mine && turn.clock ? <TurnFill key={turn.clock.seq} clock={turn.clock} color={turn.color} /> : null}
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 20, paddingRight: space.xs }}>
        <Animated.Text
          key={title}
          accessibilityRole="header"
          numberOfLines={1}
          entering={arrive(FadeInDown.duration(220).easing(Easing.out(Easing.cubic)))}
          style={{ flexShrink: 1, fontFamily: font.display, fontSize: 18, color: palette.porcelain }}
        >
          {title}
        </Animated.Text>
        <Text
          numberOfLines={1}
          style={{ flex: 1, textAlign: "right", fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel }}
        >
          {!auto && !mine && turn.name ? t("chat.turnOf", { name: turn.name }) : ""}
        </Text>
        {mine && turn.clock ? <Seconds key={turn.clock.seq} clock={turn.clock} /> : null}
        {turn.onTakeOver ? (
          <HeaderButton label={t("chat.takeOver")} onPress={turn.onTakeOver} />
        ) : mine && turn.action === "roll" ? (
          <HeaderButton label={t("chat.roll")} onPress={onRoll} />
        ) : mine && turn.action === "move" ? (
          <HeaderButton label={t("chat.move")} onPress={onClose} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("chat.close")}
          onPress={onClose}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <CloseGlyph size={16} color={mine ? palette.porcelain : palette.mutedSteel} />
        </Pressable>
      </View>
    </View>
  );
}

function HeaderButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tapLight();
        onPress();
      }}
      hitSlop={{ top: 6, bottom: 6, left: 6 }}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: palette.porcelain,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 14, color: palette.feltCharcoal }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Whole seconds left, ticking over when the number does. */
function useSecondsLeft(clock: TurnClock): number {
  const read = () => turnLeft({ ...clock, now: Date.now() }).seconds;
  const [seconds, setSeconds] = useState(read);
  useEffect(() => {
    setSeconds(read());
    // Same number, no render: this only wakes the header when the digit changes.
    const id = setInterval(() => setSeconds(read()), 200);
    return () => clearInterval(id);
  }, [clock.startedAt, clock.seconds]);
  return seconds;
}

function Seconds({ clock }: { clock: TurnClock }) {
  const t = useT();
  const full = useFullMotion();
  const seconds = useSecondsLeft(clock);
  const low = isLowOnTime(seconds / clock.seconds);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (low && full) scale.value = withSequence(withTiming(1.22, { duration: 120 }), withTiming(1, { duration: 320 }));
  }, [seconds, low, full, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.Text
      accessibilityLabel={t("chat.secondsLeft", { n: seconds })}
      style={[{ minWidth: 34, textAlign: "right", fontFamily: font.mono, fontSize: 17, color: palette.porcelain }, style]}
    >
      {seconds}s
    </Animated.Text>
  );
}

/**
 * The header's background, draining with the turn. The same clock as the ring on
 * the avatar and stepped the same way (lib/clockSteps), so an open chat does not
 * ask for a frame on every refresh of the display for thirty seconds.
 */
function TurnFill({ clock, color }: { clock: TurnClock; color: Color }) {
  const [width, setWidth] = useState(0);
  const low = isLowOnTime(useSecondsLeft(clock) / clock.seconds);
  const [start] = useState(() => turnLeft({ ...clock, now: Date.now() }).fraction);
  const progress = useSharedValue(start);
  const shown = useSharedValue(start);
  const steps = clockSteps(width, clock.seconds);

  useEffect(() => {
    const { fraction } = turnLeft({ ...clock, now: Date.now() });
    progress.value = fraction;
    progress.value = withTiming(0, {
      duration: fraction * clock.seconds * 1000,
      easing: Easing.linear,
      // This is a clock, not decoration: with "reduce motion" on it would
      // otherwise jump straight to empty.
      reduceMotion: ReduceMotion.Never,
    });
    return () => cancelAnimation(progress);
  }, [clock.startedAt, clock.seconds, progress]);

  useAnimatedReaction(
    () => steppedProgress(progress.value, steps),
    (now, prev) => {
      if (now !== prev) shown.value = now;
    },
    [steps],
  );

  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: shown.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: low ? teamColor.red : teamColor[color],
          opacity: low ? 0.62 : 0.5,
          transformOrigin: "left center",
        },
        style,
      ]}
    />
  );
}
