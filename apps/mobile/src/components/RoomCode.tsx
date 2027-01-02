/** The code of the room, at the top of the waiting room. Tapping it copies it. */

import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { LetterTile } from "./LetterTile";
import { Slab } from "./Slab";
import { tapLight } from "../lib/haptics";
import { copyCode } from "../lib/invite";
import { playSound } from "../lib/sound";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const EDGE = 6;
/** How long it says that the code was copied. */
const COPIED_MS = 1800;

interface RoomCodeProps {
  /** Null until the room is there. */
  code: string | null;
  /** With its under-edge. */
  height: number;
  slim: boolean;
  scale: number;
}

export function RoomCode({ code, height, slim, scale }: RoomCodeProps) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const letter = slim ? { width: 36 * scale, height: 39 * scale, textSize: 20 * scale } : { width: 40 * scale, height: 44 * scale, textSize: 22 * scale };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={code ? `${t("lobby.copyRoomCode")}, ${[...code].join(" ")}` : t("lobby.roomCode")}
      accessibilityState={{ disabled: !code }}
      disabled={!code}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      onPress={() => {
        if (code) void copyCode(code).then(() => setCopied(true));
      }}
    >
      {({ pressed }) => (
        <Slab rad={20} edge={EDGE} tone="tile" pressed={pressed} faceStyle={{ height: height - EDGE, flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: slim ? 14 : 16, paddingRight: slim ? 12 : 14 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: 16 * scale, color: palette.porcelain }}>
              {t("lobby.roomCode")}
            </Text>
            <Text
              accessibilityLiveRegion="polite"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              maxFontSizeMultiplier={1.2}
              style={{ fontFamily: copied ? font.semibold : font.medium, fontSize: 13 * scale, color: copied ? "#8BE3AE" : palette.mutedSteel }}
            >
              {t(copied ? "common.copied" : "lobby.tapToCopy")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 5 }}>
            {(code ? [...code] : ["", "", "", ""]).map((one, i) => (
              <LetterTile key={i} {...letter} rad={12}>
                {one}
              </LetterTile>
            ))}
          </View>
        </Slab>
      )}
    </Pressable>
  );
}
