/**
 * Asking another player at the table to be friends: a plus on the edge of their face, or a
 * key at the end of their row. It turns into a tick once they have been asked, and it is not
 * there at all for a friend.
 */

import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { PlusGlyph } from "./SmallKey";
import { Slab } from "./Slab";
import { Tick } from "./Tick";
import type { FriendAsk } from "../lib/friendship";
import { tapLight } from "../lib/haptics";
import { playSound } from "../lib/sound";
import { useT } from "../i18n";

interface AskProps {
  state: FriendAsk;
  /** Who it is, for a screen reader. */
  name: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

function useAsk({ state, name, onPress }: AskProps) {
  const t = useT();
  const asked = state === "asked";
  return {
    accessibilityRole: "button",
    accessibilityLabel: `${t(asked ? "friends.requested" : "friends.addFriendShort")}, ${name}`,
    accessibilityState: { disabled: asked },
    disabled: asked,
    onPress,
    onPressIn: () => {
      playSound("tap");
      tapLight();
    },
  } as const;
}

/** On the edge of a face. */
export function FriendBadge({ size, ...ask }: AskProps & { size: number }) {
  const asked = ask.state === "asked";
  return (
    <Pressable {...useAsk(ask)} hitSlop={10} style={ask.style}>
      {({ pressed }) => (
        <View style={{ borderRadius: 99, backgroundColor: asked ? "#10141B" : "#97A0B0", paddingBottom: pressed ? 0.5 : 2.5, marginTop: pressed ? 2 : 0, boxShadow: "0 3px 7px rgba(0,3,14,0.5)" }}>
          <View style={{ width: size, height: size, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundImage: asked ? "linear-gradient(#4B566B, #343D4C)" : "linear-gradient(#FFFFFF, #E4E9F1)" }}>
            {asked ? <Tick size={size * 0.5} color="#C3CBD8" /> : <PlusGlyph size={size * 0.46} />}
          </View>
        </View>
      )}
    </Pressable>
  );
}

/** At the end of a row. */
export function FriendKey({ scale, ...ask }: AskProps & { scale: number }) {
  return (
    <Pressable {...useAsk(ask)} hitSlop={8} style={ask.style}>
      {({ pressed }) => (
        <Slab rad={12} edge={4} tone="tile" pressed={pressed} faceStyle={{ width: 36 * scale, height: 30 * scale, alignItems: "center", justifyContent: "center" }}>
          {ask.state === "asked" ? <Tick size={14 * scale} color="#C3CBD8" /> : <PlusGlyph size={13 * scale} color="#8BE3AE" />}
        </Slab>
      )}
    </Pressable>
  );
}
