/**
 * A raised card in the middle of the screen: the title, a part that scrolls when it
 * must, and below that the key that does the thing, always in reach. The windows that
 * start a game, the daily bonus and buying are all this card.
 *
 * A picture may stand on its top edge. It sits beside the card and not in it, so the
 * card can clip its scrolling part without cutting the picture. The two arrive as one
 * piece.
 */

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Pressable, ScrollView, Text, View, type ScrollViewInstance, type ViewStyle } from "react-native";
import Animated, { Easing, ZoomIn, ZoomOut } from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { BackChevron } from "./ScreenHeader";
import { CloseGlyph, Overlay, usePresented } from "./Sheet";
import { Slab } from "./Slab";
import { arrive } from "../lib/arrive";
import { focusOut } from "../lib/screenMotion";
import { useLayout } from "../lib/useLayout";
import { CARD_EDGE, CARD_MARGIN, CARD_PAD, LINE, WINDOW_AIR } from "../lib/setupWindow";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const RAD = 30;
/** Room inside the scrolling part for the last piece's shadow. */
const TAIL = 6;
/** The card's light top edge. */
const RIM = 2;

interface RaisedWindowProps {
  title: string;
  /** A quieter line under it. */
  subtitle?: string;
  onClose: () => void;
  /** Back to the step before this one. The same round key as the close, on the left. */
  onBack?: () => void;
  /** Tablets draw everything larger. */
  scale: number;
  /** Between the lines of the card, above the title, and below the last line. */
  gap: number;
  padTop: number;
  padBottom: number;
  /** The picture on the top edge, and how much of its height hangs into the card. */
  art?: { node: ReactNode; height: number; inside: number };
  /** Drawn over the card from its top left corner, and not cut by its edges. */
  corner?: ReactNode;
  /** Over the whole screen, taking no presses. */
  over?: ReactNode;
  /** Kept below the scrolling part. */
  footer?: ReactNode;
  /** It opens the next screen: it leaves as the screen under it does, in step with it.
   *  Any other window shrinks away, which in front of a changing screen looks like a jolt. */
  fades?: boolean;
  /** The window has a text field. */
  keyboardAvoiding?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children: ReactNode;
}

export function RaisedWindow(props: RaisedWindowProps) {
  const { title, subtitle, onClose, onBack, scale, gap, padTop, padBottom, art, corner, over, footer, fades = false, keyboardAvoiding = false, scrollRef, children } = props;
  const t = useT();
  const { insets, maxWidth } = useLayout();
  const { height } = useSafeAreaFrame();
  /** There is more to scroll to, above and below what shows. */
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);
  const at = useRef({ y: 0, seen: 0, all: 0 });
  const look = (next: Partial<typeof at.current>) => {
    const { y, seen, all } = Object.assign(at.current, next);
    setAbove(y > 2);
    setBelow(seen > 0 && all - seen - y > TAIL + 2);
  };

  usePresented(
    <>
      <Overlay
        onClose={onClose}
        keyboardAvoiding={keyboardAvoiding}
        spare={insets.bottom}
        anchor={{
          position: "absolute",
          left: 0,
          right: 0,
          top: insets.top,
          bottom: 0,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: CARD_MARGIN,
        }}
      >
        <Animated.View
          needsOffscreenAlphaCompositing
          // From 1% and not from nothing, for the reason in Sheet.tsx.
          entering={arrive(ZoomIn.duration(180).easing(Easing.out(Easing.cubic)).withInitialValues({ transform: [{ scale: 0.01 }] }))}
          exiting={fades ? focusOut : ZoomOut.duration(140)}
          pointerEvents="box-none"
          style={{
            width: "100%",
            maxWidth,
            maxHeight: height - insets.top - insets.bottom - WINDOW_AIR,
            marginTop: WINDOW_AIR / 2,
            marginBottom: insets.bottom + WINDOW_AIR / 2,
            flexShrink: 1,
            alignItems: "center",
          }}
        >
          {/* Higher than the card's elevation, or Android draws it behind. It takes its own
              presses, so tapping the picture doesn't close the window as the backdrop does. */}
          {art ? (
            <View
              collapsable={false}
              onStartShouldSetResponder={() => true}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ zIndex: 2, elevation: 20, height: art.height, marginBottom: -art.inside }}
            >
              {art.node}
            </View>
          ) : null}

          <View
            style={{
              width: "100%",
              flexShrink: 1,
              borderRadius: RAD,
              backgroundColor: "#090C11",
              paddingBottom: CARD_EDGE,
              shadowColor: "#000",
              shadowOpacity: 0.5,
              shadowRadius: 22,
              shadowOffset: { width: 0, height: 16 },
              elevation: 12,
            }}
          >
            <View
              style={{
                flexShrink: 1,
                borderRadius: RAD,
                // Lines scrolling away stay inside the round corners.
                overflow: "hidden",
                backgroundImage: "linear-gradient(#2A3242, #191E27)",
                borderTopWidth: RIM,
                borderTopColor: "rgba(255,255,255,0.16)",
                paddingTop: padTop - RIM,
                paddingHorizontal: CARD_PAD,
                paddingBottom: padBottom,
                gap,
              }}
            >
              {/* The way back hangs lower than the title, over the first line under it. */}
              <View style={{ minHeight: LINE.title * scale, justifyContent: "center", paddingHorizontal: 34, marginBottom: onBack ? 6 : 0 }}>
                {/* No line height: with one, Android drops the last word of a Hindi, Nepali or Bengali title. */}
                <Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  maxFontSizeMultiplier={1.2}
                  style={{ fontFamily: font.display, fontSize: 22.5 * scale, color: palette.porcelain, textAlign: "center" }}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.medium, fontSize: 14 * scale, color: palette.mutedSteel, textAlign: "center", marginTop: 2 }}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {/* Runs to the card's sides and pads itself, so no tile's shadow or edge is cut. */}
              <View style={{ flexShrink: 1, marginHorizontal: -CARD_PAD, marginBottom: -TAIL }}>
                <ScrollView
                  ref={scrollRef}
                  style={{ flexShrink: 1 }}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  scrollEventThrottle={32}
                  onScroll={(e) => look({ y: e.nativeEvent.contentOffset.y })}
                  onLayout={(e) => look({ seen: e.nativeEvent.layout.height })}
                  onContentSizeChange={(_, all) => look({ all })}
                  contentContainerStyle={{ gap, paddingHorizontal: CARD_PAD, paddingBottom: TAIL }}
                >
                  {children}
                </ScrollView>
                {above ? <Fade style={{ top: 0, height: 18, backgroundImage: "linear-gradient(#262D3C, rgba(38,45,60,0))" }} /> : null}
                {below ? <Fade style={{ bottom: 0, height: 34, backgroundImage: "linear-gradient(rgba(27,32,42,0), #1B202A)" }} /> : null}
              </View>
              {footer}
              {onBack ? (
                <CornerKey label={t("common.back")} side="left" onPress={onBack}>
                  <BackChevron size={15} />
                </CornerKey>
              ) : null}
              <CornerKey label={t("common.close")} side="right" onPress={onClose}>
                <CloseGlyph size={14} color="#C3CBD8" />
              </CornerKey>
            </View>
            {corner ? (
              <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, elevation: 20 }}>
                {corner}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </Overlay>
      {over}
    </>,
    onClose,
  );
  return null;
}

/** The round keys in the card's top corners. */
function CornerKey({ label, side, onPress, children }: { label: string; side: "left" | "right"; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={{ position: "absolute", [side]: 14, top: 12 }}>
      {({ pressed }) => (
        <Slab rad={19} edge={3} tone="tile" pressed={pressed} faceStyle={{ width: 38, height: 38, alignItems: "center", justifyContent: "center", paddingRight: side === "left" ? 2 : 0 }}>
          {children}
        </Slab>
      )}
    </Pressable>
  );
}

/** Lines leaving the scrolling part fade into the card. */
function Fade({ style }: { style: ViewStyle }) {
  return <View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0 }, style]} />;
}
