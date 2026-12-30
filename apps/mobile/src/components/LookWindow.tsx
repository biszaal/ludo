/**
 * Change your look: the avatars, boards and dice the player has. The one in use stands on
 * top of the window, and tapping another puts that one in use at once. Buying is the
 * shop's; "Shop for more" opens it on the same shelf.
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";
import { DarkKey } from "./DarkKey";
import { ItemPicture } from "./ItemPicture";
import { LoadFailed } from "./LoadFailed";
import { DARK_KEY } from "./PictureWindow";
import { RaisedWindow } from "./RaisedWindow";
import { ShopTile, TILE_RAD, TILE_NAMED, TilePlace } from "./ShopTile";
import { SkeletonBlock, SkeletonGroup } from "./Skeleton";
import { SlideSwitch } from "./SlideSwitch";
import { goToTab } from "./TabDock";
import { cosmeticItems, ownedItems, type CosmeticCategory, type CosmeticItem } from "../lib/cosmetics";
import { windowArt } from "../lib/panel";
import { CARD_MARGIN, CARD_PAD } from "../lib/setupWindow";
import { useCosmetics } from "../lib/useCosmetics";
import { useFilling } from "../lib/useFilling";
import { useLayout } from "../lib/useLayout";
import { useCosmeticsUI } from "../store/cosmeticsUI";
import { useT, type StringKey } from "../i18n";

const PARTS: { key: CosmeticCategory; label: StringKey }[] = [
  { key: "avatar", label: "shop.avatar" },
  { key: "board", label: "shop.board" },
  { key: "dice", label: "shop.dice" },
];
const COLS = 4;
const GAP = 9;
/** What stands on top is taller than in the other windows: it is what the window is about. */
const TALL = 150;

export function LookWindow({ category: first, onClose }: { category: CosmeticCategory; onClose: () => void }) {
  const t = useT();
  const { width, height, maxWidth, scale } = useLayout();
  const { slim, art, inside, gap, padTop, padBottom } = windowArt({ height, scale }, TALL);
  const [category, setCategory] = useState(first);
  const { catalog, view, refresh, equipped, equip } = useCosmetics();
  const inUse = equipped[category];

  const inner = Math.min(width - CARD_MARGIN * 2, maxWidth ?? Infinity) - CARD_PAD * 2;
  const tile = Math.floor((inner - GAP * (COLS - 1)) / COLS);
  const step = TILE_NAMED * scale + GAP;
  // As tall as the fullest of the three, so the window keeps its size from one to the next.
  // Past two or three rows it scrolls, and half a row shows that there is more.
  const owned = (of: CosmeticCategory) => ownedItems(of, catalog.owned, catalog.prices);
  const rows = Math.max(...PARTS.map(({ key }) => Math.ceil(owned(key).length / COLS)), 1);
  const most = slim ? 2 : 3;
  const shelf = Math.round(rows > most ? (most + 0.5) * step : rows * step - GAP + 5);

  const shop = () => {
    useCosmeticsUI.getState().setTab(category);
    onClose();
    goToTab("shop");
  };

  return (
    <RaisedWindow
      title={cosmeticItems(category).find((it) => it.id === inUse)?.label ?? ""}
      onClose={onClose}
      scale={scale}
      gap={gap}
      padTop={padTop}
      padBottom={padBottom}
      art={{ node: <ItemPicture category={category} id={inUse} size={art} />, height: art, inside }}
      footer={<DarkKey label={t("shop.shopForMore")} height={DARK_KEY * scale} scale={scale} onPress={shop} />}
    >
      <SlideSwitch options={PARTS.map(({ key, label }) => ({ key, label: t(label) }))} chosen={category} width={inner} scale={scale} onChoose={setCategory} />
      {view === "stalled" ? (
        <LoadFailed message={t("shop.collectionLoadFailed")} onRetry={() => void refresh()} />
      ) : view === "content" ? (
        <Shelf key={category} category={category} items={owned(category)} inUse={inUse} tile={tile} step={step} height={shelf} scale={scale} onWear={equip} />
      ) : (
        <View style={{ height: step * 2 - GAP }}>
          {view === "skeleton" ? (
            <SkeletonGroup label={t("shop.loadingCollection")} style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
              {Array.from({ length: COLS * 2 }, (_, i) => (
                <SkeletonBlock key={i} width={tile} height={TILE_NAMED * scale} rad={TILE_RAD} index={i} />
              ))}
            </SkeletonGroup>
          ) : null}
        </View>
      )}
    </RaisedWindow>
  );
}

interface ShelfProps {
  category: CosmeticCategory;
  items: CosmeticItem[];
  inUse: string;
  tile: number;
  /** From one row to the next. */
  step: number;
  height: number;
  scale: number;
  onWear: (category: CosmeticCategory, id: string) => void;
}

/** Keyed by its part, and opened where the one in use is. */
function Shelf({ category, items, inUse, tile, step, height, scale, onWear }: ShelfProps) {
  const list = useRef<ScrollViewInstance>(null);
  const [row] = useState(() => Math.floor(Math.max(0, items.findIndex((it) => it.id === inUse)) / COLS));
  const drawn = useFilling(items.length, Math.max(0, row - 1) * COLS, COLS * 3, COLS);
  useLayoutEffect(() => {
    if (row > 1) list.current?.scrollTo({ y: (row - 1) * step, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const wear = useCallback((item: CosmeticItem) => onWear(category, item.id), [onWear, category]);
  return (
    <ScrollView
      ref={list}
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      style={{ height, flexGrow: 0 }}
      contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingBottom: 5 }}
    >
      {items.map((item, i) =>
        drawn(i) ? (
          <ShopTile key={item.id} category={category} item={item} status={item.id === inUse ? "inUse" : "yours"} chosen={item.id === inUse} width={tile} scale={scale} small named onPress={wear} />
        ) : (
          <TilePlace key={item.id} width={tile} scale={scale} size="named" />
        ),
      )}
    </ScrollView>
  );
}
