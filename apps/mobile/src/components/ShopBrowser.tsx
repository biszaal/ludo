/**
 * The Shop below its header: four tabs with pictures, how many of the items are the
 * player's, and the items as tiles. Tapping something owned puts it in use; anything
 * else opens the window that sells it. Preview shows the player's own set on a table.
 *
 * What is owned, worn and for sale comes from lib/useCosmetics.
 */

import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { BuyWindow } from "./BuyWindow";
import { GemsSection } from "./GemsSection";
import { BoardScene } from "./HeroDiorama";
import { ItemPicture } from "./ItemPicture";
import { LoadFailed } from "./LoadFailed";
import { PAGE_SIDE } from "./PageHead";
import { ChosenRim } from "./PictureTile";
import { PreviewTable, type Tried } from "./PreviewTable";
import { ShopTile, TILE_RAD, TilePlace } from "./ShopTile";
import { SkeletonBlock, SkeletonGroup } from "./Skeleton";
import { SquarePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { itemStatus, sellableItems, type CosmeticCategory, type CosmeticItem, type PriceCurrency } from "../lib/cosmetics";
import { heroLayout } from "../lib/homeArt";
import { SCENE } from "../lib/tableScene";
import { useCosmetics, type Cosmetics, type Equipped } from "../lib/useCosmetics";
import { useFilling } from "../lib/useFilling";
import { useLayout } from "../lib/useLayout";
import { resolveBoardTheme } from "../render/boardThemes";
import { useCosmeticsUI, type ShopTab } from "../store/cosmeticsUI";
import { isUnlocked } from "../store/entitlementsStore";
import { font, palette } from "../theme";
import { useT, type StringKey } from "../i18n";

const GAP = 10;
const COLS = 3;
/** Shorter screens than this get slimmer tabs. */
const SHORT = 700;

const TABS: { key: ShopTab; label: StringKey }[] = [
  { key: "avatar", label: "shop.avatars" },
  { key: "board", label: "shop.boards" },
  { key: "dice", label: "shop.dice" },
  { key: "gems", label: "gems.title" },
];

export function ShopBrowser({ bottomInset, onGetCoins }: { bottomInset: number; onGetCoins: () => void }) {
  const t = useT();
  const { width, height, maxWidth, scale } = useLayout();
  const tab = useCosmeticsUI((s) => s.tab);
  const setTab = useCosmeticsUI((s) => s.setTab);
  const shop = useCosmetics();
  const slim = height < SHORT;
  const across = Math.min(width, maxWidth ?? width) - PAGE_SIDE * 2;
  const tile = Math.floor((across - GAP * (COLS - 1)) / COLS);

  /** What the buy window is selling. */
  const [picked, setPicked] = useState<Tried | null>(null);
  /** What Preview opened on: the tab, and the item if it came from the buy window. */
  const [preview, setPreview] = useState<ComponentProps<typeof PreviewTable>["start"] | null>(null);
  /** The buy window and Preview share it, so going from one to the other keeps the choice. */
  const [withSet, setWithSet] = useState(false);
  const pick = useCallback((category: CosmeticCategory, item: CosmeticItem) => {
    setWithSet(false);
    setPicked({ category, item });
  }, []);
  const getMoney = (currency: PriceCurrency) => {
    if (currency === "coins") return onGetCoins();
    // Straight to where gems come from, as the gem pill does.
    setTab("gems");
  };
  // Wherever that was asked for: the Get coins window goes there too, from over these two.
  useEffect(() => {
    if (tab !== "gems") return;
    setPicked(null);
    setPreview(null);
  }, [tab]);

  const bought = (it: Tried) => {
    setWithSet(false);
    setPicked((now) => (now?.item.id === it.item.id && now.category === it.category ? null : now));
  };
  const openPreview = useCallback((category: CosmeticCategory) => {
    setWithSet(false);
    setPreview({ category, item: null });
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 8, marginHorizontal: PAGE_SIDE, marginBottom: 10 }}>
        {TABS.map(({ key, label }) => (
          <TabKey key={key} label={t(label)} chosen={key === tab} height={(slim ? 58 : 68) * scale} scale={scale} onPress={() => setTab(key)}>
            <TabPicture tab={key} equipped={shop.equipped} size={(slim ? 30 : 36) * scale} />
          </TabKey>
        ))}
      </View>
      {tab === "gems" ? (
        <ShopScroll key="gems" bottomInset={bottomInset}>
          <GemsSection />
        </ShopScroll>
      ) : (
        <Shelf key={tab} category={tab} shop={shop} tile={tile} scale={scale} slim={slim} bottomInset={bottomInset} onPick={pick} onPreview={openPreview} />
      )}
      {picked ? (
        <BuyWindow {...picked} shop={shop} withSet={withSet} onWithSet={setWithSet} onClose={() => setPicked(null)} onBought={() => bought(picked)} onPreview={() => setPreview(picked)} onGet={getMoney} />
      ) : null}
      {preview ? (
        <PreviewTable
          shop={shop}
          start={preview}
          withSet={withSet}
          onWithSet={setWithSet}
          onTry={(category, item) => {
            // Closing Preview goes back to the buy window only while it still sells what is on the table.
            setWithSet(false);
            setPicked((now) => (now?.item.id === item.id && now.category === category ? now : null));
          }}
          onBought={bought}
          onGet={getMoney}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </View>
  );
}

function ShopScroll({ bottomInset, children }: { bottomInset: number; children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: PAGE_SIDE, paddingTop: 4, paddingBottom: bottomInset }} showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );
}

interface ShelfProps {
  category: CosmeticCategory;
  shop: Cosmetics;
  tile: number;
  scale: number;
  slim: boolean;
  bottomInset: number;
  /** Something not theirs yet was tapped. */
  onPick: (category: CosmeticCategory, item: CosmeticItem) => void;
  /** See their own set on the table. */
  onPreview: (category: CosmeticCategory) => void;
}

/** One tab of avatars, boards or dice. Keyed by its tab, so it opens at its top. */
function Shelf({ category, shop, tile, scale, slim, bottomInset, onPick, onPreview }: ShelfProps) {
  const t = useT();
  const { catalog, equipped, equip, view, refresh } = shop;
  const { owned, prices } = catalog;
  const inUse = equipped[category];

  const items = useMemo(
    () => sellableItems(category, owned, prices).map((item) => ({ item, status: itemStatus(item, inUse, catalog) })),
    [category, owned, prices, inUse, catalog],
  );
  const drawn = useFilling(items.length, 0, COLS * 2, COLS * 2);
  const mine = items.filter(({ item }) => isUnlocked(owned, prices, item.sku)).length;

  const onPress = useCallback(
    (item: CosmeticItem) => {
      if (isUnlocked(owned, prices, item.sku)) equip(category, item.id);
      else onPick(category, item);
    },
    [category, owned, prices, equip, onPick],
  );

  if (view === "stalled") {
    return (
      <ShopScroll bottomInset={bottomInset}>
        <LoadFailed message={t("shop.loadFailedLong")} onRetry={() => void refresh()} />
      </ShopScroll>
    );
  }
  const loading = view === "skeleton";
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: (slim ? 36 : 40) * scale, marginLeft: PAGE_SIDE + 4, marginRight: PAGE_SIDE, marginBottom: slim ? 6 : 8 }}>
        <Text maxFontSizeMultiplier={1.3} style={{ flex: 1, fontFamily: font.medium, fontSize: 14 * scale, color: "#C3CBD8" }}>
          {loading ? "" : t("shop.count", { owned: mine, total: items.length })}
        </Text>
        {loading ? null : <SetKey equipped={equipped} height={(slim ? 36 : 40) * scale} scale={scale} onPress={() => onPreview(category)} />}
      </View>
      <ShopScroll bottomInset={bottomInset}>
        {loading ? (
          <SkeletonGroup label={t("shop.loadingShop")} style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
            {Array.from({ length: 9 }, (_, i) => (
              <SkeletonBlock key={i} width={tile} height={158 * scale} rad={TILE_RAD} index={i} />
            ))}
          </SkeletonGroup>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
            {items.map(({ item, status }, i) =>
              drawn(i) ? (
                <ShopTile key={item.id} category={category} item={item} status={status} chosen={status === "inUse"} width={tile} scale={scale} onPress={onPress} />
              ) : (
                <TilePlace key={item.id} width={tile} scale={scale} />
              ),
            )}
          </View>
        )}
      </ShopScroll>
    </>
  );
}

/** Opens Preview, and wears a small picture of what it shows. */
function SetKey({ equipped, height, scale, onPress }: { equipped: Equipped; height: number; scale: number; onPress: () => void }) {
  const t = useT();
  const edge = 4;
  const w = Math.round(46 * scale);
  const h = Math.round((w * SCENE.table) / SCENE.width);
  const layout = useMemo(() => heroLayout(w, h, false), [w, h]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("shop.preview")} hitSlop={6} onPress={onPress}>
      {({ pressed }) => (
        <Slab rad={13} edge={edge} tone="tile" pressed={pressed} faceStyle={{ height: height - edge, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 8, paddingRight: 14 }}>
          <View collapsable={false} pointerEvents="none" style={{ width: w, height: h }}>
            <BoardScene theme={resolveBoardTheme(equipped.board)} width={w} height={h} layout={layout} />
            <View style={{ position: "absolute", right: -3, bottom: -1 }}>
              <ItemPicture category="dice" id={equipped.dice} size={Math.round(19 * scale)} />
            </View>
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold, fontSize: 15 * scale, color: palette.porcelain }}>
            {t("shop.preview")}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}

interface TabKeyProps {
  label: string;
  chosen: boolean;
  height: number;
  scale: number;
  onPress: () => void;
  children: ReactNode;
}

function TabKey({ label, chosen, height, scale, onPress, children }: TabKeyProps) {
  const edge = 5;
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: chosen }} onPress={onPress} style={{ flex: 1 }}>
      {({ pressed }) => (
        <Slab
          rad={TILE_RAD}
          edge={edge}
          tone={chosen ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{ height: height - edge, alignItems: "center", justifyContent: "space-evenly", paddingVertical: 2, paddingHorizontal: 3 }}
        >
          {children}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={1.15}
            style={{ fontFamily: font.semibold, fontSize: 12.5 * scale, color: palette.porcelain }}
          >
            {label}
          </Text>
          {chosen ? <ChosenRim rad={TILE_RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
}

/** What the player uses now, or a gem. */
function TabPicture({ tab, equipped, size }: { tab: ShopTab; equipped: Equipped; size: number }) {
  const box = Math.round(size);
  return (
    <View style={{ width: box, height: box, alignItems: "center", justifyContent: "center" }}>
      {tab === "gems" ? <SquarePiece name="gem" size={box} /> : <ItemPicture category={tab} id={equipped[tab]} size={tab === "board" ? box - 2 : box} />}
    </View>
  );
}
