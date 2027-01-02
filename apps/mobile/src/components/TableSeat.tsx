/**
 * A seat at a table: the disc in its colour, and whoever sits on it. The Friends page, the
 * waiting room and the quick match search are all made of these.
 */

import { useState, type ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, withSequence, withTiming } from "react-native-reanimated";
import { HomePiece } from "./HomePiece";
import { Medal } from "./ItemPicture";
import { arrive } from "../lib/arrive";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { nameShift, type NameRoom } from "../lib/roomFit";
import { useEffectsTier } from "../lib/useMotion";
import { font, palette } from "../theme";

/** The size it was drawn at. */
export const SEAT = { width: 112, height: 124 };
/** How high the face stands on it, and how big it is. */
const FACE = { left: 21, bottom: 27, size: 70 };

export type SeatPicture = Extract<HomePicture, `seat${string}`>;

/** The disc under whoever sits there, along the bottom of its place. */
export function SeatDisc({ picture, k }: { picture: SeatPicture; k: number }) {
  const [w, h] = PICTURE_SIZE[picture];
  // The file goes on below the disc, for its shadow.
  const shadow = SEAT.width * (h / w) - 76.7;
  return <HomePiece name={picture} width={SEAT.width * k} style={{ position: "absolute", left: 0, bottom: -shadow * k }} />;
}

/** What stands on the disc: a face, a bot, or a mark on a seat nobody has taken. */
export function OnSeat({ k, drops = false, style, children }: { k: number; drops?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const still = useEffectsTier() === "still";
  return (
    <Animated.View entering={arrive(drops && !still ? drop : undefined)} style={[{ position: "absolute", left: FACE.left * k, bottom: FACE.bottom * k }, style]}>
      {children}
    </Animated.View>
  );
}

interface SittingProps {
  k: number;
  /** Null until their face has arrived: nobody else's is shown in its place. */
  avatar: string | null;
  name: string;
  online?: boolean;
  /** In the room already: the name is green. */
  here?: boolean;
  /** Comes down onto the seat. */
  drops?: boolean;
  /** Beside the name. */
  tag?: ReactNode;
  /** The side of the table it is on, and the place for its name (lib/roomFit.ts). */
  left: boolean;
  room: NameRoom;
}

export function Sitting({ k, avatar, name, online = false, here = false, drops = false, tag, left, room }: SittingProps) {
  return (
    <>
      <OnSeat k={k} drops={drops}>
        <Medal id={avatar} size={Math.round(FACE.size * k)} online={online} />
      </OnSeat>
      <NameTag k={k} color={here ? "#1F9A55" : undefined} tag={tag} left={left} room={room}>
        {name}
      </NameTag>
    </>
  );
}

interface NameTagProps extends Pick<SittingProps, "k" | "tag" | "left" | "room"> {
  color?: string;
  children: string;
}

/**
 * The name on the front of the seat. It stands in the middle of it, and a name too long for
 * that moves towards the table, so it never runs off the screen.
 */
export function NameTag({ k, color = "rgba(12,16,34,0.9)", tag, left, room, children }: NameTagProps) {
  // The name keeps its size on a small phone, where the table does not.
  const text = Math.max(11.5, 13 * k);
  const [width, setWidth] = useState(0);
  const long = room.out + room.in;
  const inwards = nameShift(width, room);
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: (SEAT.width * k - long) / 2, width: long, bottom: -3 * k, alignItems: "center", transform: [{ translateX: left ? inwards : -inwards }] }}
    >
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 99, paddingVertical: 3, paddingHorizontal: 9, backgroundColor: color, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14)" }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: text, color: palette.porcelain }}>
          {children}
        </Text>
        {tag}
      </View>
    </View>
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
