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
  classic: require("../../assets/images/home/classic.webp"),
  blitz: require("../../assets/images/home/blitz.webp"),
  frenzy: require("../../assets/images/home/frenzy.webp"),
  free: require("../../assets/images/home/free.webp"),
  coins1: require("../../assets/images/home/coins1.webp"),
  coins2: require("../../assets/images/home/coins2.webp"),
  coins3: require("../../assets/images/home/coins3.webp"),
  hoard: require("../../assets/images/home/hoard.webp"),
  people2: require("../../assets/images/home/people2.webp"),
  people3: require("../../assets/images/home/people3.webp"),
  people4: require("../../assets/images/home/people4.webp"),
  bots2: require("../../assets/images/home/bots2.webp"),
  bots3: require("../../assets/images/home/bots3.webp"),
  bots4: require("../../assets/images/home/bots4.webp"),
  day1: require("../../assets/images/home/day1.webp"),
  day2: require("../../assets/images/home/day2.webp"),
  day3: require("../../assets/images/home/day3.webp"),
  day4: require("../../assets/images/home/day4.webp"),
  day5: require("../../assets/images/home/day5.webp"),
  day6: require("../../assets/images/home/day6.webp"),
  gems1: require("../../assets/images/home/gems1.webp"),
  gems2: require("../../assets/images/home/gems2.webp"),
  gems3: require("../../assets/images/home/gems3.webp"),
  adScreen: require("../../assets/images/home/adScreen.webp"),
  sound: require("../../assets/images/home/sound.webp"),
  music: require("../../assets/images/home/music.webp"),
  buzz: require("../../assets/images/home/buzz.webp"),
  moves: require("../../assets/images/home/moves.webp"),
  letter: require("../../assets/images/home/letter.webp"),
  bell: require("../../assets/images/home/bell.webp"),
  bars: require("../../assets/images/home/bars.webp"),
  globe: require("../../assets/images/home/globe.webp"),
  book: require("../../assets/images/home/book.webp"),
  write: require("../../assets/images/home/write.webp"),
  cup: require("../../assets/images/home/cup.webp"),
  safe: require("../../assets/images/home/safe.webp"),
  clock: require("../../assets/images/home/clock.webp"),
  gift: require("../../assets/images/home/gift.webp"),
  add: require("../../assets/images/home/add.webp"),
  seatRed: require("../../assets/images/home/seatRed.webp"),
  seatGreen: require("../../assets/images/home/seatGreen.webp"),
  seatYellow: require("../../assets/images/home/seatYellow.webp"),
  seatBlue: require("../../assets/images/home/seatBlue.webp"),
  seatFree: require("../../assets/images/home/seatFree.webp"),
};
