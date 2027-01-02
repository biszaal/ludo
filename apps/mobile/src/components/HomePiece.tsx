/**
 * One of the ready-made 3D pieces (scripts/home3d): the chest, the mode tiles'
 * pictures, the bottom bar, the coin, the gem, the gear. Decoration: whatever it
 * sits on carries the name a screen reader says.
 */

import { Image, type ImageStyle, type StyleProp } from "react-native";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { HOME_IMAGES } from "../render/homeImages";

export function HomePiece({ name, width, style }: { name: HomePicture; width: number; style?: StyleProp<ImageStyle> }) {
  const [w, h] = PICTURE_SIZE[name];
  return (
    <Image
      source={HOME_IMAGES[name]}
      style={[{ width, height: (width * h) / w }, style]}
      resizeMode="contain"
      fadeDuration={0}
      accessible={false}
    />
  );
}

/** The same by its height, for a mark beside words. */
export function TallPiece({ name, height }: { name: HomePicture; height: number }) {
  const [w, h] = PICTURE_SIZE[name];
  return <HomePiece name={name} width={(height * w) / h} />;
}

/** The same, fitted into a square: for a coin or a gem that stands in for a letter. */
export function SquarePiece({ name, size }: { name: HomePicture; size: number }) {
  return <Image source={HOME_IMAGES[name]} style={{ width: size, height: size }} resizeMode="contain" fadeDuration={0} accessible={false} />;
}
