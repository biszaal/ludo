/** One letter of a code on a raised white tile: a friend's code, or a room's. */

import { Text, View } from "react-native";
import { font, palette } from "../theme";

interface LetterTileProps {
  /** Of the face; the under-edge comes on top. */
  width: number;
  height: number;
  rad?: number;
  textSize?: number;
  children: string;
}

export function LetterTile({ width, height, rad = 14, textSize = Math.min(height * 0.48, width * 0.55), children }: LetterTileProps) {
  return (
    <View style={{ borderRadius: rad, backgroundColor: "#97A0B0", paddingBottom: 4 }}>
      <View style={{ width, height, borderRadius: rad, alignItems: "center", justifyContent: "center", backgroundImage: "linear-gradient(#FFFFFF, #E4E9F1)", borderTopWidth: 1.5, borderTopColor: "#FFFFFF" }}>
        <Text allowFontScaling={false} style={{ fontFamily: font.mono, fontSize: textSize, color: palette.feltCharcoal }}>
          {children}
        </Text>
      </View>
    </View>
  );
}
