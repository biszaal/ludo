/** The small pieces the windows that start a game are written with. */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { SquarePiece } from "./HomePiece";
import { Slab } from "./Slab";
import type { SetupFit } from "../lib/setupWindow";
import { font, palette } from "../theme";

/** Red that can be read on the window's dark face. */
export const PROBLEM = "#FF8E84";

/** A question and its choices. */
export function Choice({ fit, label, children }: { fit: SetupFit; label: string; children: ReactNode }) {
  return (
    <View style={{ gap: fit.under }}>
      <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 14 * fit.scale, color: "#C3CBD8", paddingLeft: 4 }}>
        {label}
      </Text>
      {children}
    </View>
  );
}

/** Its tiles, side by side. */
export function TileRow({ fit, children }: { fit: SetupFit; children: ReactNode }) {
  return <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: fit.gap }}>{children}</View>;
}

/** A quiet line under them. */
export function Note({ fit, children, coin = false, problem = false, center = false }: { fit: SetupFit; children: string; coin?: boolean; problem?: boolean; center?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 }}>
      {coin ? <SquarePiece name="coin" size={15 * fit.scale} /> : null}
      <Text
        accessibilityLiveRegion={problem ? "polite" : "none"}
        style={{ flex: 1, fontFamily: font.medium, fontSize: 12.5 * fit.scale, color: problem ? PROBLEM : palette.mutedSteel, textAlign: center ? "center" : "auto" }}
      >
        {children}
      </Text>
    </View>
  );
}

/** A dark key for the second thing a window can do. */
export function PlainKey({ fit, label, onPress }: { fit: SetupFit; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      {({ pressed }) => (
        <Slab rad={18} edge={6} tone="tile" pressed={pressed} faceStyle={{ height: fit.plain - 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: 17 * fit.scale, color: palette.porcelain }}>
            {label}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}
