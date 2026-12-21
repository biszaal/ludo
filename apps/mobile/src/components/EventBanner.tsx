/**
 * The event line on Home: the Double Daily Bonus weekend's (0091) or the
 * weekend events' (0098). Which line comes from lib/economy eventBanner and
 * weekendEventBanner, off the server's own read of each event (window, budget,
 * this player's claims), never the phone's clock. It sits in a strip the Home
 * budget reserves (HOME_EVENT_STRIP), so nothing else is pushed off screen.
 */

import { Pressable, Text } from "react-native";
import type { EventBanner as Kind } from "../lib/economy";
import { font, palette, radius, space } from "../theme";
import { useT, type StringKey } from "../i18n";

const GOLD = "#F5C542";
const KEY: Record<Kind, StringKey> = {
  claim: "event.doubleClaim",
  tomorrow: "event.doubleTomorrow",
  thanks: "event.doubleThanks",
  spin: "event.doubleSpin",
  streakClaim: "event.streakClaim",
  streakFinish: "event.streakFinish",
  streakTomorrow: "event.streakTomorrow",
  streakDone: "event.streakDone",
  friendsPlay: "event.friendsPlay",
  friendsTomorrow: "event.friendsTomorrow",
};

/** The lines that ask for a tap now, drawn in gold. */
const ACTION: ReadonlySet<Kind> = new Set<Kind>(["claim", "streakClaim", "streakFinish", "friendsPlay"]);

export function EventBanner({ kind, height, coins = 0, onPress }: { kind: Kind; height: number; coins?: number; onPress: () => void }) {
  const t = useT();
  const text = t(KEY[kind], { coins });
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
        style={{ fontFamily: font.semibold, fontSize: 13, lineHeight: 17, color: ACTION.has(kind) ? GOLD : palette.porcelain, textAlign: "center" }}
      >
        {text}
      </Text>
    </Pressable>
  );
}
