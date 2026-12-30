/** One number about a player, on a raised piece. It takes no press. */

import { Text, View } from "react-native";
import { FitPiece } from "./PictureTile";
import { Slab } from "./Slab";
import type { HomePicture } from "../lib/homeArt";
import { font, palette } from "../theme";

interface StatProps {
  picture: HomePicture;
  value: string;
  label: string;
  /** The value is a number, and what the piece is about. */
  large?: boolean;
  scale: number;
  slim: boolean;
}

export function Stat({ picture, value, label, large = false, scale, slim }: StatProps) {
  const art = (slim ? 46 : 56) * scale;
  return (
    <View accessible accessibilityLabel={`${value}, ${label}`} style={{ flex: 1 }}>
      <Slab rad={18} edge={5} tone="tile" style={{ flex: 1 }} faceStyle={{ flex: 1, minHeight: (slim ? 107 : 121) * scale, alignItems: "center", paddingTop: 8 * scale, paddingBottom: 6, paddingHorizontal: 4, gap: 2 }}>
        <View style={{ height: art, alignItems: "center", justifyContent: "center", marginBottom: 2 }}>
          <FitPiece name={picture} box={{ width: art * 1.3, height: art }} />
        </View>
        <Text
          numberOfLines={large || !value.includes(" ") ? 1 : 2}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.3}
          style={{ fontFamily: large ? font.display : font.semibold, fontSize: (large ? 22 : 14.5) * scale, color: palette.porcelain, textAlign: "center" }}
        >
          {value}
        </Text>
        <Text numberOfLines={label.includes(" ") ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel, textAlign: "center" }}>
          {label}
        </Text>
      </Slab>
    </View>
  );
}
