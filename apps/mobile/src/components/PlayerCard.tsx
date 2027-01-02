/**
 * The player's own card on the Account page: face, name, and how many games. The three
 * hollows hold the face, board and die in use, and each opens the window that changes it.
 */

import { Pressable, Text, View } from "react-native";
import { PenGlyph } from "./HomeGlyphs";
import { ItemPicture } from "./ItemPicture";
import { cosmeticItems, type CosmeticCategory } from "../lib/cosmetics";
import type { Equipped } from "../lib/useCosmetics";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { depth, font, palette } from "../theme";
import { useT, type StringKey } from "../i18n";

const RAD = 26;
const EDGE = 7;
const PARTS: { key: CosmeticCategory; label: StringKey }[] = [
  { key: "avatar", label: "shop.avatar" },
  { key: "board", label: "shop.board" },
  { key: "dice", label: "shop.dice" },
];

interface PlayerCardProps {
  name: string;
  /** A guest's number, not a name they picked. */
  guest: boolean;
  /** How many games, in words. */
  line: string;
  equipped: Equipped;
  slim: boolean;
  scale: number;
  onLook: (category: CosmeticCategory) => void;
}

export function PlayerCard({ name, guest, line, equipped, slim, scale, onLook }: PlayerCardProps) {
  const t = useT();
  const s = (normal: number, short: number) => Math.round((slim ? short : normal) * scale);
  const picture = s(52, 46);
  return (
    <View style={{ borderRadius: RAD, backgroundColor: "#0F1840", paddingBottom: EDGE, ...depth.shadow }}>
      <View
        style={{
          borderRadius: RAD,
          padding: s(16, 13),
          // Light from the top left corner, over the card's own blue.
          backgroundImage: "radial-gradient(ellipse 300px 200px at 20% 0%, rgba(255,255,255,0.18), rgba(255,255,255,0)), linear-gradient(150deg, #3F62D8, #24368A 60%, #1C2A6B)",
          boxShadow: "inset 0 2px 0 rgba(255,255,255,0.4), inset 0 -8px 14px rgba(5,10,50,0.35)",
        }}
      >
        <View accessible accessibilityLabel={`${name}, ${line}`} style={{ flexDirection: "row", alignItems: "center", gap: 15 * scale }}>
          <ItemPicture category="avatar" id={equipped.avatar} size={s(92, 80)} />
          <View style={{ flex: 1, gap: 5 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.display, fontSize: (guest ? 22 : 27) * scale, color: palette.porcelain }}>
              {name}
            </Text>
            <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 14 * scale, color: "#C9D5FF" }}>
              {line}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 9, marginTop: s(15, 12) }}>
          {PARTS.map(({ key, label }) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`${t("account.changeYourLook")}, ${t(label)}, ${cosmeticItems(key).find((it) => it.id === equipped[key])?.label ?? ""}`}
              onPress={() => onLook(key)}
              onPressIn={() => {
                playSound("tap");
                tapLight();
              }}
              style={({ pressed }) => ({
                flex: 1,
                height: s(82, 68),
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? "rgba(6,12,50,0.62)" : "rgba(6,12,50,0.42)",
                boxShadow: "inset 0 3px 7px rgba(0,0,0,0.4), inset 0 -1px 0 rgba(255,255,255,0.18)",
              })}
            >
              <ItemPicture category={key} id={equipped[key]} size={picture} />
              <View pointerEvents="none" style={{ position: "absolute", right: 5, top: 5, width: 22 * scale, height: 22 * scale, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" }}>
                <PenGlyph size={12 * scale} />
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
