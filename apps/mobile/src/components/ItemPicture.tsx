/**
 * An avatar, a board or a die as the shop shows it: the avatar on a raised medal, the
 * board and the die drawn by the game's own code. Decoration: what it sits on says the
 * name.
 */

import type { ReactNode } from "react";
import { View } from "react-native";
import { Canvas } from "@shopify/react-native-skia";
import { AvatarGlyph } from "./Avatar";
import { BoardSurface, plateRadius } from "./Board";
import { LyingDie } from "./Dice";
import { resolveBoardTheme } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { DIE_SHAPE } from "../render/dieRoll";
import { useSettings } from "../store/settingsStore";
import type { CosmeticCategory } from "../lib/cosmetics";

interface ItemPictureProps {
  category: CosmeticCategory;
  id: string;
  /** Across. The 3D die is seen from a corner, and is this wide with its shadow. */
  size: number;
  /** On a blue tile, where the avatar's medal is white. */
  chosen?: boolean;
}

export function ItemPicture({ category, id, size, chosen = false }: ItemPictureProps) {
  if (category === "avatar") return <Medal id={id} size={size} chosen={chosen} />;
  if (category === "board") return <PlainBoard id={id} size={size} />;
  return <StillDie id={id} size={size} />;
}

interface MedalProps {
  /** The avatar's. Null for no face: it has not arrived, or something else is on it. */
  id: string | null;
  size: number;
  /** On a blue tile, where the medal is white. */
  chosen?: boolean;
  /** A green dot at its edge. */
  online?: boolean;
  /** In place of a face. */
  children?: ReactNode;
}

/** A face on a raised medal. */
export function Medal({ id, size, chosen = false, online = false, children }: MedalProps) {
  const edge = Math.max(3, Math.round(size * 0.045));
  const dot = Math.max(13, Math.round(size * 0.27));
  return (
    <View style={{ width: size, borderRadius: size / 2, backgroundColor: chosen ? "#1A2963" : "#0D1117", paddingBottom: edge, marginBottom: -edge }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundImage: chosen ? "linear-gradient(#FFFFFF, #C9D3F2)" : "linear-gradient(#5A6680, #242B38)",
          borderTopWidth: 1.5,
          borderTopColor: chosen ? "#FFFFFF" : "rgba(255,255,255,0.4)",
        }}
      >
        {id === null ? children : <AvatarGlyph id={id} size={Math.round(size * 0.88)} />}
      </View>
      {online ? (
        <View
          style={{
            position: "absolute",
            right: -2.5,
            top: size - dot - 2.5,
            width: dot + 5,
            height: dot + 5,
            borderRadius: dot,
            borderWidth: 2.5,
            borderColor: "#232A36",
            backgroundColor: "#27B361",
            backgroundImage: "linear-gradient(#5DEB93, #27B361)",
          }}
        />
      ) : null}
    </View>
  );
}

function PlainBoard({ id, size }: { id: string; size: number }) {
  const rad = plateRadius(size);
  return (
    <View
      collapsable={false}
      style={{
        width: size,
        height: size,
        borderRadius: rad,
        backgroundColor: "#14181F",
        shadowColor: "#020512",
        shadowOpacity: 0.5,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 5 },
        elevation: 4,
      }}
    >
      <Canvas style={{ width: size, height: size }}>
        <BoardSurface size={size} theme={resolveBoardTheme(id)} />
      </Canvas>
    </View>
  );
}

/** The game's own die, 2D for a player who chose that, lying on a 6. */
function StillDie({ id, size }: { id: string; size: number }) {
  const { width } = DIE_SHAPE[useSettings((s) => s.diceStyle)];
  const board = useSettings((s) => s.boardThemeId);
  // Its shadow falls a little past it.
  const edge = Math.round((size * 0.86) / width);
  return (
    <View collapsable={false} pointerEvents="none" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <LyingDie value={6} size={edge} theme={resolveBoardTheme(board)} skin={resolveDiceSkin(id)} />
    </View>
  );
}
