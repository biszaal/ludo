/**
 * The Double Daily Bonus weekend's line on Home (0091). Which line comes from
 * lib/economy eventBanner, off the server's own read of the event (window,
 * budget, today's claim), never the phone's clock. It sits in a strip the Home
 * budget reserves (HOME_EVENT_STRIP), so nothing else is pushed off screen.
 */

import { Pressable, Text } from "react-native";
import type { EventBanner as Kind } from "../lib/economy";
import { font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

const GOLD = "#F5C542";
const KEY: Record<Kind, string> = {
  claim: "event.doubleClaim",
  tomorrow: "event.doubleTomorrow",
  thanks: "event.doubleThanks",
  spin: "event.doubleSpin",
};

export function EventBanner({ kind, height, onPress }: { kind: Kind; height: number; onPress: () => void }) {
  const t = useT();
  const text = t(KEY[kind] as "event.doubleClaim");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={onPress}
      style={({ pressed }) => ({
        height,
        justifyContent: "center",
        paddingHorizontal: space.md,
        borderRadius: radius.md,
        backgroundColor: "rgba(245,197,66,0.14)",
        borderWidth: 1,
        borderColor: "rgba(245,197,66,0.55)",
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{ fontFamily: font.semibold, fontSize: 13, lineHeight: 17, color: kind === "claim" ? GOLD : palette.porcelain, textAlign: "center" }}
      >
        {text}
      </Text>
    </Pressable>
  );
}
