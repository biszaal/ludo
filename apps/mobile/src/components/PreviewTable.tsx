/**
 * Preview: the player's own board, die and avatar together on the table, over the whole
 * screen. Tapping anything puts it on the table; what is not theirs is only tried on,
 * and can be unlocked at the bottom. Closing forgets it.
 *
 * What is looked at comes forward and the other two stand back. Each piece is drawn
 * once, at its largest, and then only moved and made smaller.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import Animated, { Easing, FadeInDown, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { MoneyKey } from "./BuyWindow";
import { ContentColumn } from "./ContentColumn";
import { Dice } from "./Dice";
import { BoardScene } from "./HeroDiorama";
import { ItemPicture } from "./ItemPicture";
import { SetSwitch } from "./SetSwitch";
import { PROBLEM } from "./SetupParts";
import { CloseGlyph, usePresented } from "./Sheet";
import { ShopTile, TilePlace } from "./ShopTile";
import { Slab } from "./Slab";
import { TableBackground } from "./TableBackground";
import { cosmeticItems, itemStatus, quote, sellableItems, type CosmeticCategory, type CosmeticItem, type PriceCurrency } from "../lib/cosmetics";
import { heroLayout } from "../lib/homeArt";
import { DICE_LANDING_MS, DICE_SETTLE_MS } from "../lib/moveTiming";
import { AVATAR_MOST, DIE_MOST, SCENE, tableScene, type Place } from "../lib/tableScene";
import type { Cosmetics, Equipped } from "../lib/useCosmetics";
import { useFilling } from "../lib/useFilling";
import { useLayout } from "../lib/useLayout";
import { useEffectsTier } from "../lib/useMotion";
import { resolveBoardTheme } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { isUnlocked } from "../store/entitlementsStore";
import { font, palette } from "../theme";
import { useT, type StringKey } from "../i18n";

const SIDE = 16;
const COLS = 4;
const GAP = 8;
const TILE = 94;
/** Shorter screens than this get a smaller table. */
const SHORT = 700;
/** The last tiles fade into the table above the key: its own colours that far down. */
const FELT_FADE = "linear-gradient(rgba(22,28,42,0), #161C2A 24px, #14171C)";

const PARTS: { key: CosmeticCategory; label: StringKey }[] = [
  { key: "avatar", label: "shop.avatars" },
  { key: "board", label: "shop.boards" },
  { key: "dice", label: "shop.dice" },
];

export interface Tried {
  category: CosmeticCategory;
  item: CosmeticItem;
}

interface PreviewTableProps {
  shop: Cosmetics;
  /** The part it opens on, and what is tried on there, if anything. */
  start: { category: CosmeticCategory; item: CosmeticItem | null };
  /** The other half of the set comes along. */
  withSet: boolean;
  onWithSet: (on: boolean) => void;
  /** Something else was tapped. */
  onTry: (category: CosmeticCategory, item: CosmeticItem) => void;
  onBought: (tried: Tried) => void;
  onGet: (currency: PriceCurrency) => void;
  onClose: () => void;
}

export function PreviewTable({ shop, start, withSet, onWithSet, onTry, onBought, onGet, onClose }: PreviewTableProps) {
  const t = useT();
  const { width, height, maxWidth, insets, scale } = useLayout();
  const { catalog, equipped, equip, buying } = shop;
  const { owned, prices } = catalog;
  const slim = height < SHORT;
  const across = Math.min(width, maxWidth ?? width);

  const [part, setPart] = useState(start.category);
  const [tried, setTried] = useState<Tried | null>(start.item ? { category: start.category, item: start.item } : null);
  /** Until something is tapped their own set stands as a whole, with nothing brought forward. */
  const [near, setNear] = useState(start.item !== null);
  const [problem, setProblem] = useState<string | null>(null);

  const q = tried ? quote(tried.category, tried.item, withSet, catalog, shop.funds) : null;
  const shown: Equipped = { ...equipped };
  if (tried) shown[tried.category] = tried.item.id;
  if (q?.both && q.set) shown[q.set.other] = q.set.item.id;

  const onTile = (item: CosmeticItem) => {
    setNear(true);
    if (item.id === shown[part] && item.id !== equipped[part]) return;
    setProblem(null);
    onTry(part, item);
    if (isUnlocked(owned, prices, item.sku)) {
      equip(part, item.id);
      setTried((now) => (now?.category === part ? null : now));
    } else {
      setTried({ category: part, item });
    }
  };
  // The tiles are memoized, so they keep the first press they are given.
  const press = useRef(onTile);
  useEffect(() => {
    press.current = onTile;
  });
  const [onPress] = useState(() => (item: CosmeticItem) => press.current(item));

  const unlock = async () => {
    if (!tried || !q) return;
    setProblem(null);
    const wrong = await shop.buy(tried.category, tried.item, q.both);
    if (wrong) return setProblem(wrong);
    setTried((now) => (now?.item === tried.item ? null : now));
    onBought(tried);
  };

  const items = useMemo(() => sellableItems(part, owned, prices), [part, owned, prices]);
  const tile = Math.floor((across - SIDE * 2 - GAP * (COLS - 1)) / COLS);
  const footHeight = (slim ? 56 : 66) * scale;
  // The heading names what the key would unlock, on every part: the key spends money.
  const named = tried?.item ?? cosmeticItems(part).find((it) => it.id === equipped[part]);

  usePresented(
    <Animated.View
      onAccessibilityEscape={onClose}
      entering={FadeInDown.duration(260).easing(Easing.out(Easing.cubic)).withInitialValues({ transform: [{ translateY: 26 }] })}
      exiting={FadeOut.duration(160)}
      style={{ flex: 1, backgroundColor: palette.tableBlue }}
    >
      <TableBackground />
      <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1 }}>
        <ContentColumn style={{ flex: 1, paddingTop: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginHorizontal: SIDE, minHeight: 41 }}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={1.2}
              style={{ flex: 1, fontFamily: font.display, fontSize: 26 * scale, color: palette.porcelain }}
            >
              {t("shop.preview")}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={6}>
              {({ pressed }) => (
                <Slab rad={19} edge={3} tone="tile" pressed={pressed} faceStyle={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
                  <CloseGlyph size={14} color="#C3CBD8" />
                </Slab>
              )}
            </Pressable>
          </View>

          <Table shown={shown} look={near ? part : "board"} width={across} height={Math.min((slim ? 178 : SCENE.height) * scale, (across * SCENE.height) / SCENE.width)} />

          <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center", marginBottom: slim ? 6 : 8, paddingHorizontal: SIDE, gap: slim ? 1 : 3 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: (slim ? 17 : 20) * scale, color: palette.porcelain }}>
              {named?.label ?? ""}
            </Text>
            <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: "#B4BCC8" }}>
              {tried ? t("shop.tryingOn") : t("shop.inUse")}
            </Text>
          </View>

          <Track part={part} shown={shown} width={across - SIDE * 2} scale={scale} onPart={(next) => (setNear(true), setPart(next))} />

          <Tiles
            key={part}
            category={part}
            items={items}
            shop={shop}
            chosen={shown[part]}
            tile={tile}
            scale={scale}
            onPress={onPress}
            room={(tried ? footHeight + 34 : 20) + insets.bottom}
          />
        </ContentColumn>
        {tried && q ? (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: slim ? 20 : 26, paddingBottom: insets.bottom + (slim ? 8 : 6), backgroundImage: FELT_FADE }}>
            <ContentColumn style={{ paddingHorizontal: SIDE }}>
              {problem ? (
                <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: PROBLEM, textAlign: "center", marginBottom: 8 }}>
                  {problem}
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: 9 }}>
                {q.set ? (
                  <View style={{ width: (slim ? 144 : 136) * scale }}>
                    <SetSwitch set={q.set} currency={q.currency} on={q.both} scale={scale} height={footHeight} short disabled={buying} onChange={onWithSet} />
                  </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <MoneyKey quote={q} busy={buying} height={footHeight} scale={scale} leaves onUnlock={() => void unlock()} onGet={() => onGet(q.currency)} />
                </View>
              </View>
            </ContentColumn>
          </View>
        ) : null}
      </SafeAreaView>
    </Animated.View>,
    onClose,
  );
  return null;
}

/* ------------------------------------------------------------------ the table */

const GLIDE = { duration: 420, easing: Easing.bezier(0.3, 1.2, 0.45, 1) };
const DROP = { duration: 420, easing: Easing.bezier(0.35, 0.1, 0.4, 1) };

function Table({ shown, look, width, height }: { shown: Equipped; look: CosmeticCategory; width: number; height: number }) {
  const { k, table, die, avatar } = tableScene(width, height, look);
  const theme = resolveBoardTheme(shown.board);
  const box = { width: SCENE.width * k, height: SCENE.table * k };
  const layout = useMemo(() => heroLayout(SCENE.width * k, SCENE.table * k, false), [k]);
  const medal = Math.round(AVATAR_MOST * k);
  return (
    <View style={{ width, height }}>
      <Piece x={table.x} y={table.y} scale={table.scale} {...box} of={shown.board}>
        <BoardScene theme={theme} {...box} layout={layout} />
      </Piece>
      <TableDie at={die} most={DIE_MOST * k} skinId={shown.dice} boardId={shown.board} />
      <Piece x={avatar.x} y={avatar.y} scale={avatar.size / medal} width={medal} height={medal} of={shown.avatar}>
        <ItemPicture category="avatar" id={shown.avatar} size={medal} />
      </Piece>
    </View>
  );
}

interface PieceProps {
  /** Its middle. */
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
  /** What it is: another one drops onto the table. */
  of: string;
  children: ReactNode;
}

/** A piece on the table. It glides to a new place, and drops in when it is a new thing. */
function Piece({ x, y, scale, width, height, of, children }: PieceProps) {
  const still = useEffectsTier() === "still";
  const to = { x: x - width / 2, y: y - height / 2, scale };
  const place = useSharedValue(to);
  const drop = useSharedValue(1);
  const was = useRef(of);
  useEffect(() => {
    place.value = still ? to : withTiming(to, GLIDE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to.x, to.y, to.scale, still, place]);
  useEffect(() => {
    if (was.current === of) return;
    was.current = of;
    if (still) return;
    drop.value = 0;
    drop.value = withTiming(1, DROP);
  }, [of, still, drop]);
  const moved = useAnimatedStyle(() => ({
    opacity: interpolate(drop.value, [0, 0.6, 1], [0.2, 1, 1]),
    transform: [
      { translateX: place.value.x },
      { translateY: place.value.y + interpolate(drop.value, [0, 0.6, 0.78, 1], [-34, 0, -5, 0]) * place.value.scale },
      { scale: place.value.scale },
    ],
  }));
  return (
    // collapsable: a flattened parent leaves a Skia canvas inside it blank.
    <Animated.View collapsable={false} pointerEvents="box-none" style={[{ position: "absolute", left: 0, top: 0, width, height }, moved]}>
      {children}
    </Animated.View>
  );
}

/** The die lies on a 6 and rolls when it is tapped, as it would in a game. */
function TableDie({ at, most, skinId, boardId }: { at: Place; most: number; skinId: string; boardId: string }) {
  const t = useT();
  const [value, setValue] = useState(6);
  const [seq, setSeq] = useState(0);
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    if (!rolling) return;
    const timer = setTimeout(() => setRolling(false), DICE_LANDING_MS + DICE_SETTLE_MS + 200);
    return () => clearTimeout(timer);
  }, [rolling, seq]);
  const roll = () => {
    if (rolling) return;
    setValue(1 + Math.floor(Math.random() * 6));
    setSeq((n) => n + 1);
    setRolling(true);
  };
  const edge = Math.round(most);
  // Room to press round the die, which stands out past its own edge.
  const box = Math.round(edge * 1.5);
  return (
    <Piece x={at.x} y={at.y} scale={at.size / edge} width={box} height={box} of={skinId}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("game.rollTheDice")} onPress={roll} style={{ width: box, height: box, alignItems: "center", justifyContent: "center" }}>
        <View pointerEvents="none" collapsable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Dice value={value} spinSeq={seq} size={edge} theme={resolveBoardTheme(boardId)} skin={resolveDiceSkin(skinId)} still={!rolling} />
        </View>
      </Pressable>
    </Piece>
  );
}

/* ----------------------------------------------------------- the parts and tiles */

/** Which of the three is looked at: a blue key sliding in a groove. */
function Track({ part, shown, width, scale, onPart }: { part: CosmeticCategory; shown: Equipped; width: number; scale: number; onPart: (part: CosmeticCategory) => void }) {
  const t = useT();
  const still = useEffectsTier() === "still";
  const at = PARTS.findIndex((p) => p.key === part);
  const each = (width - 8) / PARTS.length;
  const slide = useSharedValue(at);
  useEffect(() => {
    slide.value = still ? at : withTiming(at, { duration: 280, easing: Easing.bezier(0.3, 1.35, 0.5, 1) });
  }, [at, still, slide]);
  const key = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value * each }] }));
  const pic = Math.round(22 * scale);
  return (
    <View
      accessibilityRole="tablist"
      style={{ height: 46 * scale, marginHorizontal: SIDE, marginBottom: 10, borderRadius: 16, backgroundColor: "#0F1318", borderTopWidth: 1.5, borderTopColor: "#080A0E", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" }}
    >
      <Animated.View style={[{ position: "absolute", left: 4, top: 3, bottom: 3, width: each, borderRadius: 12, backgroundColor: "#1A2963", paddingBottom: 3 }, key]}>
        <View style={{ flex: 1, borderRadius: 12, backgroundImage: "linear-gradient(#5B7BF0, #3551BE)", borderTopWidth: 1.5, borderTopColor: "rgba(255,255,255,0.35)" }} />
      </Animated.View>
      <View style={{ flex: 1, flexDirection: "row", paddingHorizontal: 4, paddingBottom: 3 }}>
        {PARTS.map(({ key: k, label }) => (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityLabel={t(label)}
            accessibilityState={{ selected: k === part }}
            onPress={() => onPart(k)}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 3 }}
          >
            <ItemPicture category={k} id={shown[k]} size={pic} />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 13.5 * scale, color: k === part ? palette.porcelain : palette.mutedSteel }}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

interface TilesProps {
  category: CosmeticCategory;
  items: CosmeticItem[];
  shop: Cosmetics;
  chosen: string;
  tile: number;
  scale: number;
  /** Kept clear below the last row. */
  room: number;
  onPress: (item: CosmeticItem) => void;
}

/** Keyed by its part, and opened where the one on the table is. */
function Tiles({ category, items, shop, chosen, tile, scale, room, onPress }: TilesProps) {
  const list = useRef<ScrollViewInstance>(null);
  const row = Math.floor(Math.max(0, items.findIndex((it) => it.id === chosen)) / COLS);
  // The three rows in sight first, which are the last three when it is at the end.
  const top = Math.max(0, Math.min(row - 1, Math.ceil(items.length / COLS) - 3));
  const drawn = useFilling(items.length, top * COLS, COLS * 3, COLS);
  const inUse = shop.equipped[category];
  const { catalog } = shop;
  const tiles = useMemo(() => items.map((item) => ({ item, status: itemStatus(item, inUse, catalog) })), [items, inUse, catalog]);
  const at = useRef({ y: 0, seen: 0 });
  const step = TILE * scale + GAP;
  // Before it is first seen, so the list does not jump. After that it is where the player left it.
  const settled = useRef(false);
  useLayoutEffect(() => {
    if (row > 0) list.current?.scrollTo({ y: row * step - 6, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The key comes up over the last rows, and may cover the very tile that was tapped.
  useEffect(() => {
    if (!settled.current) return void (settled.current = true);
    const over = (row + 1) * step + room - (at.current.y + at.current.seen);
    if (over > 0) list.current?.scrollTo({ y: at.current.y + over, animated: true });
  }, [row, step, room]);
  return (
    <ScrollView
      ref={list}
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingHorizontal: SIDE, paddingTop: 2, paddingBottom: room }}
      scrollEventThrottle={32}
      onScroll={(e) => {
        at.current.y = e.nativeEvent.contentOffset.y;
      }}
      onLayout={(e) => {
        at.current.seen = e.nativeEvent.layout.height;
      }}
    >
      {tiles.map(({ item, status }, i) =>
        drawn(i) ? (
          <ShopTile key={item.id} category={category} item={item} status={status} chosen={item.id === chosen} width={tile} scale={scale} small onPress={onPress} />
        ) : (
          <TilePlace key={item.id} width={tile} scale={scale} small />
        ),
      )}
    </ScrollView>
  );
}
