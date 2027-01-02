/**
 * Tactile primary/secondary button. Fill buttons are raised game pieces: a face
 * over a darker under-edge, light catching the top. Pressing seats the piece
 * into the table (the edge collapses; total height never changes, so siblings
 * don't shift). Ghost stays a quiet flat outline.
 *
 * Two scales. The default is a page CTA. `compact` is the in-row scale: two
 * page-scale buttons (52pt tall, 24pt of padding a side) cannot share a list
 * row with an avatar and a name on a small phone — the label ends up wrapping
 * mid-word. Compact still clears a 44pt tap target once the under-edge counts.
 *
 * `working` is the pressed button's own "on it" state while its request is in
 * flight: it keeps its colour, takes no second tap and breathes a sheen (see
 * WorkingSheen). Pass the doing-word as the label ("Claiming…"). Use
 * `disabled` for the OTHER buttons that must wait meanwhile.
 */

import { Pressable, Text, View } from "react-native";
import { depth, font, palette, radius, shade, space } from "../theme";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { WorkingSheen } from "./WorkingSheen";

interface ButtonProps {
  label: string;
  onPress: () => void;
  /** Fill color. Defaults to Porcelain (neutral primary). */
  color?: string;
  textColor?: string;
  variant?: "fill" | "ghost";
  disabled?: boolean;
  /** Row scale: shorter, tighter, smaller label. Use inside list rows. */
  compact?: boolean;
  /** This button's request is in flight. Takes precedence over `disabled`. */
  working?: boolean;
}

export function Button({
  label,
  onPress,
  color = palette.porcelain,
  textColor = palette.feltCharcoal,
  variant = "fill",
  disabled = false,
  compact = false,
  working = false,
}: ButtonProps) {
  // Working takes no tap either, but it must not LOOK disabled.
  const inert = disabled || working;
  const greyed = disabled && !working;
  const faceHeight = compact ? 40 : 52;
  const padX = compact ? space.md : space.xl;
  // Never wrap a label, and cap how far accessibility text scaling can push a
  // compact chip — it shares its row, so it cannot grow without eating the name.
  // A label too long for its button (half-width ones, in some languages) gets
  // smaller rather than losing its end.
  const labelProps = {
    numberOfLines: 1 as const,
    adjustsFontSizeToFit: true,
    minimumFontScale: 0.7,
    ...(compact ? { maxFontSizeMultiplier: 1.4 } : {}),
  };
  const labelSize = compact ? 14 : 16;
  if (variant === "ghost") {
    return (
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          playSound("tap");
          tapLight();
        }}
        disabled={inert}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: inert, busy: working }}
        style={({ pressed }) => ({
          minWidth: 44,
          minHeight: faceHeight + depth.edge, // match a fill button's total height
          paddingHorizontal: padX,
          borderRadius: radius.md,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1,
          borderColor: palette.hairline,
          overflow: "hidden",
          opacity: pressed ? 0.85 : 1,
        })}
      >
        {working ? <WorkingSheen color={palette.porcelain} /> : null}
        <Text
          {...labelProps}
          style={{ fontFamily: font.semibold, fontSize: labelSize, color: greyed ? palette.mutedSteel : palette.porcelain }}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  const face = greyed ? palette.liftedSlate : color;
  const edge = shade(face, -0.45);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
      style={{ minWidth: 44, minHeight: 44 }}
      disabled={inert}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inert, busy: working }}
    >
      {({ pressed }) => {
        const down = pressed && !inert;
        return (
          <View
            style={{
              borderRadius: radius.md,
              backgroundColor: edge,
              paddingBottom: down ? 1 : depth.edge,
              marginTop: down ? depth.edge - 1 : 0,
              ...(greyed ? {} : depth.shadow),
            }}
          >
            <View
              style={{
                minHeight: faceHeight,
                paddingHorizontal: padX,
                borderRadius: radius.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: face,
                borderTopWidth: 1,
                borderTopColor: depth.highlight,
                overflow: "hidden",
              }}
            >
              {/* The label's own colour contrasts with any face, so it makes a
                  sheen that reads on porcelain and on gold alike. */}
              {working ? <WorkingSheen color={textColor} /> : null}
              <Text
                {...labelProps}
                style={{ fontFamily: font.semibold, fontSize: labelSize, color: greyed ? palette.mutedSteel : textColor }}
              >
                {label}
              </Text>
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}
