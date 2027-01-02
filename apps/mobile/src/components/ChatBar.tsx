/**
 * The message bar under the board: how a player reads and answers chat without
 * leaving the game.
 *
 * It holds the newest message nobody has answered yet, so a text that arrived
 * mid-roll is still there once the move is made. It clears when chat opens or
 * the player replies, and tapping it opens chat ready to type.
 */

import { useEffect, useState } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeOut,
  ZoomIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { arrive } from "../lib/arrive";
import { displayPhrase } from "../lib/chatPhrases";
import { useT } from "../i18n";
import { depth, font, palette, radius, space, teamColor } from "../theme";

const SHORT_LINE = 19;
const LONG_LINE = 17;
const LONG_LINES = 2;

export interface BarMessage {
  id: string;
  name: string;
  /** The sender's seat colour. */
  color: string;
  text: string;
}

interface ChatBarProps {
  /** The newest unread message, or null when everything has been seen. */
  message: BarMessage | null;
  unread: number;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export function ChatBar({ message, unread, onPress, style }: ChatBarProps) {
  const t = useT();
  const text = message ? displayPhrase(message.text) : "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={message ? t("chat.unreadA11y", { name: message.name, text }) : t("chat.open")}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height: 44,
          borderRadius: radius.md,
          backgroundColor: message ? palette.liftedSlate : palette.raisedSlate,
          borderWidth: 1,
          borderColor: palette.hairline,
          borderTopColor: depth.highlight,
          flexDirection: "row",
          alignItems: "center",
          gap: space.sm,
          paddingHorizontal: space.md,
          overflow: "hidden",
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      <View style={{ flex: 1, height: "100%" }}>
        <Animated.View
          // A new message is a new line: the old one goes and this one rises in.
          key={message?.id ?? "empty"}
          entering={arrive(FadeInDown.duration(240).easing(Easing.out(Easing.cubic)))}
          exiting={FadeOut.duration(120)}
          style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "center" }}
        >
          {message ? (
            <Line name={message.name} color={message.color} text={text} />
          ) : (
            <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 15, color: palette.mutedSteel }}>
              {t("chat.messagePlaceholder")}
            </Text>
          )}
        </Animated.View>
      </View>
      {unread > 1 ? (
        <Animated.View
          key={unread}
          entering={arrive(ZoomIn.duration(180))}
          style={{ minWidth: 20, height: 20, borderRadius: radius.pill, paddingHorizontal: 5, backgroundColor: teamColor.red, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontFamily: font.semibold, fontSize: 12, color: palette.porcelain }}>{unread}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const Dot = ({ color }: { color: string }) => <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />;

/**
 * Name over text while the text fits on one line. When it does not, the two
 * share two smaller lines, and anything longer than that scrolls through once.
 */
function Line({ name, color, text }: { name: string; color: string; text: string }) {
  const [long, setLong] = useState(false);
  if (long) return <LongLine name={name} color={color} text={text} />;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Dot color={color} />
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 11, lineHeight: 14, color: palette.mutedSteel }}>
          {name}
        </Text>
      </View>
      {/* Clipped to one line rather than told to be one: that is what lets it
          report that it needed more. */}
      <View style={{ height: SHORT_LINE, overflow: "hidden" }}>
        <Text
          onTextLayout={(e) => {
            if (e.nativeEvent.lines.length > 1) setLong(true);
          }}
          style={{ position: "absolute", left: 0, right: 0, top: 0, fontFamily: font.regular, fontSize: 15, lineHeight: SHORT_LINE, color: palette.porcelain }}
        >
          {text}
        </Text>
      </View>
    </>
  );
}

function LongLine({ name, color, text }: { name: string; color: string; text: string }) {
  const [lines, setLines] = useState(0);
  const [rested, setRested] = useState(false);
  const offset = useSharedValue(0);
  const hidden = Math.max(0, lines - LONG_LINES) * LONG_LINE;

  useEffect(() => {
    if (hidden === 0) return;
    const slide = { duration: 650, easing: Easing.inOut(Easing.quad) };
    offset.value = withSequence(withDelay(2600, withTiming(-hidden, slide)), withDelay(2700, withTiming(0, slide)));
    // Back at the start, it rests as two lines with an ellipsis.
    const done = setTimeout(() => setRested(true), 6700);
    return () => {
      clearTimeout(done);
      cancelAnimation(offset);
    };
  }, [hidden, offset]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  return (
    <View style={{ height: LONG_LINE * LONG_LINES, overflow: "hidden" }}>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0 }, style]}>
        <Text
          numberOfLines={rested ? LONG_LINES : undefined}
          onTextLayout={(e) => {
            if (!rested) setLines(e.nativeEvent.lines.length);
          }}
          style={{ fontFamily: font.regular, fontSize: 13.5, lineHeight: LONG_LINE, color: palette.porcelain }}
        >
          <Text style={{ color }}>● </Text>
          <Text style={{ fontFamily: font.semibold, color: palette.mutedSteel }}>{name} </Text>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}
