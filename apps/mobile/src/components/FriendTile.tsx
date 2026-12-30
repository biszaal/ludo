/** A friend in the list. Tapping sits them down at the table or stands them up; holding
 *  opens their window. */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { HomePiece } from "./HomePiece";
import { Medal } from "./ItemPicture";
import { ChosenRim } from "./PictureTile";
import { Slab } from "./Slab";
import { PICTURE_SIZE } from "../lib/homeArt";
import type { Person } from "../lib/usePeople";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { font, palette } from "../theme";
import { useT } from "../i18n";

export const FRIEND_TILE = 104;
export const FRIEND_TILE_RAD = 18;
const EDGE = 5;
const FACE = 58;

interface FriendTileProps {
  person: Person;
  online: boolean;
  /** Has a seat at the table. */
  seated: boolean;
  /** In the player's room already. */
  here: boolean;
  width: number;
  scale: number;
  onPress: () => void;
  onSee: () => void;
}

export function FriendTile({ person, online, seated, here, width, scale, onPress, onSee }: FriendTileProps) {
  const t = useT();
  const words = [person.name, t(online ? "friends.online" : "friends.offline"), ...(here ? [t("friends.inRoom")] : [])];
  return (
    <Tile
      width={width}
      scale={scale}
      chosen={seated}
      label={here ? t("friends.inRoom") : person.name}
      spoken={words.join(", ")}
      onPress={onPress}
      onSee={onSee}
    >
      <View style={{ opacity: online || seated ? 1 : 0.62 }}>
        <Medal id={person.avatar} size={Math.round(FACE * scale)} chosen={seated} online={online} />
      </View>
    </Tile>
  );
}

/** The last one in the list. */
export function AddTile({ width, scale, onPress }: { width: number; scale: number; onPress: () => void }) {
  const t = useT();
  const [w, h] = PICTURE_SIZE.add;
  return (
    <Tile width={width} scale={scale} label={t("common.add")} spoken={t("friends.addFriend")} onPress={onPress}>
      <HomePiece name="add" width={(FACE * scale * w) / h} />
    </Tile>
  );
}

interface TileProps {
  width: number;
  scale: number;
  /** Left out where there is nothing to choose. */
  chosen?: boolean;
  label: string;
  spoken: string;
  onPress: () => void;
  onSee?: () => void;
  children: ReactNode;
}

function Tile({ width, scale, chosen, label, spoken, onPress, onSee, children }: TileProps) {
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={chosen === undefined ? undefined : { selected: chosen }}
      accessibilityActions={onSee ? [{ name: "see", label: t("friends.seePlayer") }] : undefined}
      onAccessibilityAction={onSee}
      onPress={onPress}
      onLongPress={onSee}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      style={{ width }}
    >
      {({ pressed }) => (
        <Slab
          rad={FRIEND_TILE_RAD}
          edge={EDGE}
          tone={chosen ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{ minHeight: FRIEND_TILE * scale - EDGE, alignItems: "center", paddingTop: 7 * scale, paddingBottom: 6, paddingHorizontal: 4, gap: 7 * scale }}
        >
          {children}
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 13 * scale, color: palette.porcelain }}>
            {label}
          </Text>
          {chosen ? <ChosenRim rad={FRIEND_TILE_RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
}
