/**
 * The line under the board, in a box that is as tall when it is empty. The board is
 * centred in the room this leaves, so a taller line would move it: an emoji or a
 * Nepali letter in a name was enough to.
 */

import { Text, View } from "react-native";
import { font, palette, space } from "../theme";

/** Fits the tallest language, Urdu on Android. */
const LINE_BOX = 28;
/** In landscape the line stands in the narrow rail and wraps. */
const RAIL_LINES = 3;

interface StatusLineProps {
  text: string;
  /** What a screen reader says instead. */
  spoken: string;
  /** The first roll: heavier, so it is not missed. */
  loud: boolean;
  /** It is about the player's own next step. */
  bright: boolean;
  /** Tablets draw everything larger. */
  scale: number;
  railed: boolean;
}

export function StatusLine({ text, spoken, loud, bright, scale, railed }: StatusLineProps) {
  const lines = railed ? RAIL_LINES : 1;
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={spoken}
      style={{ height: Math.round(LINE_BOX * scale * lines), marginBottom: space.sm, justifyContent: "center" }}
    >
      {/* No line height: with one set, Android drops the last word of the Hindi, Nepali
          and Bengali lines, and iOS cuts the tops off the letters. */}
      <Text
        numberOfLines={lines}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.2}
        style={{
          fontFamily: loud ? font.semibold : font.medium,
          fontSize: Math.round(16 * scale),
          color: loud || bright ? palette.porcelain : palette.mutedSteel,
          textAlign: "center",
        }}
      >
        {text}
      </Text>
    </View>
  );
}
