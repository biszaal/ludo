/** A door on the Account page: a picture, what is behind it, and a line about it. */

import { Pressable, Text, View } from "react-native";
import { FitPiece } from "./PictureTile";
import { LOADING_BAR, Slab } from "./Slab";
import type { HomePicture } from "../lib/homeArt";
import { font, palette } from "../theme";

const EDGE = 5;

interface DoorKeyProps {
  picture: HomePicture;
  label: string;
  /** Empty while it is not known, so the piece keeps its size. */
  detail: string;
  /** It has something to give. */
  gold?: boolean;
  /** What it says isn't known yet: grey, no press, and bars for its words once that takes a while. */
  waiting?: "blank" | "bars";
  height: number;
  /** The picture's height. */
  art: number;
  scale: number;
  onPress: () => void;
}

export function DoorKey({ picture, label, detail, gold = false, waiting, height, art, scale, onPress }: DoorKeyProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail && !waiting ? `${label}, ${detail}` : label}
      accessibilityState={{ disabled: !!waiting, busy: !!waiting }}
      disabled={!!waiting}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <Slab rad={18} edge={EDGE} tone={gold ? "gold" : "tile"} pressed={pressed} style={{ flex: 1 }} faceStyle={{ flex: 1, minHeight: height - EDGE, alignItems: "center", paddingTop: 7 * scale, paddingBottom: 6, paddingHorizontal: 6 }}>
          <View style={{ height: art, alignItems: "center", justifyContent: "center", marginBottom: 5 * scale, opacity: waiting ? 0.25 : 1 }}>
            <FitPiece name={picture} box={{ width: art * 1.5, height: art }} />
          </View>
          {waiting ? (
            waiting === "bars" ? (
              <View style={{ alignItems: "center", gap: 7 * scale, marginTop: 4 * scale }}>
                <View style={{ width: 104 * scale, height: 11 * scale, borderRadius: 4, backgroundColor: LOADING_BAR }} />
                <View style={{ width: 76 * scale, height: 9 * scale, borderRadius: 4, backgroundColor: LOADING_BAR }} />
              </View>
            ) : null
          ) : (
            <>
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 16 * scale, color: gold ? "#3A2300" : palette.porcelain, textAlign: "center" }}>
                {label}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: gold ? "#5E3A00" : palette.mutedSteel, marginTop: 2 }}>
                {detail}
              </Text>
            </>
          )}
        </Slab>
      )}
    </Pressable>
  );
}
