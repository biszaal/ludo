/** A switch sunk into the key it belongs to, with a grip that slides: green when on. The key
 *  takes the press and tells a screen reader what it is. */

import { View } from "react-native";

export function GripSwitch({ on }: { on: boolean }) {
  return (
    <View style={{ width: 58, height: 33, borderRadius: 12, backgroundColor: on ? "#1F7D48" : "#0E1218", borderTopWidth: 1.5, borderTopColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: on ? "flex-end" : "flex-start", paddingHorizontal: 4 }}>
      <View style={{ width: 25, borderRadius: 9, backgroundColor: on ? "#97A0B0" : "#5C6574", paddingBottom: 3 }}>
        <View style={{ height: 21, borderRadius: 9, backgroundImage: on ? "linear-gradient(#FFFFFF, #DDE3EC)" : "linear-gradient(#C6CDD9, #99A2B2)" }} />
      </View>
    </View>
  );
}
