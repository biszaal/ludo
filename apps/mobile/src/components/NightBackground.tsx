/** Behind the end of a game: the table's blue going down into the dark, and a light behind
 *  the card in the colour of what happened. */

import { View } from "react-native";
import { useLayout } from "../lib/useLayout";
import { palette } from "../theme";

const LIGHT = { gold: "255,205,92", silver: "150,180,255", bronze: "235,170,120", green: "70,200,130" } as const;
const STRENGTH = { gold: 0.3, silver: 0.26, bronze: 0.24, green: 0.2 } as const;
export type NightLight = keyof typeof LIGHT;

export function NightBackground({ light }: { light: NightLight }) {
  const { scale } = useLayout();
  const size = Math.round(330 * scale);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        backgroundColor: palette.tableBlueDeep,
        backgroundImage: `radial-gradient(ellipse ${size}px ${size}px at 50% 30%, rgba(${LIGHT[light]},${STRENGTH[light]}), rgba(${LIGHT[light]},0)), linear-gradient(${palette.tableBlue}, ${palette.tableBlueDeep} 55%, ${palette.feltCharcoal})`,
      }}
    />
  );
}
