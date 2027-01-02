/** One player on a line: face, name, a few words, and small keys at the end. Tapping the
 *  player opens their window, where there is one; the keys stay outside that, so they never
 *  do both. */

import type { ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { Medal } from "./ItemPicture";
import { Slab } from "./Slab";
import type { Person } from "../lib/usePeople";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** What the name keeps before the keys give up and wrap onto a line of their own: long
 *  words or large text on a small phone. */
const NAME_LEAST = 104;

interface PersonRowProps {
  person: Person;
  /** The face's size. */
  medal: number;
  detail?: string;
  /** A green dot at the face. */
  online?: boolean;
  /** A raised piece: gold for a request that waits for an answer. Without it, a plain line. */
  tone?: "gold" | "tile";
  /** Not there yet: a request nobody has answered. */
  faded?: boolean;
  scale: number;
  onOpen?: () => void;
  children?: ReactNode;
}

export function PersonRow({ person, medal, detail, online = false, tone, faded = false, scale, onOpen, children }: PersonRowProps) {
  const t = useT();
  const { name, flag, avatar } = person;
  const gold = tone === "gold";
  const line: ViewStyle = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", columnGap: 10, rowGap: 4 };
  const inside = (
    <>
      <Pressable
        accessible
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityLabel={detail ? `${name}, ${detail}` : name}
        accessibilityHint={onOpen ? t("friends.seePlayer") : undefined}
        onPress={onOpen}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 11, flexGrow: 1, flexShrink: 1, flexBasis: (medal + 11 + NAME_LEAST) * scale, opacity: pressed && onOpen ? 0.8 : 1 })}
      >
        <View style={{ opacity: faded ? 0.7 : 1 }}>
          <Medal id={avatar} size={Math.round(medal * scale)} online={online} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 16 * scale, color: gold ? "#3A2300" : palette.porcelain }}>
              {name}
            </Text>
            {flag ? (
              <Text accessible={false} maxFontSizeMultiplier={1.4} style={{ fontSize: 14 * scale }}>
                {flag}
              </Text>
            ) : null}
          </View>
          {detail ? (
            <Text numberOfLines={2} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: gold ? "#6B4300" : palette.mutedSteel }}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>{children}</View>
    </>
  );
  if (!tone) return <View style={{ ...line, paddingHorizontal: 4, paddingVertical: 3 }}>{inside}</View>;
  return (
    <Slab rad={18} edge={5} tone={tone} faceStyle={{ ...line, paddingVertical: 7 * scale, paddingHorizontal: 12 }}>
      {inside}
    </Slab>
  );
}
