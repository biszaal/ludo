/**
 * The speech bubbles beside a player's corner chip (Ludo King / Ludo Club
 * style): reactions AND texts, in a white bubble whose tail points at the
 * sender's avatar. Top-corner chips bubble downward over the board and
 * bottom-corner chips upward, so a bubble never leaves the screen or covers the
 * top bar.
 *
 * Two can show at once. A second message slides the first away from the avatar
 * instead of replacing it, because two quick messages are the usual way people
 * type and the first was being lost. Each stays for as long as it takes to read
 * (lib/chatLayout), and touches always go through to the board underneath.
 *
 * Three dots come first while that player is typing. The message takes their place.
 *
 * The waiting room has them too, and what was said there has been read: a message that is
 * older than its reading time is not said again when the game opens.
 */

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  ZoomIn,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { arrive } from "../lib/arrive";
import { bubbleLeftMs } from "../lib/chatLayout";
import { displayPhrase } from "../lib/chatPhrases";
import { resolveEmoji } from "../lib/emoji";
import { useFullMotion } from "../lib/useMotion";
import { useT } from "../i18n";
import { font, palette, space } from "../theme";
import { EmojiMotion } from "./EmojiMotion";

const MAX_BUBBLES = 2;
/**
 * Wide enough for a full-length message in five lines. The stack hangs off a
 * 92pt chip, and an absolutely positioned view with no width of its own is laid
 * out inside its parent's, which squeezed every message into a narrow column.
 */
const STACK_WIDTH = 210;
const BUBBLE_MAX_WIDTH = 204;
/** Clear of the avatar's frame, over the name, for a chip that bubbles down. */
const BELOW_AVATAR = 66;
const TAIL = 12;
/** The raised look: white, with a grey edge under it. */
const WHITE = "#FFFFFF";
const UNDER = "#B8C0CE";
const EDGE = 3;
/** Big enough to read a face's expression from across the table. */
const EMOJI_SIZE = 76;
/**
 * Past full size by a tenth, then still, in under half a second. The mass is
 * spelled out because Reanimated 4 assumes 4, at which this same spring swelled
 * to half as big again and wobbled for as long as the bubble was up.
 */
const POP_IN = ZoomIn.springify().mass(1).damping(18).stiffness(220);

interface ChatBubbleProps {
  /** The sender's latest event. A new `seq` is a new bubble. */
  value: string;
  kind: "reaction" | "text";
  seq: number;
  /** When it arrived (ms). */
  at: number;
  /** The local player's own bubbles clear sooner: they know what they said. */
  own: boolean;
  /** Writing something right now. */
  typing?: boolean;
  /** Chat is open, where the texts already show. Emoji still pop, and so do the dots. */
  hideText: boolean;
  /** Which side of the screen the chip sits on; the bubble and tail hug it. */
  align: "left" | "right";
  /** Which way the bubble pops: bottom chips bubble up, top chips bubble down. */
  vAlign: "above" | "below";
  /** How far under the top of its place a bubble that pops down starts. */
  below?: number;
}

interface Shown {
  value: string;
  kind: "reaction" | "text";
  seq: number;
  /** How long it stays. */
  holdMs: number;
}

/**
 * Memoized. Every prop is a primitive, and the bubbles are mounted beside all
 * four corner chips for the whole match, so without this one player's reaction
 * re-rendered every OTHER seat's bubbles too, along with every unrelated store
 * write the game screen already re-renders for.
 */
export const ChatBubble = memo(function ChatBubble({ value, kind, seq, at, own, typing = false, hideText, align, vAlign, below = BELOW_AVATAR }: ChatBubbleProps) {
  const [shown, setShown] = useState<Shown[]>([]);
  const hideTextRef = useRef(hideText);
  hideTextRef.current = hideText;

  // Keyed on `seq` alone: a text that arrived while chat was open has been read
  // there, and must not pop up over the board when chat closes.
  useEffect(() => {
    if (kind === "text" && hideTextRef.current) return;
    const holdMs = bubbleLeftMs({ kind, text: displayPhrase(value), own, at, now: Date.now() });
    if (holdMs > 0) setShown((was) => [...was.filter((b) => b.seq !== seq), { value, kind, seq, holdMs }].slice(-MAX_BUBBLES));
  }, [seq]);

  useEffect(() => {
    if (hideText) setShown((was) => (was.some((b) => b.kind === "text") ? was.filter((b) => b.kind !== "text") : was));
  }, [hideText]);

  const above = vAlign === "above";
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: STACK_WIDTH,
        gap: 6,
        zIndex: 10,
        // Newest nearest the avatar, whichever way the stack grows.
        ...(above ? { bottom: "100%", marginBottom: 2, flexDirection: "column" } : { top: below, flexDirection: "column-reverse" }),
        ...(align === "left" ? { left: 0, alignItems: "flex-start" } : { right: 0, alignItems: "flex-end" }),
      }}
    >
      {shown.map((b, i) => (
        <Bubble
          key={b.seq}
          {...b}
          newest={i === shown.length - 1 && !typing}
          align={align}
          above={above}
          onDone={setShown}
        />
      ))}
      {typing ? <Typing align={align} above={above} /> : null}
    </View>
  );
});

interface BubbleProps extends Shown {
  newest: boolean;
  align: "left" | "right";
  above: boolean;
  onDone: (update: (was: Shown[]) => Shown[]) => void;
}

function Bubble({ value, kind, seq, newest, holdMs, align, above, onDone }: BubbleProps) {
  useEffect(() => {
    const timer = setTimeout(() => onDone((was) => was.filter((b) => b.seq !== seq)), holdMs);
    return () => clearTimeout(timer);
  }, [seq, holdMs, onDone]);

  const emoji = kind === "reaction" ? resolveEmoji(value) : null;
  return (
    // The pictures carry their own margin, for what flies off them.
    <Balloon newest={newest} align={align} above={above} side={emoji ? space.xs : kind === "reaction" ? space.sm : 13} ends={emoji ? 2 : kind === "reaction" ? space.xs : 8}>
      {kind === "text" ? (
        <Text numberOfLines={5} style={{ fontFamily: font.semibold, fontSize: 15, color: palette.feltCharcoal }}>
          {displayPhrase(value)}
        </Text>
      ) : emoji ? (
        <EmojiMotion emoji={emoji} size={EMOJI_SIZE} />
      ) : (
        <Text style={{ fontSize: 32 }}>{value}</Text>
      )}
    </Balloon>
  );
}

interface BalloonProps {
  /** Nearest the face, so it has the point. */
  newest: boolean;
  align: "left" | "right";
  above: boolean;
  /** Room beside what is in it, and over and under it. */
  side: number;
  ends: number;
  label?: string;
  children: ReactNode;
}

/** The raised white shape that something is said in. */
function Balloon({ newest, align, above, side, ends, label, children }: BalloonProps) {
  const full = useFullMotion();
  return (
    <Animated.View
      accessible={label ? true : undefined}
      accessibilityLabel={label}
      entering={arrive(full ? POP_IN : FadeIn.duration(140))}
      exiting={FadeOut.duration(label ? 90 : 260)}
      layout={full ? LinearTransition.duration(260).easing(Easing.out(Easing.cubic)) : undefined}
      style={{
        maxWidth: BUBBLE_MAX_WIDTH,
        // Grows out of the corner nearest the avatar, so it reads as spoken.
        transformOrigin: [align === "left" ? "12%" : "88%", above ? "100%" : "0%", 0],
        opacity: newest ? 1 : 0.86,
      }}
    >
      {newest && !above ? <Tail color={WHITE} align={align} style={{ top: -5 }} /> : null}
      {newest && above ? <Tail color={UNDER} align={align} style={{ bottom: -5 }} /> : null}
      <View style={{ borderRadius: 17, backgroundColor: UNDER, paddingBottom: EDGE, boxShadow: "0 5px 10px rgba(0,3,14,0.38)" }}>
        <View style={{ backgroundColor: WHITE, borderRadius: 17, paddingHorizontal: side, paddingVertical: ends }}>{children}</View>
      </View>
      {/* Over the grey edge, so the white runs on into the point. */}
      {newest && above ? <Tail color={WHITE} align={align} style={{ bottom: EDGE - 5 }} /> : null}
    </Animated.View>
  );
}

/** One round of the three dots, and how far each is behind the one before it. */
const DOTS_MS = 1_200;
const DOT_BEHIND = 0.13;
const DOT = 7;

/** Somebody is writing: three dots that rise in turn, and stand still when motion is off. */
function Typing({ align, above }: Pick<BalloonProps, "align" | "above">) {
  const t = useT();
  const full = useFullMotion();
  const round = useSharedValue(0);
  useEffect(() => {
    if (!full) return;
    round.value = 0;
    round.value = withRepeat(withTiming(1, { duration: DOTS_MS, easing: Easing.linear }), -1);
    return () => cancelAnimation(round);
  }, [full, round]);
  return (
    <Balloon newest align={align} above={above} side={14} ends={13} label={t("chat.typing")}>
      <View style={{ flexDirection: "row", gap: 5 }}>
        <Dot round={round} behind={0} />
        <Dot round={round} behind={DOT_BEHIND} />
        <Dot round={round} behind={DOT_BEHIND * 2} />
      </View>
    </Balloon>
  );
}

function Dot({ round, behind }: { round: SharedValue<number>; behind: number }) {
  const style = useAnimatedStyle(() => {
    const at = (round.value - behind + 1) % 1;
    const up = interpolate(at, [0, 0.2, 0.4, 1], [0, 1, 0, 0]);
    return { opacity: 0.55 + up * 0.45, transform: [{ translateY: up * -4 }] };
  });
  return <Animated.View style={[{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: "#4A5569" }, style]} />;
}

/** The point, towards whoever says it. */
function Tail({ color, align, style }: { color: string; align: "left" | "right"; style: { top: number } | { bottom: number } }) {
  return (
    <View
      style={[
        { position: "absolute", width: TAIL, height: TAIL, borderRadius: 2, backgroundColor: color, transform: [{ rotate: "45deg" }] },
        align === "left" ? { left: 22 } : { right: 22 },
        style,
      ]}
    />
  );
}
