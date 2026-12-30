/**
 * The control panel in Settings: how tall its keys are, and how many stand in a row.
 * Pure, so the promise that a normal phone shows all of it without scrolling is kept by a
 * test (__tests__/panel.test.ts).
 */

/** Above the page's title, and the title's row with the space under it. */
export const PANEL_TOP = 8;
export const PANEL_HEAD = 54;
/** Shorter screens than this can't hold the tall keys without scrolling. */
const SHORT = 840;

export interface PanelFit {
  slim: boolean;
  /** Between keys, both ways. */
  gap: number;
  /** Heights, under-edge included: sound and music, a small key, the dice, Delete account. */
  volume: number;
  key: number;
  dice: number;
  remove: number;
  /** The version, and the space above and below it. */
  version: number;
  /** Their pictures. */
  volumeArt: number;
  keyArt: number;
  die: number;
}

export function panelFit({ height, scale }: { height: number; scale: number }): PanelFit {
  const slim = height < SHORT;
  const size = (normal: number, short: number) => Math.round((slim ? short : normal) * scale);
  return {
    slim,
    gap: size(10, 10),
    volume: size(144, 136),
    key: size(103, 98),
    dice: size(110, 108),
    remove: size(46, 44),
    version: size(30, 30),
    volumeArt: size(64, 56),
    keyArt: size(52, 44),
    die: size(42, 40),
  };
}

/** Three to a row; four are two and two, so that none stands alone. */
export function inRows(count: number): number[] {
  if (count === 4) return [2, 2];
  const rows: number[] = [];
  for (let left = count; left > 0; left -= 3) rows.push(Math.min(3, left));
  return rows;
}

/** From the sound keys down to the version. */
export function panelHeight(fit: PanelFit, { keys, doors }: { keys: number; doors: number }): number {
  const small = inRows(keys).length + inRows(doors).length;
  const rows = small + 3; // sound and music, the dice, Delete account
  return fit.volume + small * fit.key + fit.dice + fit.remove + (rows - 1) * fit.gap + fit.version;
}

/** A window with one picture on its top edge: how tall it is, and how it sits on the card. */
export function windowArt({ height, scale }: { height: number; scale: number }, tall = 132) {
  const slim = height < 700;
  const art = Math.round((slim ? tall * 0.79 : tall) * scale);
  // 56% of it stands above the card, like what is being bought in the shop.
  const inside = Math.round(art * 0.44);
  return { slim, art, inside, gap: (slim ? 8 : 10) * scale, padTop: inside + (slim ? 12 : 16) * scale, padBottom: (slim ? 13 : 16) * scale };
}
