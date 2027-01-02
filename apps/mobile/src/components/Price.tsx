/** An amount of coins or gems with its picture, and the two lines a key that costs or pays is written in. */

import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { SquarePiece } from "./HomePiece";
import type { PriceCurrency } from "../lib/cosmetics";
import { formatCompact, formatExact } from "../lib/format";
import { font, palette, shade } from "../theme";
import { plural, t } from "../i18n";

/** "300 coins", in words: for a screen reader, and for a sentence. */
export function inWords(amount: number, currency: PriceCurrency = "coins"): string {
  return currency === "gems" ? plural("gems.count_one", "gems.count_other", amount) : t("coins.count", { count: formatExact(amount) });
}

interface PriceProps {
  amount: number;
  currency?: PriceCurrency;
  size: number;
  color?: string;
  sign?: "" | "+";
  /** 12,500 instead of 12.5K. */
  exact?: boolean;
}

export function Price({ amount, currency = "coins", size, color = palette.porcelain, sign = "", exact = false }: PriceProps) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <SquarePiece name={currency === "gems" ? "gem" : "coin"} size={Math.round(size * 1.1)} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.mono, fontSize: size, color }}>
        {sign}
        {exact ? formatExact(amount) : formatCompact(amount)}
      </Text>
    </View>
  );
}

/** Quieter than the word above it. */
export const KEY_DETAIL = shade(palette.feltCharcoal, 0.35);

/** What a white key does, and under it what that costs or pays. */
export function KeyLines({ title, scale, children }: { title: string; scale: number; children: ReactNode }) {
  return (
    <>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1} style={{ fontFamily: font.display, fontSize: 20 * scale, color: palette.feltCharcoal }}>
        {title}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>{children}</View>
    </>
  );
}
