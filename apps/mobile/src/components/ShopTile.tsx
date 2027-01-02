/**
 * One thing in the shop: its picture, its name, and under that its price, or that it is
 * theirs. Nothing covers the picture. The one in use is blue.
 *
 * Memoized: every board and die carries its own canvas, and a wallet or an ownership
 * write anywhere would draw them all again.
 */

import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { ItemPicture } from "./ItemPicture";
import { ChosenRim, Hop } from "./PictureTile";
import { Price, inWords } from "./Price";
import { Slab } from "./Slab";
import type { CosmeticCategory, CosmeticItem, ItemStatus } from "../lib/cosmetics";
import { font, palette } from "../theme";
import { t as say, useT } from "../i18n";

export const TILE_RAD = 18;
const EDGE = 5;
/** Height, picture and text, in points before the tablet scale: a shop tile, a small one in
 *  Preview, and a small one with room for a name of two lines. */
const SIZES = {
  shop: { height: 158, area: 84, top: 9, avatar: 76, board: 82, dice: 72, price: 14, note: 12.5 },
  small: { height: 94, area: 58, top: 6, avatar: 55, board: 59, dice: 49, price: 12.5, note: 12 },
  named: { height: 104, area: 58, top: 6, avatar: 55, board: 59, dice: 49, price: 12.5, note: 11.5 },
} as const;

/** Their heights, before the tablet scale. */
export const TILE_SMALL = SIZES.small.height;
export const TILE_NAMED = SIZES.named.height;

/** Holds a tile's place until it is drawn. */
export function TilePlace({ width, scale, size = "shop" }: { width: number; scale: number; size?: keyof typeof SIZES }) {
  return <View style={{ width, height: SIZES[size].height * scale, borderRadius: TILE_RAD, backgroundColor: "rgba(40,48,61,0.75)" }} />;
}

interface ShopTileProps {
  category: CosmeticCategory;
  item: CosmeticItem;
  status: ItemStatus | null;
  /** Blue: in use, or being tried on. */
  chosen: boolean;
  width: number;
  scale: number;
  /** Without its name, four in a row. */
  small?: boolean;
  /** Every tile beside it is theirs too: a small one says its name instead. */
  named?: boolean;
  onPress: (item: CosmeticItem) => void;
}

export const ShopTile = memo(function ShopTile({ category, item, status, chosen, width, scale, small = false, named = false, onPress }: ShopTileProps) {
  const t = useT();
  const size = SIZES[!small ? "shop" : named ? "named" : "small"];
  const note = status === "inUse" ? t("shop.inUse") : status === "yours" ? (named ? item.label : t("shop.yours")) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenItem(item, status)}
      accessibilityState={{ selected: chosen }}
      onPress={() => onPress(item)}
      style={{ width }}
    >
      {({ pressed }) => (
        <Slab
          rad={TILE_RAD}
          edge={EDGE}
          tone={chosen ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{ height: size.height * scale - EDGE, alignItems: "center", paddingTop: size.top * scale, paddingHorizontal: 4 }}
        >
          <Hop on={chosen} style={{ height: size.area * scale, alignItems: "center", justifyContent: "center" }}>
            <ItemPicture category={category} id={item.id} size={Math.round(size[category] * scale)} chosen={chosen} />
          </Hop>
          {small ? null : (
            <View style={{ height: 34 * scale, alignSelf: "stretch", justifyContent: "center", paddingHorizontal: 2, marginTop: 2 * scale }}>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.15}
                style={{ fontFamily: font.semibold, fontSize: 13 * scale, color: palette.porcelain, textAlign: "center" }}
              >
                {item.label}
              </Text>
            </View>
          )}
          <View style={{ flex: 1, justifyContent: "center", paddingBottom: 2 * scale }}>
            {note ? (
              <Text
                numberOfLines={named && note.includes(" ") ? 2 : 1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.15}
                style={{ fontFamily: font.semibold, fontSize: size.note * scale, color: chosen ? palette.porcelain : palette.mutedSteel, textAlign: "center" }}
              >
                {note}
              </Text>
            ) : status && typeof status === "object" ? (
              <Price amount={status.price} currency={status.currency} size={size.price * scale} />
            ) : null}
          </View>
          {chosen ? <ChosenRim rad={TILE_RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
});

function spokenItem(item: CosmeticItem, status: ItemStatus | null): string {
  if (status === "inUse") return `${item.label}, ${say("shop.inUse")}`;
  if (status === "yours") return `${item.label}, ${say("shop.yours")}`;
  return status ? `${item.label}, ${inWords(status.price, status.currency)}` : item.label;
}
