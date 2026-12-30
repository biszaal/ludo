/** A tick made of two edges of a turned box: no canvas for so small a mark. */

import { View } from "react-native";

export function Tick({ size, color }: { size: number; color: string }) {
  const line = Math.max(2, size * 0.17);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          width: size * 0.86,
          height: size * 0.48,
          marginTop: -size * 0.2,
          borderLeftWidth: line,
          borderBottomWidth: line,
          borderColor: color,
          borderRadius: line / 3,
          transform: [{ rotate: "-45deg" }],
        }}
      />
    </View>
  );
}
