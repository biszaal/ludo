/**
 * A selectable board-skin tile: live BoardSurface thumbnail + label. Selection
 * ring is Porcelain (neutral).
 *
 * There used to be a dice chip beside the label. It always showed the default
 * die (a die belongs to its owner, not to the board), so it said nothing about
 * the board, and it took a third of the label's width: names like "Carbon
 * Monocoque" broke mid-word. The name now has the tile's full width, on up to
 * two lines, and shrinks a little rather than split a word.
 */

import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { Canvas } from "@shopify/react-native-skia";
import { BoardSurface, plateRadius } from "./Board";
import { PriceTag, type PriceCurrency } from "./PriceTag";
import type { BoardTheme } from "../render/boardThemes";
import { font, palette, radius, space } from "../theme";

// Fits the ~72px cell that a 4-up ("22%") grid yields on a 375pt screen —
// the board thumbnail has no internal padding, so it runs a touch smaller than
// the dice swatch's 72 to leave room for the tile's own padding + ring.
const THUMB = 64;

interface ThemeSwatchProps {
  theme: BoardTheme;
  selected: boolean;
  /** Coins to unlock; 0 (or owned) means selectable. */
  price?: number;
  /** Which wallet the price charges (display only). */
  currency?: PriceCurrency;
  locked?: boolean;
  onSelect: () => void;
}

/**
 * Memoized: the shop renders these in an unvirtualized ScrollView, so all of
 * them stay mounted, and every one carries its own Skia canvas. A store write
 * anywhere (a wallet refresh, an entitlement landing) re-rendered the lot.
 */
export const ThemeSwatch = memo(function ThemeSwatch({ theme, selected, price = 0, currency = "coins", locked = false, onSelect }: ThemeSwatchProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={locked ? `${theme.label} board, locked, ${price} ${currency}` : `${theme.label} board`}
      onPress={onSelect}
      style={({ pressed }) => ({
        width: "22%",
        alignItems: "center",
        gap: space.sm,
        padding: space.xs,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: selected ? palette.porcelain : "transparent",
        backgroundColor: selected ? palette.raisedSlate : "transparent",
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <View style={{ width: THUMB, height: THUMB, borderRadius: plateRadius(THUMB), overflow: "hidden" }}>
        <Canvas style={{ width: THUMB, height: THUMB }}>
          <BoardSurface size={THUMB} theme={theme} />
        </Canvas>
        {/* Dim the preview but never hide it — seeing what you'd get is the
            whole reason to want it. */}
        {locked ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(20,23,28,0.45)",
            }}
          >
            <PriceTag price={price} currency={currency} />
          </View>
        ) : null}
      </View>
      {/* 12pt like the dice tiles' names. Two lines fit every board name on a
          360pt-wide phone or larger; a long word shrinks the name (to 11pt at
          worst there) instead of breaking across lines. */}
      <Text
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{
          alignSelf: "stretch",
          textAlign: "center",
          fontFamily: font.medium,
          fontSize: 12,
          lineHeight: 15,
          color: selected ? palette.porcelain : palette.mutedSteel,
        }}
      >
        {theme.label}
      </Text>
    </Pressable>
  );
});
