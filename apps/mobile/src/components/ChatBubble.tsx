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
 */

import { memo, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, ZoomIn } from "react-native-reanimated";
import { arrive } from "../lib/arrive";
import { bubbleHoldMs } from "../lib/chatLayout";
import { displayPhrase } from "../lib/chatPhrases";
import { resolveEmoji } from "../lib/emoji";
import { useFullMotion } from "../lib/useMotion";
import { font, palette, radius, space } from "../theme";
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
  /** The local player's own bubbles clear sooner: they know what they said. */
  own: boolean;
  /** Chat is open, where the texts already show. Emoji still pop. */
  hideText: boolean;
  /** Which side of the screen the chip sits on; the bubble and tail hug it. */
  align: "left" | "right";
  /** Which way the bubble pops: bottom chips bubble up, top chips bubble down. */
  vAlign: "above" | "below";
}

interface Shown {
  value: string;
  kind: "reaction" | "text";
  seq: number;
}

/**
 * Memoized. Every prop is a primitive, and the bubbles are mounted beside all
 * four corner chips for the whole match, so without this one player's reaction
 * re-rendered every OTHER seat's bubbles too, along with every unrelated store
 * write the game screen already re-renders for.
 */
export const ChatBubble = memo(function ChatBubble({ value, kind, seq, own, hideText, align, vAlign }: ChatBubbleProps) {
  const [shown, setShown] = useState<Shown[]>([]);
  const hideTextRef = useRef(hideText);
  hideTextRef.current = hideText;

  // Keyed on `seq` alone: a text that arrived while chat was open has been read
  // there, and must not pop up over the board when chat closes.
  useEffect(() => {
    if (kind === "text" && hideTextRef.current) return;
    setShown((was) => [...was.filter((b) => b.seq !== seq), { value, kind, seq }].slice(-MAX_BUBBLES));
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
        ...(above ? { bottom: "100%", marginBottom: 2, flexDirection: "column" } : { top: BELOW_AVATAR, flexDirection: "column-reverse" }),
        ...(align === "left" ? { left: 0, alignItems: "flex-start" } : { right: 0, alignItems: "flex-end" }),
      }}
    >
      {shown.map((b, i) => (
        <Bubble
          key={b.seq}
          {...b}
          newest={i === shown.length - 1}
          holdMs={bubbleHoldMs(b.kind, displayPhrase(b.value), own)}
          align={align}
          above={above}
          onDone={setShown}
        />
      ))}
    </View>
  );
});

interface BubbleProps extends Shown {
  newest: boolean;
  holdMs: number;
  align: "left" | "right";
  above: boolean;
  onDone: (update: (was: Shown[]) => Shown[]) => void;
}

function Bubble({ value, kind, seq, newest, holdMs, align, above, onDone }: BubbleProps) {
  const full = useFullMotion();

  useEffect(() => {
    const timer = setTimeout(() => onDone((was) => was.filter((b) => b.seq !== seq)), holdMs);
    return () => clearTimeout(timer);
  }, [seq, holdMs, onDone]);

  const emoji = kind === "reaction" ? resolveEmoji(value) : null;
  return (
    <Animated.View
      entering={arrive(full ? POP_IN : FadeIn.duration(140))}
      exiting={FadeOut.duration(260)}
      layout={full ? LinearTransition.duration(260).easing(Easing.out(Easing.cubic)) : undefined}
      style={{
        maxWidth: BUBBLE_MAX_WIDTH,
        // Grows out of the corner nearest the avatar, so it reads as spoken.
        transformOrigin: [align === "left" ? "12%" : "88%", above ? "100%" : "0%", 0],
        shadowColor: "#000",
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      {newest ? (
        <View
          style={{
            position: "absolute",
            width: TAIL,
            height: TAIL,
            backgroundColor: "#FFFFFF",
            transform: [{ rotate: "45deg" }],
            ...(above ? { bottom: -5 } : { top: -5 }),
            ...(align === "left" ? { left: 22 } : { right: 22 }),
          }}
        />
      ) : null}
      <View
        style={{
          backgroundColor: "#FFFFFF",
          borderRadius: radius.md,
          // The pictures carry their own margin, for what flies off them.
          paddingHorizontal: emoji ? space.xs : kind === "reaction" ? space.sm : space.md,
          paddingVertical: emoji ? 2 : kind === "reaction" ? space.xs : space.sm,
          opacity: newest ? 1 : 0.86,
          elevation: 8,
        }}
      >
        {kind === "text" ? (
          <Text numberOfLines={5} style={{ fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: palette.feltCharcoal }}>
            {displayPhrase(value)}
          </Text>
        ) : emoji ? (
          <EmojiMotion emoji={emoji} size={EMOJI_SIZE} />
        ) : (
          <Text style={{ fontSize: 32 }}>{value}</Text>
        )}
      </View>
    </Animated.View>
  );
}
