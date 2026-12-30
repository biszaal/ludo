/**
 * The picture standing on the top edge of a window that starts a game. Quick match
 * shows the player's own die between two pawns; the others show the picture of the
 * Home button that was tapped. Decoration: the title under it says the name.
 */

import { View } from "react-native";
import { Canvas, Group } from "@shopify/react-native-skia";
import { PawnShape } from "./Board";
import { Dice } from "./Dice";
import { HomePiece } from "./HomePiece";
import { ART, type SetupWindow } from "../lib/setupWindow";
import type { BoardTheme } from "../render/boardThemes";
import type { DiceSkin } from "../render/diceSkins";

const PICTURE = { room: "room", ai: "vs", pass: "pass" } as const;

interface SetupArtProps {
  window: SetupWindow;
  /** Against its size in ART. */
  scale: number;
  theme: BoardTheme;
  diceSkin: DiceSkin;
}

export function SetupArt({ window, scale: k, theme, diceSkin }: SetupArtProps) {
  const w = ART[window].w * k;
  if (window !== "quick") return <HomePiece name={PICTURE[window]} width={w} />;
  const die = 67 * k;
  return (
    // collapsable: a flattened parent leaves a Skia canvas inside it blank.
    <View collapsable={false} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: w, height: ART.quick.h * k }}>
      <Canvas style={{ position: "absolute", left: 0, top: 0, width: w, height: ART.quick.h * k }}>
        {([["red", 42], ["yellow", 154]] as const).map(([team, x]) => (
          <Group key={team} transform={[{ translateX: x * k }, { translateY: 65 * k }]}>
            <PawnShape r={30 * k} color={theme.team[team]} />
          </Group>
        ))}
      </Canvas>
      <View style={{ position: "absolute", left: 98 * k - die / 2, top: 82 * k - die / 2 }}>
        <Dice value={6} size={die} theme={theme} skin={diceSkin} still muted />
      </View>
    </View>
  );
}
