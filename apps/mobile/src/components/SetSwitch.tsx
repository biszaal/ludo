/** The switch that adds the matching die or board, at the price of the set. */

import { Pressable, Text, View } from "react-native";
import { ItemPicture } from "./ItemPicture";
import { ChosenRim } from "./PictureTile";
import { inWords } from "./Price";
import { Slab } from "./Slab";
import { Tick } from "./Tick";
import type { PriceCurrency, SetOffer } from "../lib/cosmetics";
import { formatCompact } from "../lib/format";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const RAD = 18;
const EDGE = 5;

interface SetSwitchProps {
  set: SetOffer;
  currency: PriceCurrency;
  on: boolean;
  scale: number;
  disabled: boolean;
  /** Beside the key, in few words. */
  short?: boolean;
  height: number;
  onChange: (on: boolean) => void;
}

export function SetSwitch({ set, currency, on, scale, disabled, short = false, height, onChange }: SetSwitchProps) {
  const t = useT();
  const die = set.other === "dice";
  const whole = t(die ? "shop.addDie" : "shop.addBoard");
  const saves = t("shop.saves", { amount: inWords(set.saving, currency) });
  const box = (short ? 22 : 26) * scale;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`${whole}, ${saves}`}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={() => onChange(!on)}
    >
      {({ pressed }) => (
        <Slab
          rad={RAD}
          edge={EDGE}
          tone={on ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{ minHeight: height - EDGE, flexDirection: "row", alignItems: "center", gap: (short ? 6 : 10) * scale, paddingVertical: 4, paddingLeft: (short ? 6 : 12) * scale, paddingRight: (short ? 9 : 12) * scale }}
        >
          <ItemPicture category={set.other} id={set.item.id} size={Math.round((short ? 38 : die ? 44 : 42) * scale)} />
          <View style={{ flex: 1, gap: 2 }}>
            <Words size={(short ? 13.5 : 14.5) * scale} lines={short ? 1 : 2}>{short ? t(die ? "shop.plusDie" : "shop.plusBoard") : whole}</Words>
            <Words size={(short ? 11.5 : 12.5) * scale} lines={1} quiet={!on}>{short ? t("shop.save", { n: formatCompact(set.saving) }) : saves}</Words>
          </View>
          <View style={{ width: box, height: box, borderRadius: box * 0.34, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#FFFFFF" : "#11151B", borderTopWidth: on ? 0 : 1.5, borderTopColor: "#080A0E" }}>
            {on ? <Tick size={box * 0.62} color="#3551BE" /> : null}
          </View>
          {on ? <ChosenRim rad={RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
}

function Words({ size, lines, quiet, children }: { size: number; lines: number; quiet?: boolean; children: string }) {
  const detail = quiet !== undefined;
  return (
    <Text
      numberOfLines={lines}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={1.15}
      style={{ fontFamily: detail ? font.medium : font.semibold, fontSize: size, color: quiet ? palette.mutedSteel : detail ? "#E6ECFF" : palette.porcelain }}
    >
      {children}
    </Text>
  );
}
