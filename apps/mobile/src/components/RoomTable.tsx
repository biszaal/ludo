/**
 * The table of a waiting room, and of the quick match search: the player's own board with a
 * seat at each corner. The player sits bottom left and the board is turned to their colour,
 * so everyone is where they will be in the game (lib/roomTable.ts decides who sits where).
 *
 * From back to front: the board, the discs, the coins, the people, and what they say. The
 * people are a layer of their own because somebody can change corners: a table for three is
 * dealt differently from a table for two. Their face then slides over while the discs stay.
 */

import { memo, useDeferredValue, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { BlurMask, Canvas, Group, RoundedRect } from "@shopify/react-native-skia";
import Animated, { Easing, LinearTransition, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { Color } from "@ludo/engine";
import { BoardSurface, VIEW_QUARTER, plateRadius } from "./Board";
import { ChatBubble } from "./ChatBubble";
import { HomePiece } from "./HomePiece";
import { Medal } from "./ItemPicture";
import { PlusGlyph } from "./SmallKey";
import { NameTag, OnSeat, SEAT, SeatDisc, Sitting, type SeatPicture } from "./TableSeat";
import { Tick } from "./Tick";
import { NOTHING_SAID, type ChatState } from "../lib/chat";
import { formatExact } from "../lib/format";
import { tapLight } from "../lib/haptics";
import { nameRoom, TABLE } from "../lib/roomFit";
import { roomTable, type Corner } from "../lib/roomTable";
import { playSound } from "../lib/sound";
import { useEquipped } from "../lib/useCosmetics";
import { useLayout } from "../lib/useLayout";
import { useEffectsTier, useFullMotion } from "../lib/useMotion";
import { resolveBoardTheme, type BoardTheme } from "../render/boardThemes";
import { font, palette } from "../theme";
import { colorLabel, useT } from "../i18n";

/** The seats are a little larger than on the Friends page, which has more below its table. */
const LARGER = 1.1;
const WIDE = SEAT.width * LARGER;
const TALL = SEAT.height * LARGER;
/** From the side of the table to the middle of a seat. */
const SIDE = 60;
const AT: Record<Corner, { x: number; y: number }> = {
  topLeft: { x: SIDE - WIDE / 2, y: 0 },
  topRight: { x: TABLE.width - SIDE - WIDE / 2, y: 0 },
  bottomLeft: { x: SIDE - WIDE / 2, y: 178 },
  bottomRight: { x: TABLE.width - SIDE - WIDE / 2, y: 178 },
};
const DISC: Record<Color, SeatPicture> = { red: "seatRed", green: "seatGreen", yellow: "seatYellow", blue: "seatBlue" };
const BOARD = { x: TABLE.width / 2, y: TABLE.height / 2, size: 246, tilt: -0.07 };
/** Round the board, for its shadow. */
const SHADOW = 30;

const SLIDE = LinearTransition.duration(420).easing(Easing.bezier(0.3, 1.15, 0.5, 1));

const NOBODY: readonly string[] = [];

export interface RoomPerson {
  id: string;
  name: string;
  /** Null until it has arrived: no face is shown, and never somebody else's. */
  avatar: string | null;
  host?: boolean;
  /** Their phone is not connected. */
  away?: boolean;
  /** Not a friend yet, or asked already. */
  friend?: "add" | "asked" | null;
}

interface RoomTableProps {
  /** How much of its drawn size it gets (lib/roomFit.ts). */
  k: number;
  size: 2 | 4;
  people: RoomPerson[];
  me: string | null;
  /** One for each of them. */
  colors: Color[];
  /** Bots take the free seats. */
  fill?: boolean;
  /** What lies in the middle. 0 in a friendly game. */
  pot: number;
  /** Quick match is looking for somebody for the free seats. Otherwise tapping one invites. */
  searching?: boolean;
  onInvite?: () => void;
  onAdd?: (id: string) => void;
  /** What each of them said last. */
  bubbles?: ChatState["latestBubbles"];
  /** Who is writing something. */
  typing?: readonly string[];
  /** The chat is open, where the texts show already. */
  talking?: boolean;
}

export function RoomTable({ k, size, people, me, colors, fill = false, pot, searching = false, onInvite, onAdd, bubbles = {}, typing = NOBODY, talking = false }: RoomTableProps) {
  const t = useT();
  const still = useEffectsTier() === "still";
  const { width } = useLayout();
  const theme = resolveBoardTheme(useEquipped().board);
  // The board is the slowest thing here to draw, so the rest of the screen comes first.
  const drawn = useDeferredValue(true, false);
  const ids = people.map((p) => p.id);
  const arrived = useArrivals(ids, me);
  const { view, seats } = roomTable({ people: ids, me, colors, size, fill });
  const s = LARGER * k;
  const place = (corner: Corner) => ({ position: "absolute" as const, left: AT[corner].x * k, top: AT[corner].y * k, width: WIDE * k, height: TALL * k });
  const side = (BOARD.size + SHADOW * 2) * k;
  const room = nameRoom(k, (width - TABLE.width * k) / 2 + SIDE * k);

  return (
    <View style={{ width: TABLE.width * k, height: TABLE.height * k }}>
      <View
        collapsable={false}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", left: BOARD.x * k - side / 2, top: BOARD.y * k - side / 2, width: side, height: side }}
      >
        {drawn ? <TurnedBoard side={side} board={BOARD.size * k} theme={theme} quarter={VIEW_QUARTER[view]} /> : null}
      </View>

      {seats.map((seat) => {
        if (seat.kind === "none") return null;
        if (seat.kind === "free") {
          return (
            <FreeSeat key={seat.corner} style={place(seat.corner)} k={k} label={`${t("friends.emptySeat")}. ${t("lobby.inviteFriends")}`} searching={searching} onPress={onInvite} />
          );
        }
        return (
          <View key={seat.corner} pointerEvents="none" style={place(seat.corner)} accessible={seat.kind === "bot"} accessibilityLabel={seat.kind === "bot" ? `${t("lobby.bot")}, ${colorLabel(seat.color)}` : undefined}>
            <SeatDisc picture={DISC[seat.color]} k={s} />
            {seat.kind === "bot" ? (
              <>
                <OnSeat k={s} drops>
                  <Medal id={null} size={Math.round(70 * s)}>
                    <HomePiece name="bot" width={47 * s} />
                  </Medal>
                </OnSeat>
                <NameTag k={s} left={seat.corner.endsWith("Left")} room={room}>
                  {t("lobby.bot")}
                </NameTag>
              </>
            ) : null}
          </View>
        );
      })}

      {pot > 0 ? <Pot k={k} coins={pot} high={people.length > 2} /> : null}

      {seats.map((seat) => {
        const p = seat.kind === "person" ? people.find((one) => one.id === seat.id) : undefined;
        if (!p) return null;
        const mine = p.id === me;
        const name = mine ? t("lobby.you") : p.name;
        const spoken = [name, colorLabel(seat.color), p.host && !searching ? t("lobby.host") : null, p.away ? t("lobby.away") : null];
        return (
          <Animated.View key={p.id} layout={still ? undefined : SLIDE} pointerEvents="box-none" style={place(seat.corner)}>
            <View accessible accessibilityLabel={spoken.filter(Boolean).join(", ")} pointerEvents="none" style={{ flex: 1, opacity: p.away ? 0.55 : 1 }}>
              <Sitting
                k={s}
                avatar={p.avatar}
                name={name}
                drops={arrived(p.id)}
                left={seat.corner.endsWith("Left")}
                room={room}
                tag={p.away ? <Tag k={k} color="#4A5569">{t("lobby.away")}</Tag> : p.host && !searching ? <Tag k={k}>{t("lobby.host")}</Tag> : null}
              />
            </View>
            {p.friend && onAdd ? <FriendBadge k={k} state={p.friend} name={p.name} onPress={() => onAdd(p.id)} /> : null}
          </Animated.View>
        );
      })}

      {/* Over everybody, so that no face covers what somebody says. */}
      {seats.map((seat) => {
        if (seat.kind !== "person") return null;
        const writes = typing.includes(seat.id);
        const bubble = bubbles[seat.id] ?? (writes ? NOTHING_SAID : null);
        if (!bubble) return null;
        const left = seat.corner.endsWith("Left");
        const above = seat.corner.startsWith("bottom");
        const box = place(seat.corner);
        return (
          // From the top of the face, so what is said over it stays close.
          <View key={seat.id} pointerEvents="none" style={{ ...box, left: box.left + (left ? 18 * k : 0), width: box.width - 18 * k, top: box.top + (above ? 20 * k : 0) }}>
            <ChatBubble {...bubble} own={seat.id === me} typing={writes} hideText={talking} align={left ? "left" : "right"} vAlign={above ? "above" : "below"} below={112 * k} />
          </View>
        );
      })}
    </View>
  );
}

/** Who came in since the last look, with a sound for it. Nobody has, when the screen opens. */
function useArrivals(ids: string[], me: string | null): (id: string) => boolean {
  const seen = useRef<ReadonlySet<string> | null>(null);
  const before = seen.current;
  const arrived = (id: string) => id !== me && !!before && before.size > 0 && !before.has(id);
  const all = ids.join();
  useEffect(() => {
    if (ids.some(arrived)) {
      tapLight();
      playSound("pop");
    }
    seen.current = new Set(ids);
    // `ids` and `arrived` are made again on every render; who is here is what matters.
  }, [all]);
  return arrived;
}

interface TurnedBoardProps {
  side: number;
  board: number;
  theme: BoardTheme;
  /** Quarter turns, as the game's board makes them. */
  quarter: number;
}

const TurnedBoard = memo(function TurnedBoard({ side, board, theme, quarter }: TurnedBoardProps) {
  const r = plateRadius(board);
  const soft = board / 262; // the shadow was drawn for a board this size
  const middle = board / 2;
  return (
    <Canvas style={{ width: side, height: side }}>
      <Group transform={[{ translateX: side / 2 }, { translateY: side / 2 }, { rotate: BOARD.tilt }, { translateX: -middle }, { translateY: -middle }]}>
        <RoundedRect x={2 * soft} y={10 * soft} width={board - 4 * soft} height={board - 2 * soft} r={r} color="rgba(3,6,24,0.62)">
          <BlurMask blur={11 * soft} style="normal" />
        </RoundedRect>
        <Group origin={{ x: middle, y: middle }} transform={[{ rotate: (quarter * Math.PI) / 2 }]}>
          <BoardSurface size={board} theme={theme} />
        </Group>
      </Group>
    </Canvas>
  );
});

/** The coins everybody puts in, in the middle of the board. */
function Pot({ k, coins, high }: { k: number; coins: number; high: boolean }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
      <HomePiece name={high ? "coins3" : "coins2"} width={98 * k} />
      <View style={{ marginTop: -6 * k, borderRadius: 99, paddingVertical: 4, paddingHorizontal: 11, backgroundColor: "rgba(12,16,34,0.92)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14)" }}>
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.mono, fontSize: Math.max(14.5, 17 * k), color: "#FFD45C" }}>
          {formatExact(coins)}
        </Text>
      </View>
    </View>
  );
}

interface FreeSeatProps {
  style: { left: number; top: number; width: number; height: number; position: "absolute" };
  k: number;
  label: string;
  searching: boolean;
  onPress?: () => void;
}

/** Nobody there yet: a plus to invite somebody, or the glass that is looking for them. */
function FreeSeat({ style, k, label, searching, onPress }: FreeSeatProps) {
  const s = LARGER * k;
  const t = useT();
  const mark: { position: "absolute"; left: number; bottom: number } = { position: "absolute", left: style.width / 2 - 23 * k, bottom: 45 * k };
  if (searching) {
    return (
      <View style={style} accessible accessibilityLabel={t("friends.emptySeat")}>
        <SeatDisc picture="seatFree" k={s} />
        <View style={mark}>
          <Looking>
            <HomePiece name="find" width={48 * k} />
          </Looking>
        </View>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      style={style}
    >
      {({ pressed }) => (
        <>
          <SeatDisc picture="seatFree" k={s} />
          <View style={{ ...mark, borderRadius: 99, backgroundColor: "#97A0B0", paddingBottom: pressed ? 1 : 4 * k, boxShadow: "0 3px 9px rgba(0,3,14,0.45)" }}>
            <View style={{ width: 46 * k, height: 46 * k, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundImage: "linear-gradient(#FFFFFF, #E4E9F1)" }}>
              <PlusGlyph size={20 * k} color={palette.feltCharcoal} />
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

/** Looks left and right. */
function Looking({ children }: { children: ReactNode }) {
  const moves = useFullMotion();
  const side = useSharedValue(0);
  useEffect(() => {
    if (!moves) return;
    side.value = -1;
    side.value = withRepeat(withTiming(1, { duration: 750, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => {
      cancelAnimation(side);
      side.value = 0;
    };
  }, [moves, side]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: side.value * 3 }, { rotate: `${side.value * 8}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Tag({ k, color = "#3F57C6", children }: { k: number; color?: string; children: string }) {
  return (
    <View style={{ borderRadius: 99, backgroundColor: color, paddingHorizontal: 6, paddingVertical: 1 }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: Math.max(9.5, 11 * k), color: palette.porcelain }}>
        {children}
      </Text>
    </View>
  );
}

/** On the edge of a face: ask them to be friends, or the tick that they were asked. */
function FriendBadge({ k, state, name, onPress }: { k: number; state: "add" | "asked"; name: string; onPress: () => void }) {
  const t = useT();
  const asked = state === "asked";
  const size = Math.max(22, 28 * k);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(asked ? "friends.requested" : "friends.addFriendShort")}, ${name}`}
      accessibilityState={{ disabled: asked }}
      disabled={asked}
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      hitSlop={10}
      style={{ position: "absolute", right: 13 * k, bottom: 26 * k }}
    >
      {({ pressed }) => (
        <View style={{ borderRadius: 99, backgroundColor: asked ? "#10141B" : "#97A0B0", paddingBottom: pressed ? 0.5 : 2.5, marginTop: pressed ? 2 : 0, boxShadow: "0 3px 7px rgba(0,3,14,0.5)" }}>
          <View style={{ width: size, height: size, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundImage: asked ? "linear-gradient(#4B566B, #343D4C)" : "linear-gradient(#FFFFFF, #E4E9F1)" }}>
            {asked ? <Tick size={size * 0.5} color="#C3CBD8" /> : <PlusGlyph size={size * 0.46} />}
          </View>
        </View>
      )}
    </Pressable>
  );
}
