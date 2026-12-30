/**
 * The Customize locker: category tabs (Avatar / Board / Dice), a hero preview of the
 * highlighted item, and a grid of what the player owns. Tapping an item shows it large
 * and puts it in use; "Shop for more" bridges to the store.
 *
 * What is owned and in use comes from lib/useCosmetics, which the Shop shares.
 */

import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { AvatarSwatch } from "./AvatarSwatch";
import { ThemeSwatch } from "./ThemeSwatch";
import { DiceSwatch } from "./DiceSwatch";
import { CosmeticPreview } from "./CosmeticPreview";
import { Button } from "./Button";
import { resolveBoardTheme } from "../render/boardThemes";
import { DICE_SKINS, type DiceSkinId } from "../render/diceSkins";
import { cosmeticItems, ownedItems, type CosmeticCategory } from "../lib/cosmetics";
import { useCosmetics } from "../lib/useCosmetics";
import { useCosmeticsUI } from "../store/cosmeticsUI";
import { isUnlocked } from "../store/entitlementsStore";
import { useNav } from "../store/navStore";
import { font, palette, radius, space } from "../theme";
import { SkeletonBlock, SkeletonGroup, SkeletonLine } from "./Skeleton";
import { LoadFailed } from "./LoadFailed";
import { useT, type StringKey } from "../i18n";

/** Tab labels as catalog KEYS, resolved per render. */
const TABS: { key: CosmeticCategory; label: StringKey }[] = [
  { key: "avatar", label: "shop.avatar" },
  { key: "board", label: "shop.board" },
  { key: "dice", label: "shop.dice" },
];

const COLS = 4;

/**
 * Skeleton geometry per category, matched to the swatch it stands in for —
 * AvatarSwatch's 56pt glyph and no label, ThemeSwatch's 64pt board thumbnail
 * over a label, DiceSwatch's 72pt die over a label. One shape for all three
 * would make the grid jump the moment the catalog landed, which is the one
 * thing a skeleton exists to prevent.
 */
const SWATCH_SKELETON: Record<CosmeticCategory, { thumb: number; rad: number; label: boolean; gap: number }> = {
  avatar: { thumb: 56, rad: radius.md, label: false, gap: 0 },
  board: { thumb: 64, rad: 8, label: true, gap: space.sm },
  dice: { thumb: 72, rad: radius.md, label: true, gap: space.xs },
};

export function CosmeticsBrowser({ bottomInset = 0 }: { bottomInset?: number }) {
  const t = useT();
  const category = useCosmeticsUI((s) => s.category);
  const setCategory = useCosmeticsUI((s) => s.setCategory);
  const push = useNav((s) => s.push);
  const { catalog, view, refresh, equipped, equip } = useCosmetics();
  const { owned, prices } = catalog;
  const boardTheme = resolveBoardTheme(equipped.board);

  const [highlights, setHighlights] = useState<Record<CosmeticCategory, string | null>>({
    avatar: null,
    board: null,
    dice: null,
  });
  // Preview target: the last-tapped item, defaulting to whatever is equipped.
  const equippedId = equipped[category];
  const highlightId = highlights[category] ?? equippedId;

  const onSelect = (id: string) => {
    setHighlights((h) => ({ ...h, [category]: id }));
    equip(category, id);
  };

  const items = ownedItems(category, owned, prices);
  const fillers = (COLS - (items.length % COLS)) % COLS;
  const swatchSkeleton = SWATCH_SKELETON[category];

  const highlightItem = cosmeticItems(category).find((it) => it.id === highlightId);
  const highlightOwned = highlightItem ? isUnlocked(owned, prices, highlightItem.sku) : true;
  const status =
    highlightId === equippedId ? t("shop.equipped") : highlightOwned ? t("shop.inYourCollection") : t("shop.notYetUnlocked");

  return (
    <View style={{ flex: 1, gap: space.lg }}>
      {/* Category tabs — pinned */}
      <View
        style={{
          flexDirection: "row",
          backgroundColor: palette.raisedSlate,
          borderRadius: radius.pill,
          padding: 4,
          borderWidth: 1,
          borderColor: palette.hairline,
        }}
      >
        {TABS.map((tabDef) => {
          const active = tabDef.key === category;
          return (
            <Pressable
              key={tabDef.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(tabDef.key)}
              style={{
                flex: 1,
                paddingVertical: space.sm,
                borderRadius: radius.pill,
                backgroundColor: active ? palette.liftedSlate : "transparent",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontFamily: active ? font.semibold : font.medium,
                  fontSize: 14,
                  color: active ? palette.porcelain : palette.mutedSteel,
                }}
              >
                {t(tabDef.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Hero preview + caption — pinned, so the item you tapped stays in view
          no matter how far down the grid you are. It used to scroll with the
          grid, which meant picking anything past the second row and then
          scrolling back to the top to see what you had picked. */}
      <View style={{ gap: space.sm }}>
        <CosmeticPreview category={category} itemId={highlightId} boardTheme={boardTheme} />
        <View style={{ alignItems: "center", gap: 2 }}>
          {view === "skeleton" ? (
            <SkeletonGroup label={t("shop.loadingItem")} style={{ alignItems: "center", gap: 6 }}>
              <SkeletonLine width={96} size={17} index={0} />
              <SkeletonLine width={64} size={12} index={1} />
            </SkeletonGroup>
          ) : (
            <>
              {/* No textTransform. It was here to title-case the raw avatar
                  ids this caption used to show; avatars have real names now,
                  and iOS implements "capitalize" with -capitalizedString,
                  which lowercases the rest of every word — it would render
                  "Onyx II" as "Onyx Ii". Board and dice labels were already
                  cased correctly, so nothing needed it. */}
              <Text style={{ fontFamily: font.display, fontSize: 17, color: palette.porcelain }}>
                {highlightItem?.label ?? highlightId}
              </Text>
              <Text style={{ fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel }}>{status}</Text>
            </>
          )}
        </View>
      </View>

      {/* Everything below the preview scrolls. */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.lg, paddingBottom: bottomInset }}
        showsVerticalScrollIndicator={false}
      >
      {view === "stalled" ? (
        <LoadFailed
          message={t("shop.collectionLoadFailed")}
          onRetry={() => void refresh()}
        />
      ) : view === "skeleton" ? (
        <SkeletonGroup
          label={t("shop.loadingCollection")}
          style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.lg }}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <View
              key={`sk-${i}`}
              style={{ width: "22%", alignItems: "center", padding: space.xs, gap: swatchSkeleton.gap }}
            >
              <SkeletonBlock
                width={swatchSkeleton.thumb}
                height={swatchSkeleton.thumb}
                rad={swatchSkeleton.rad}
                index={i}
              />
              {swatchSkeleton.label ? (
                <SkeletonLine width={Math.round(swatchSkeleton.thumb * 0.6)} size={12} index={i} />
              ) : null}
            </View>
          ))}
        </SkeletonGroup>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.lg }}>
          {items.map(({ id }) => {
            const tile = { selected: id === highlightId, onSelect: () => onSelect(id) };
            if (category === "avatar") return <AvatarSwatch key={id} id={id} {...tile} />;
            if (category === "board") return <ThemeSwatch key={id} theme={resolveBoardTheme(id)} {...tile} />;
            return <DiceSwatch key={id} skin={DICE_SKINS[id as DiceSkinId]} {...tile} />;
          })}
          {Array.from({ length: fillers }).map((_, i) => (
            <View key={`filler-${i}`} style={{ width: "22%" }} />
          ))}
        </View>
      )}

      <Button label={t("shop.shopForMore")} variant="ghost" onPress={() => push("shop")} />
      </ScrollView>
    </View>
  );
}
