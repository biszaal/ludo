/**
 * How loud: the slider on the sound and music keys in Settings.
 *
 * Built on RN core's PanResponder rather than a slider package. The two
 * candidates (@react-native-community/slider, react-native-gesture-handler)
 * are both native modules, and adding one would mean a fresh native build
 * against a scarce EAS quota to ship a control that is a rectangle, a circle
 * and one subtraction.
 *
 * The gesture tracks `where the grip was taken + dx` rather than the absolute
 * `moveX`. Both describe the same finger, but the absolute one has to be
 * turned into a track-relative offset by measuring the view's position on the
 * page, and `measure()` is async — so the first frames of every drag would use
 * a stale offset, which reads as the thumb jumping away from the finger and
 * settling back. The relative form needs no measurement at all.
 */

import { useRef, useState } from "react";
import { PanResponder, Text, View, type LayoutChangeEvent } from "react-native";
import { gripAt, stepVolume, trackFraction, valueFromTouch, volumePercent } from "../lib/sliderMath";
import * as haptics from "../lib/haptics";
import { font, palette, radius } from "../theme";

const TRACK_H = 12;
/** The grip, and its under-edge below it. */
const KNOB = 28;
const KNOB_H = 23;
const EDGE = 3;
/** Room above and below the grip, so that a finger has the 44pt both platforms
 *  ask for. */
const TOUCH_PAD = (44 - KNOB_H - EDGE) / 2;

interface VolumeSliderProps {
  /** What this adjusts, for screen readers — the visible label is the row's. */
  label: string;
  value: number;
  onChange: (v: number) => void;
  /** Called once when the finger lifts, for the channel's audible preview. A
   *  preview on every step would stutter across a drag. */
  onCommit?: () => void;
  /** Mirrors the row's toggle being off: dimmed, and inert to touch. */
  disabled?: boolean;
}

export function VolumeSlider({ label, value, onChange, onCommit, disabled = false }: VolumeSliderProps) {
  const [width, setWidth] = useState(0);

  // Refs, not state: the responder callbacks below are created once and would
  // otherwise close over the first render's values forever.
  const widthRef = useRef(0);
  /** The grip's left edge when the finger landed. */
  const startXRef = useRef(0);
  const lastRef = useRef(value);
  lastRef.current = value;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  /** Move to `next`, ticking only when the step actually changed — a tick per
   *  frame across a drag is a buzz, not feedback. */
  const applyTouch = (next: number): void => {
    if (next === lastRef.current) return;
    lastRef.current = next;
    haptics.tapLight();
    onChangeRef.current(next);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      // Claim the gesture from the ScrollView this sits inside. Without it a
      // horizontal drag that wanders a few pixels vertically is read as a
      // scroll, and the slider lets go mid-adjustment.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        startXRef.current = gripAt(evt.nativeEvent.locationX, lastRef.current, widthRef.current, KNOB);
        applyTouch(valueFromTouch(startXRef.current, widthRef.current - KNOB));
      },
      onPanResponderMove: (_evt, gesture) => {
        applyTouch(valueFromTouch(startXRef.current + gesture.dx, widthRef.current - KNOB));
      },
      onPanResponderRelease: () => onCommitRef.current?.(),
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent): void => {
    const w = e.nativeEvent.layout.width;
    widthRef.current = w;
    setWidth(w);
  };

  const fraction = trackFraction(value);
  const percent = volumePercent(value);
  // The knob's centre rides the fill, so it has to stop half a knob short of
  // each end or it would hang off the rail at 0% and 100%.
  const knobLeft = width > 0 ? fraction * (width - KNOB) : 0;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, opacity: disabled ? 0.4 : 1 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          const dir = e.nativeEvent.actionName === "increment" ? 1 : -1;
          applyTouch(stepVolume(lastRef.current, dir));
        }}
        // Stretch the responder over the padding as well as the track, so the
        // whole 44pt is live and not just what is drawn.
        style={{ flex: 1, paddingVertical: TOUCH_PAD, justifyContent: "center" }}
        {...responder.panHandlers}
      >
        <View onLayout={onLayout} pointerEvents="none" style={{ height: KNOB_H + EDGE, justifyContent: "center" }}>
          <View style={{ height: TRACK_H, borderRadius: radius.pill, backgroundColor: "#1A2A70", borderTopWidth: 1.5, borderTopColor: "rgba(0,0,0,0.35)", overflow: "hidden" }}>
            <View style={{ width: knobLeft + KNOB / 2, height: "100%", backgroundColor: palette.porcelain }} />
          </View>
          <View style={{ position: "absolute", left: knobLeft, width: KNOB, borderRadius: 9, backgroundColor: "#97A0B0", paddingBottom: EDGE }}>
            <View style={{ height: KNOB_H, borderRadius: 9, backgroundImage: "linear-gradient(#FFFFFF, #D9DFEA)" }} />
          </View>
        </View>
      </View>
      <Text
        // The slider says it already.
        accessibilityElementsHidden
        importantForAccessibility="no"
        // Mono and fixed-width: a proportional face reflows the row as the
        // number goes 9 → 10 → 100, and the track would breathe under the finger.
        maxFontSizeMultiplier={1.1}
        style={{ fontFamily: font.mono, fontSize: 13, color: palette.porcelain, width: 28, textAlign: "right" }}
      >
        {percent}
      </Text>
    </View>
  );
}
