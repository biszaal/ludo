/**
 * Home picture name -> shipped file. Split from lib/homeArt.ts so that module
 * stays free of binary imports and usable from the Node test suite.
 *
 * The require() calls must stay literal: Metro resolves them at bundle time. The
 * pictures are drawn by scripts/home3d/render.mjs.
 */

import type { ImageSourcePropType } from "react-native";
import type { HomePicture } from "../lib/homeArt";

export const HOME_IMAGES: Record<HomePicture, ImageSourcePropType> = {
  chestShut: require("../../assets/images/home/chestShut.webp"),
  chestOpen: require("../../assets/images/home/chestOpen.webp"),
  vs: require("../../assets/images/home/vs.webp"),
  pass: require("../../assets/images/home/pass.webp"),
  room: require("../../assets/images/home/room.webp"),
  home: require("../../assets/images/home/home.webp"),
  shop: require("../../assets/images/home/shop.webp"),
  friends: require("../../assets/images/home/friends.webp"),
  you: require("../../assets/images/home/you.webp"),
  coin: require("../../assets/images/home/coin.webp"),
  gem: require("../../assets/images/home/gem.webp"),
  gear: require("../../assets/images/home/gear.webp"),
};
