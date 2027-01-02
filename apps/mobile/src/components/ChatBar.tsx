/**
 * The message bar under the board, and under the table of a waiting room: how a player
 * reads and answers chat without leaving either.
 *
 * It holds the newest message nobody has answered yet, so a text that arrived
 * mid-roll is still there once the move is made. It clears when chat opens or
 * the player replies, and tapping it opens chat ready to type.
 */

import { useEffect, useState } from "react";
import { Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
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
import { HomePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { arrive } from "../lib/arrive";
import { displayPhrase } from "../lib/chatPhrases";
import { useT } from "../i18n";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { font, palette, radius, space } from "../theme";

const SHORT_LINE = 19;
const LONG_LINE = 17;
const LONG_LINES = 2;
/** The bar has one height, so with large letters its two lines grow only a little. */
const useGrown = () => Math.min(1.15, useWindowDimensions().fontScale);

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
  /** With its under-edge. */
  height?: number;
  /** In a waiting room, where there is room for the two speech bubbles. */
  picture?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export function ChatBar({ message, unread, height = 44, picture = false, onPress, style }: ChatBarProps) {
  const t = useT();
  const text = message ? displayPhrase(message.text) : "";
  const edge = picture ? 5 : 4;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={message ? t("chat.unreadA11y", { name: message.name, text }) : t("chat.open")}
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      style={style}
    >
      {({ pressed }) => (
        <Slab
          rad={picture ? 17 : radius.md}
          edge={edge}
          tone="tile"
          pressed={pressed}
          faceStyle={{ height: height - edge, flexDirection: "row", alignItems: "center", gap: 9, paddingLeft: picture ? 8 : space.md, paddingRight: picture ? 14 : space.md }}
        >
          {picture ? <HomePiece name="talk" width={36} /> : null}
          <View style={{ flex: 1, height: "100%", overflow: "hidden" }}>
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
                <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 15, color: "#AEB7C6" }}>
                  {t("chat.messagePlaceholder")}
                </Text>
              )}
            </Animated.View>
          </View>
          {unread > (picture ? 0 : 1) ? (
            <Animated.View
              key={unread}
              entering={arrive(ZoomIn.duration(180))}
              style={{ minWidth: 22, height: 22, borderRadius: radius.pill, paddingHorizontal: 6, backgroundImage: "linear-gradient(#FF6B62, #D93A34)", alignItems: "center", justifyContent: "center" }}
            >
              <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: 12.5, color: "#FFFFFF" }}>
                {unread}
              </Text>
            </Animated.View>
          ) : null}
        </Slab>
      )}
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
  const grown = useGrown();
  if (long) return <LongLine name={name} color={color} text={text} />;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Dot color={color} />
        <Text numberOfLines={1} allowFontScaling={false} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 11 * grown, lineHeight: 14 * grown, color: palette.mutedSteel }}>
          {name}
        </Text>
      </View>
      {/* Clipped to one line rather than told to be one: that is what lets it
          report that it needed more. */}
      <View style={{ height: SHORT_LINE * grown, overflow: "hidden" }}>
        <Text
          allowFontScaling={false}
          onTextLayout={(e) => {
            if (e.nativeEvent.lines.length > 1) setLong(true);
          }}
          style={{ position: "absolute", left: 0, right: 0, top: 0, fontFamily: font.regular, fontSize: 15 * grown, lineHeight: SHORT_LINE * grown, color: palette.porcelain }}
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
  const grown = useGrown();
  const line = LONG_LINE * grown;
  const hidden = Math.max(0, lines - LONG_LINES) * line;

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
    <View style={{ height: line * LONG_LINES, overflow: "hidden" }}>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0 }, style]}>
        <Text
          numberOfLines={rested ? LONG_LINES : undefined}
          allowFontScaling={false}
          onTextLayout={(e) => {
            if (!rested) setLines(e.nativeEvent.lines.length);
          }}
          style={{ fontFamily: font.regular, fontSize: 13.5 * grown, lineHeight: line, color: palette.porcelain }}
        >
          <Text style={{ color }}>● </Text>
          <Text style={{ fontFamily: font.semibold, color: palette.mutedSteel }}>{name} </Text>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}
