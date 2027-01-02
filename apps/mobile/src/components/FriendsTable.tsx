/**
 * The table on top of the Friends page: the player's own board with a seat at each corner.
 * The player sits bottom left; the friends they tap, and the people in their room, take
 * the other three. Decoration apart from the seats, which open the player's window or,
 * while empty, "Add a friend".
 */

import { useDeferredValue, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { BoardScene } from "./HeroDiorama";
import { HomePiece } from "./HomePiece";
import { SEAT, SeatDisc, Sitting, type SeatPicture } from "./TableSeat";
import { arrive } from "../lib/arrive";
import { heroLayout } from "../lib/homeArt";
import type { TableSeat } from "../lib/friendTable";
import type { Person } from "../lib/usePeople";
import { nameRoom } from "../lib/roomFit";
import { useEquipped } from "../lib/useCosmetics";
import { useLayout } from "../lib/useLayout";
import { resolveBoardTheme } from "../render/boardThemes";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** The size everything here was drawn at. */
const WIDE = 402;
const TALL = 284;
/** From the side of the table to the middle of a seat. */
const SIDE = 54;
/** In the order they fill up, and then the player's own. */
const PLACES = [
  { x: 292, y: 0, picture: "seatGreen" },
  { x: 292, y: 150, picture: "seatYellow" },
  { x: -2, y: 0, picture: "seatRed" },
  { x: -2, y: 150, picture: "seatBlue" },
] as const satisfies readonly { x: number; y: number; picture: SeatPicture }[];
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
  const { width } = useLayout();
  const equipped = useEquipped();
  const room = nameRoom(k, (width - WIDE * k) / 2 + SIDE * k);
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
              <Sitting key={seat.id} k={k} avatar={who.avatar} online={isOn(seat.id)} name={who.name} here={seat.here} drops={!seat.here} left={place.x < 0} room={room} />
            </Place>
          );
        })}
        <Place {...PLACES[3]} k={k} spoken={t("lobby.you")}>
          <Sitting k={k} avatar={equipped.avatar} name={t("lobby.you")} left room={room} />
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
  picture: SeatPicture;
  k: number;
  spoken: string;
  onPress?: () => void;
  children: ReactNode;
}

/** A seat, and whoever or whatever is on it. */
function Place({ x, y, picture, k, spoken, onPress, children }: PlaceProps) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={spoken}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ position: "absolute", left: x * k, top: y * k, width: SEAT.width * k, height: SEAT.height * k, opacity: pressed ? 0.8 : 1 })}
    >
      <SeatDisc picture={picture} k={k} />
      {children}
    </Pressable>
  );
}
