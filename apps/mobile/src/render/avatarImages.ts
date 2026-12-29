/**
 * Avatar id -> shipped picture. Split from avatars.ts so that module stays free of
 * binary imports and usable from the Node test suite.
 *
 * The require() calls must stay literal: Metro resolves them statically at
 * bundle time, so a computed path would bundle nothing and blank every avatar.
 * The pictures are drawn by scripts/gen-avatars.mjs — add an id there and here.
 */

import type { ImageSourcePropType } from "react-native";
import { resolveAvatarId, type AvatarId } from "./avatars";

const AVATAR_IMAGES: Record<AvatarId, ImageSourcePropType> = {
  leo: require("../../assets/images/avatars/leo.webp"),
  ribbit: require("../../assets/images/avatars/ribbit.webp"),
  zara: require("../../assets/images/avatars/zara.webp"),
  sunny: require("../../assets/images/avatars/sunny.webp"),
  coco: require("../../assets/images/avatars/coco.webp"),
  bao: require("../../assets/images/avatars/bao.webp"),
  chiku: require("../../assets/images/avatars/chiku.webp"),
  mochi: require("../../assets/images/avatars/mochi.webp"),
  rex: require("../../assets/images/avatars/rex.webp"),
  nina: require("../../assets/images/avatars/nina.webp"),
  milo: require("../../assets/images/avatars/milo.webp"),
  ivy: require("../../assets/images/avatars/ivy.webp"),
  pip: require("../../assets/images/avatars/pip.webp"),
  rusty: require("../../assets/images/avatars/rusty.webp"),
  gaju: require("../../assets/images/avatars/gaju.webp"),
  ace: require("../../assets/images/avatars/ace.webp"),
  ruby: require("../../assets/images/avatars/ruby.webp"),
  bruno: require("../../assets/images/avatars/bruno.webp"),
  kito: require("../../assets/images/avatars/kito.webp"),
  sheru: require("../../assets/images/avatars/sheru.webp"),
  hoot: require("../../assets/images/avatars/hoot.webp"),
  momo: require("../../assets/images/avatars/momo.webp"),
  tashi: require("../../assets/images/avatars/tashi.webp"),
  yakku: require("../../assets/images/avatars/yakku.webp"),
  bolt: require("../../assets/images/avatars/bolt.webp"),
  rana: require("../../assets/images/avatars/rana.webp"),
  laurel: require("../../assets/images/avatars/laurel.webp"),
  mira: require("../../assets/images/avatars/mira.webp"),
  sylva: require("../../assets/images/avatars/sylva.webp"),
  saga: require("../../assets/images/avatars/saga.webp"),
  "prince-ribbit": require("../../assets/images/avatars/prince-ribbit.webp"),
  draco: require("../../assets/images/avatars/draco.webp"),
  diya: require("../../assets/images/avatars/diya.webp"),
  shadow: require("../../assets/images/avatars/shadow.webp"),
  pharo: require("../../assets/images/avatars/pharo.webp"),
  maharaja: require("../../assets/images/avatars/maharaja.webp"),
  regis: require("../../assets/images/avatars/regis.webp"),
  rani: require("../../assets/images/avatars/rani.webp"),
  raja: require("../../assets/images/avatars/raja.webp"),
  lotl: require("../../assets/images/avatars/lotl.webp"),
  nova: require("../../assets/images/avatars/nova.webp"),
  onyx: require("../../assets/images/avatars/onyx.webp"),
  "onyx-ii": require("../../assets/images/avatars/onyx-ii.webp"),
  pixie: require("../../assets/images/avatars/pixie.webp"),
  frost: require("../../assets/images/avatars/frost.webp"),
  astra: require("../../assets/images/avatars/astra.webp"),
  vega: require("../../assets/images/avatars/vega.webp"),
  selene: require("../../assets/images/avatars/selene.webp"),
  mayur: require("../../assets/images/avatars/mayur.webp"),
  solis: require("../../assets/images/avatars/solis.webp"),
  ember: require("../../assets/images/avatars/ember.webp"),
  himal: require("../../assets/images/avatars/himal.webp"),
};

/** The image for any stored id, legacy slugs and unknowns included. */
export function avatarImage(id: string | null | undefined): ImageSourcePropType {
  return AVATAR_IMAGES[resolveAvatarId(id)];
}
