/**
 * The table on top of the Friends page: the player's own board with a seat at each corner.
 * The player sits bottom left; the friends they tap, and the people in their room, take
 * the other three. Decoration apart from the seats, which open the player's window or,
 * while empty, "Add a friend".
 */

import { useDeferredValue, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, withSequence, withTiming } from "react-native-reanimated";
import { BoardScene } from "./HeroDiorama";
import { HomePiece } from "./HomePiece";
import { Medal } from "./ItemPicture";
import { arrive } from "../lib/arrive";
import { heroLayout, PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import type { TableSeat } from "../lib/friendTable";
import type { Person } from "../lib/usePeople";
import { useEquipped } from "../lib/useCosmetics";
import { useEffectsTier } from "../lib/useMotion";
import { resolveBoardTheme } from "../render/boardThemes";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** The size everything here was drawn at. */
const WIDE = 402;
const TALL = 284;
const SEAT = { width: 112, height: 124 };
/** In the order they fill up, and then the player's own. */
const PLACES = [
  { x: 292, y: 0, picture: "seatGreen" },
  { x: 292, y: 150, picture: "seatYellow" },
  { x: -2, y: 0, picture: "seatRed" },
  { x: -2, y: 150, picture: "seatBlue" },
] as const satisfies readonly { x: number; y: number; picture: HomePicture }[];
/** The board with its pawns, between the seats. */
const SCENE = { x: 63, y: 18, width: 276, height: 236 };
/** Between the names above and the faces below. */
const NOTE = { top: 118, height: 58 };

/** How much of its drawn size the table gets. */
export function tableFit({ width, slim, scale }: { width: number; slim: boolean; scale: number }): number {
  return Math.min(slim ? 0.72 : scale, width / WIDE);
}

interface FriendsTableProps {
  k: number;
  seats: (TableSeat | null)[];
  person: (id: string) => Person;
  isOn: (id: string) => boolean;
  /** Bots have no window. */
  isBot: (id: string) => boolean;
  /** The player has nobody to sit down yet, so the seats ask for a friend. */
  nobody: boolean;
  /** A short word over the table, gone again after a moment. */
  note: string | null;
  onSee: (id: string) => void;
  onAdd: () => void;
}

export function FriendsTable({ k, seats, person, isOn, isBot, nobody, note, onSee, onAdd }: FriendsTableProps) {
  const t = useT();
  const equipped = useEquipped();
  // The board is the slowest thing on the page to draw, so the page comes first.
  const drawn = useDeferredValue(true, false);
  const box = { width: SCENE.width * k, height: SCENE.height * k };
  return (
    <View style={{ height: TALL * k, alignItems: "center" }}>
      <View style={{ width: WIDE * k, height: TALL * k }}>
        <View
          collapsable={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: "absolute", left: SCENE.x * k, top: SCENE.y * k, ...box }}
        >
          {drawn ? <BoardScene theme={resolveBoardTheme(equipped.board)} {...box} layout={heroLayout(box.width, box.height, false)} /> : null}
        </View>
        {seats.map((seat, i) => {
          const place = PLACES[i]!;
          if (!seat) {
            return (
              <Place key={i} {...place} picture="seatFree" k={k} spoken={`${t("friends.emptySeat")}. ${t("friends.addFriend")}`} onPress={onAdd}>
                {nobody ? <HomePiece name="add" width={54 * k} style={{ position: "absolute", left: 29 * k, bottom: 35 * k, opacity: 0.9 }} /> : null}
              </Place>
            );
          }
          const who = person(seat.id);
          const spoken = seat.here ? `${who.name}, ${t("friends.inRoom")}` : who.name;
          return (
            <Place key={i} {...place} k={k} spoken={spoken} onPress={isBot(seat.id) ? undefined : () => onSee(seat.id)}>
              <Sitting key={seat.id} k={k} avatar={who.avatar} online={isOn(seat.id)} name={who.name} here={seat.here} drops={!seat.here} />
            </Place>
          );
        })}
        <Place {...PLACES[3]} k={k} spoken={t("lobby.you")}>
          <Sitting k={k} avatar={equipped.avatar} name={t("lobby.you")} />
        </Place>
      </View>
      {/* Across the board, between the upper and the lower seats, so it covers no face. */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: NOTE.top * k, height: NOTE.height * k, alignItems: "center", justifyContent: "center" }}>
        {note ? (
          <Animated.View
            key={note}
            entering={arrive(FadeIn.duration(140))}
            exiting={FadeOut.duration(200)}
            accessibilityLiveRegion="polite"
            style={{ maxWidth: 320, borderRadius: 18, paddingVertical: 9, paddingHorizontal: 16, backgroundColor: palette.porcelain, boxShadow: "0 8px 18px rgba(0,3,14,0.5)" }}
          >
            <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14, color: palette.feltCharcoal, textAlign: "center" }}>
              {note}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

interface PlaceProps {
  x: number;
  y: number;
  picture: HomePicture;
  k: number;
  spoken: string;
  onPress?: () => void;
  children: ReactNode;
}

/** A seat, and whoever or whatever is on it. */
function Place({ x, y, picture, k, spoken, onPress, children }: PlaceProps) {
  const [w, h] = PICTURE_SIZE[picture];
  // The file goes on below the disc, for its shadow.
  const shadow = SEAT.width * (h / w) - 76.7;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={spoken}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ position: "absolute", left: x * k, top: y * k, width: SEAT.width * k, height: SEAT.height * k, opacity: pressed ? 0.8 : 1 })}
    >
      <HomePiece name={picture} width={SEAT.width * k} style={{ position: "absolute", left: 0, bottom: -shadow * k }} />
      {children}
    </Pressable>
  );
}

interface SittingProps {
  k: number;
  avatar: string;
  name: string;
  online?: boolean;
  /** In the room already: the name is green. */
  here?: boolean;
  /** Comes down onto the seat. */
  drops?: boolean;
}

function Sitting({ k, avatar, name, online = false, here = false, drops = false }: SittingProps) {
  const still = useEffectsTier() === "still";
  // The name keeps its size on a small phone, where the table does not.
  const text = Math.max(11.5, 13 * k);
  return (
    <>
      <Animated.View entering={arrive(drops && !still ? drop : undefined)} style={{ position: "absolute", left: 21 * k, bottom: 27 * k }}>
        <Medal id={avatar} size={Math.round(70 * k)} online={online} />
      </Animated.View>
      <View pointerEvents="none" style={{ position: "absolute", left: -8 * k, right: -8 * k, bottom: -3 * k, alignItems: "center" }}>
        <View style={{ maxWidth: "100%", borderRadius: 99, paddingVertical: 3, paddingHorizontal: 9, backgroundColor: here ? "#1F9A55" : "rgba(12,16,34,0.9)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14)" }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: text, color: palette.porcelain }}>
            {name}
          </Text>
        </View>
      </View>
    </>
  );
}

/** Down onto the seat, and one small bounce. */
function drop() {
  "worklet";
  const land = 230;
  return {
    initialValues: { opacity: 0, transform: [{ translateY: -40 }] },
    animations: {
      opacity: withTiming(1, { duration: land }),
      transform: [
        {
          translateY: withSequence(
            withTiming(0, { duration: land, easing: Easing.in(Easing.quad) }),
            withTiming(-6, { duration: 85, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 105, easing: Easing.in(Easing.quad) }),
          ),
        },
      ],
    },
  };
}
