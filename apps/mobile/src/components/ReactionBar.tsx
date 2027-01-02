/**
 * The emoji strip that opens from the bottom-left action cluster. One tap
 * sends the reaction (its ID goes over the wire; see lib/emoji.ts) and closes
 * the strip; the backdrop closes it without sending. The pictures are our own 3D
 * set at rest — they move once sent, in the bubble. The waiting room has the same keys in
 * a place of its own (EmojiTray).
 */

import { Image, Pressable, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut } from "react-native-reanimated";
import { Surface3D } from "./Surface3D";
import { arrive } from "../lib/arrive";
import { EMOJIS } from "../lib/emoji";
import { playSound, warmReactionSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { TRAY_EDGE, TRAY_PAD } from "../lib/layout";
import { depth, radius, space } from "../theme";
import { useT } from "../i18n";

/** At most; it gives way to the button on a narrow phone. */
const PICTURE = 52;
/** On a tablet the strip stops growing here, above the button that opened it. */
const STRIP_MAX_WIDTH = 448;
const ROOM = depth.shadowRoom.padding;

interface ReactionBarProps {
  /** The game's own column: the strip lines up with its left edge, not the
   *  screen's, which on a tablet is far from the board. */
  columnWidth: number;
  /** Distance from the bottom of the screen; see layout.ts. */
  bottom: number;
  /** How tall a key is, and how many stand in a row. */
  cell: number;
  columns: number;
  /** In landscape: as wide as the rail, at the column's right edge. */
  railWidth?: number;
  onSend: (value: string) => void;
  onClose: () => void;
}

export function ReactionBar({ columnWidth, bottom, cell, columns, railWidth, onSend, onClose }: ReactionBarProps) {
  const t = useT();
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
      <Pressable accessibilityLabel={t("react.close")} style={{ flex: 1 }} onPress={onClose} />
      <Animated.View
        needsOffscreenAlphaCompositing
        entering={arrive(FadeIn.duration(140).easing(Easing.out(Easing.cubic)))}
        exiting={FadeOut.duration(120)}
        // A tap beside the strip still reaches the backdrop and closes it.
        pointerEvents="box-none"
        style={{ position: "absolute", bottom: bottom - ROOM, paddingVertical: ROOM, width: "100%", maxWidth: columnWidth, alignSelf: "center", paddingHorizontal: space.xl, alignItems: railWidth ? "flex-end" : "flex-start" }}
      >
        <Surface3D
          rad={radius.lg}
          edge={TRAY_EDGE}
          style={{ width: railWidth ?? "100%", maxWidth: STRIP_MAX_WIDTH }}
          faceStyle={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: space.sm, paddingVertical: TRAY_PAD }}
        >
          <EmojiKeys
            height={cell}
            columns={columns}
            onSend={(id) => {
              onSend(id);
              onClose();
            }}
          />
        </Surface3D>
      </Animated.View>
    </View>
  );
}

/** Every emoji, six to a row unless told otherwise. */
export function EmojiKeys({ height, columns = 6, onSend }: { height: number; columns?: number; onSend: (id: string) => void }) {
  const t = useT();
  return EMOJIS.map((emoji) => (
    <Pressable
      key={emoji.id}
      accessibilityRole="button"
      accessibilityLabel={`${t("game.reactions")}: ${t(emoji.label)}`}
      onPressIn={() => warmReactionSound(emoji.sound)}
      onPress={() => {
        playSound("tap");
        tapLight();
        onSend(emoji.id);
      }}
      style={({ pressed }) => ({
        // A hair under its share: a true sixth can round up and push the
        // last one onto the next line.
        width: `${99.96 / columns}%`,
        height,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ scale: pressed ? 1.18 : 1 }],
      })}
    >
      {/* Both sides set: a picture left without a height takes its file's, 192. */}
      <Image source={emoji.still} fadeDuration={0} resizeMode="contain" style={{ width: "100%", height: "100%", maxWidth: PICTURE }} />
    </Pressable>
  ));
}
