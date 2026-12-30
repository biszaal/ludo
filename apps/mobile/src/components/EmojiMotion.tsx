/**
 * A reaction emoji, moving. The emoji's sheet slides behind a window one frame
 * wide, on the UI thread, so a busy JS thread cannot make it stutter.
 *
 * With reduced motion (a weak phone, or a player who asked for less) it is the
 * still, and the sheet is never loaded.
 */

import { useEffect, useState } from "react";
import { Image, PixelRatio, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import type { EmojiSpec } from "../lib/emoji";
import { EMOJI_COLUMNS, EMOJI_LOOP_MS, EMOJI_ROWS, frameAt, frameShift } from "../lib/emojiFrames";
import { useFullMotion } from "../lib/useMotion";
import { useT } from "../i18n";

export function EmojiMotion({ emoji, size }: { emoji: EmojiSpec; size: number }) {
  const t = useT();
  const full = useFullMotion();
  // A window that is not a whole number of pixels lets the next frame show as a
  // hairline down one side.
  const cell = PixelRatio.roundToNearestPixel(size);
  const [moving, setMoving] = useState(false);
  const progress = useSharedValue(0);

  // From the sheet's first moment on screen, not from mount: a loop that began
  // while the picture was still loading would open part of the way through.
  useEffect(() => {
    if (!moving) return;
    progress.value = 0;
    // `Never`: whether this may move was decided above, by the game's own setting.
    progress.value = withRepeat(
      withTiming(1, { duration: EMOJI_LOOP_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      -1,
      false,
      undefined,
      ReduceMotion.Never,
    );
    return () => cancelAnimation(progress);
  }, [moving, progress]);

  const sheet = useAnimatedStyle(() => {
    const { x, y } = frameShift(frameAt(progress.value), cell);
    return { transform: [{ translateX: x }, { translateY: y }] };
  });

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t(emoji.label)} style={{ width: cell, height: cell, overflow: "hidden" }}>
      {full ? (
        <Animated.Image
          source={emoji.sheet}
          onLoad={() => setMoving(true)}
          // Android fades pictures in over 300ms unless told not to.
          fadeDuration={0}
          resizeMode="stretch"
          style={[{ position: "absolute", left: 0, top: 0, width: cell * EMOJI_COLUMNS, height: cell * EMOJI_ROWS }, sheet]}
        />
      ) : null}
      {/* Until the sheet is in, and for good if it never comes. */}
      {full && moving ? null : <Image source={emoji.still} fadeDuration={0} style={{ width: cell, height: cell }} />}
    </View>
  );
}
