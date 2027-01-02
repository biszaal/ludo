/**
 * Buying an avatar, a board or a die: the item stands on the card's top edge, and the
 * card says what the player has and what will be left. A board or a die can bring its
 * other half along, at the price of the set.
 *
 * With too little money the key goes to where the money comes from, and the switch stays,
 * so the price of the set can still be seen.
 */

import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Canvas, Circle, Path } from "@shopify/react-native-skia";
import { ItemPicture } from "./ItemPicture";
import { KEY_DETAIL, KeyLines, Price } from "./Price";
import { RaisedWindow } from "./RaisedWindow";
import { SetSwitch } from "./SetSwitch";
import { PROBLEM } from "./SetupParts";
import { Slab } from "./Slab";
import { WhiteKey } from "./WhiteKey";
import { formatCompact as compact } from "../lib/format";
import { quote, type CosmeticCategory, type CosmeticItem, type PriceCurrency, type Quote } from "../lib/cosmetics";
import type { Cosmetics } from "../lib/useCosmetics";
import { useLayout } from "../lib/useLayout";
import { font, palette } from "../theme";
import { useT, type StringKey } from "../i18n";

const KIND: Record<CosmeticCategory, StringKey> = { avatar: "shop.avatar", board: "shop.board", dice: "shop.die" };
/** The item, across: on most phones, and on short ones. */
const HERO: Record<CosmeticCategory, [number, number]> = { avatar: [150, 120], board: [186, 140], dice: [146, 118] };
/** The share of it that stands above the card. */
const ABOVE = 0.56;
/** Shorter screens than this get the smaller one. */
const SHORT = 700;

interface BuyWindowProps {
  category: CosmeticCategory;
  item: CosmeticItem;
  shop: Cosmetics;
  /** The other half of the set comes along. */
  withSet: boolean;
  onWithSet: (on: boolean) => void;
  onClose: () => void;
  /** It is theirs now. */
  onBought: () => void;
  /** See it on the table. */
  onPreview: () => void;
  /** Not enough: to where coins or gems come from. */
  onGet: (currency: PriceCurrency) => void;
}

export function BuyWindow({ category, item, shop, withSet, onWithSet, onClose, onBought, onPreview, onGet }: BuyWindowProps) {
  const t = useT();
  const { height, scale } = useLayout();
  const [problem, setProblem] = useState<string | null>(null);
  const slim = height < SHORT;
  const q = quote(category, item, withSet, shop.catalog, shop.funds);
  const busy = shop.buying;
  const hero = Math.round(HERO[category][slim ? 1 : 0] * scale);
  const inside = Math.round(hero * (1 - ABOVE));
  const gap = (slim ? 8 : 10) * scale;
  const keyHeight = (slim ? 58 : 66) * scale;

  const unlock = async () => {
    setProblem(null);
    const wrong = await shop.buy(category, item, q.both);
    if (wrong) setProblem(wrong);
    else onBought();
  };

  return (
    <RaisedWindow
      title={item.label}
      subtitle={q.both ? t("shop.setKind") : t(KIND[category])}
      onClose={onClose}
      scale={scale}
      gap={gap}
      padTop={inside + 18 * scale}
      padBottom={(slim ? 12 : 16) * scale}
      art={{ node: <Hero category={category} item={item} size={hero} mate={q.both} />, height: hero, inside }}
      footer={
        <View style={{ gap }}>
          {problem ? (
            <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: PROBLEM, textAlign: "center" }}>
              {problem}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 9 }}>
            <PreviewKey height={keyHeight} scale={scale} onPress={onPreview} />
            <View style={{ flex: 1 }}>
              <MoneyKey quote={q} busy={busy} height={keyHeight} scale={scale} onUnlock={() => void unlock()} onGet={() => onGet(q.currency)} />
            </View>
          </View>
          <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel, textAlign: "center", marginHorizontal: 6 }}>
            {t("shop.onlyLooks")}
          </Text>
        </View>
      }
    >
      {q.set ? <SetSwitch set={q.set} currency={q.currency} on={q.both} scale={scale} height={60 * scale} disabled={busy} onChange={onWithSet} /> : null}
      <View style={{ borderRadius: 16, backgroundColor: "#11151B", borderTopWidth: 1.5, borderTopColor: "#080A0E", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)", paddingHorizontal: 14, paddingVertical: 3 }}>
        <Row label={t("shop.youHave")} scale={scale}>
          <Price amount={q.have} currency={q.currency} size={14.5 * scale} exact />
        </Row>
        <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.08)" }} />
        {q.left >= 0 ? (
          <Row label={t("shop.afterThis")} scale={scale}>
            <Price amount={q.left} currency={q.currency} size={14.5 * scale} exact />
          </Row>
        ) : (
          <Row label={t("shop.youNeed")} scale={scale}>
            <Price amount={-q.left} currency={q.currency} size={14.5 * scale} sign="+" exact />
          </Row>
        )}
      </View>
    </RaisedWindow>
  );
}

/** Unlock, or, with too little, the way to more. Preview has the same one. */
export function MoneyKey({ quote: q, busy, height, scale, leaves = false, onUnlock, onGet }: { quote: Quote; busy: boolean; height: number; scale: number; leaves?: boolean; onUnlock: () => void; onGet: () => void }) {
  const t = useT();
  const enough = q.left >= 0;
  const title = !enough ? t(q.currency === "gems" ? "gems.getGems" : "coins.getCoins") : busy ? t("shop.unlocking") : t("shop.unlock");
  const size = (leaves ? 13 : 14.5) * scale;
  const cost = <Price amount={q.price} currency={q.currency} size={size} color={KEY_DETAIL} exact={!leaves} />;
  const detail = (words: string) => (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1, fontFamily: font.medium, fontSize: size, color: KEY_DETAIL }}>
      {words}
    </Text>
  );
  return (
    <WhiteKey height={height} label={title} working={busy} onPress={enough ? onUnlock : onGet}>
      <KeyLines title={title} scale={scale}>
        {enough ? null : detail(t("shop.itCosts"))}
        {cost}
        {leaves ? detail(enough ? t("shop.leaves", { n: compact(q.left) }) : t("shop.youHaveN", { n: compact(q.have) })) : null}
      </KeyLines>
    </WhiteKey>
  );
}

/** What is for sale, tilted a little, with its other half beside it when that comes along. */
function Hero({ category, item, size, mate }: { category: CosmeticCategory; item: CosmeticItem; size: number; mate: boolean }) {
  const board = category === "board";
  const shift = mate ? -size * (board ? 0.1 : 0.24) : 0;
  const other = Math.round(size * (board ? 0.5 : 0.72));
  const beside = mate ? (
    <View style={{ position: "absolute", right: -size * (board ? 0.24 : 0.56), bottom: board ? -6 : -4, transform: board ? undefined : [{ rotate: "5deg" }] }}>
      <ItemPicture category={board ? "dice" : "board"} id={item.id} size={other} />
    </View>
  ) : null;
  return (
    <View style={{ width: size, height: size, transform: [{ translateX: shift }] }}>
      {/* The board goes behind the die, whichever of them is being bought. */}
      {board ? null : beside}
      <View style={board ? { transform: [{ rotate: "-4deg" }] } : null}>
        <ItemPicture category={category} id={item.id} size={size} />
      </View>
      {board ? beside : null}
    </View>
  );
}

function Row({ label, scale, children }: { label: string; scale: number; children: ReactNode }) {
  return (
    <View accessible style={{ minHeight: 38 * scale, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flexShrink: 1, fontFamily: font.medium, fontSize: 14.5 * scale, color: "#C3CBD8" }}>
        {label}
      </Text>
      {children}
    </View>
  );
}

function PreviewKey({ height, scale, onPress }: { height: number; scale: number; onPress: () => void }) {
  const t = useT();
  const edge = 6;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("shop.preview")} onPress={onPress} style={{ width: 96 * scale }}>
      {({ pressed }) => (
        <Slab rad={20} edge={edge} tone="tile" pressed={pressed} faceStyle={{ height: height - edge, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 5 }}>
          <Eye size={24 * scale} />
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold, fontSize: 13.5 * scale, color: palette.porcelain }}>
            {t("shop.preview")}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}

function Eye({ size }: { size: number }) {
  const u = size / 24;
  const line = { color: palette.porcelain, style: "stroke", strokeWidth: 2.2 * u } as const;
  return (
    <Canvas style={{ width: size, height: size }}>
      <Path
        path={`M ${2.5 * u} ${12 * u} C ${2.5 * u} ${12 * u} ${6 * u} ${5.5 * u} ${12 * u} ${5.5 * u} C ${18 * u} ${5.5 * u} ${21.5 * u} ${12 * u} ${21.5 * u} ${12 * u} C ${21.5 * u} ${12 * u} ${18 * u} ${18.5 * u} ${12 * u} ${18.5 * u} C ${6 * u} ${18.5 * u} ${2.5 * u} ${12 * u} ${2.5 * u} ${12 * u} Z`}
        {...line}
        strokeJoin="round"
      />
      <Circle cx={12 * u} cy={12 * u} r={3 * u} {...line} />
    </Canvas>
  );
}
