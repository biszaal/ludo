/**
 * The mode row of a window that starts a game. Two modes say their rule on the tile;
 * three have no room for it, so the chosen one's rule goes under the row. Renders
 * nothing when there is only one mode to pick, so a window whose server has not
 * opened Blitz looks as it did before modes existed.
 */

import { FitPiece, PictureTile } from "./PictureTile";
import { Choice, Note, TileRow } from "./SetupParts";
import { tileWidth, type SetupFit } from "../lib/setupWindow";
import type { Variant } from "../lib/standings";
import { useT } from "../i18n";

/** The rule in three words. Frenzy is only ever one of three, so it has none. */
const SHORT: Partial<Record<Variant, "mode.classicShort" | "mode.blitzShort">> = {
  classic: "mode.classicShort",
  blitz: "mode.blitzShort",
};

interface ModePickerProps<V extends Variant> {
  fit: SetupFit;
  options: readonly V[];
  value: V;
  onChange: (value: V) => void;
}

export function ModePicker<V extends Variant>({ fit, options, value, onChange }: ModePickerProps<V>) {
  const t = useT();
  if (options.length < 2) return null;
  const wide = options.length === 2;
  return (
    <>
      <Choice fit={fit} label={t("mode.label")}>
        <TileRow fit={fit}>
          {options.map((v) => (
            <PictureTile
              key={v}
              picture={(box) => <FitPiece name={v} box={box} />}
              label={t(`mode.${v}`)}
              detail={wide ? SHORT[v] && t(SHORT[v]) : undefined}
              wide={wide}
              width={tileWidth(fit.inner, options.length, fit.gap)}
              height={wide ? fit.tile.modeWide : fit.tile.modeTall}
              scale={fit.scale}
              selected={v === value}
              onPress={() => onChange(v)}
            />
          ))}
        </TileRow>
      </Choice>
      {wide ? null : <Note fit={fit}>{t(`mode.${value}Hint`)}</Note>}
    </>
  );
}
