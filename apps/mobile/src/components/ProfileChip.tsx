/**
 * Home header identity: the avatar on a round slab, which opens the window that
 * changes the look, and a gear beside it (opens Settings). Avatar only: the name
 * is on the Account page, and spelling it out here crowded the header off the
 * screen edge. No icon fonts, no emojis.
 */

import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { AvatarGlyph } from "./Avatar";
import { SquarePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { useNav } from "../store/navStore";
import { useProfile } from "../store/profileStore";
import { radius, space } from "../theme";
import { useT } from "../i18n";

export function ProfileChip({ onLook }: { onLook: () => void }) {
  const t = useT();
  const avatarId = useProfile((s) => s.avatarId);
  const push = useNav((s) => s.push);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
      <RoundChip label={t("account.changeYourLook")} onPress={onLook}>
        <AvatarGlyph id={avatarId} size={34} />
      </RoundChip>
      <RoundChip label={t("settings.title")} onPress={() => push("settings")}>
        <SquarePiece name="gear" size={26} />
      </RoundChip>
    </View>
  );
}

const FACE = 41;
const EDGE = 3;

function RoundChip({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={2}>
      {({ pressed }) => (
        <Slab
          rad={radius.pill}
          edge={EDGE}
          pressed={pressed}
          faceStyle={{ width: FACE, height: FACE, alignItems: "center", justifyContent: "center" }}
        >
          {children}
        </Slab>
      )}
    </Pressable>
  );
}
