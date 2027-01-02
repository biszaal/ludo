/**
 * Shared text field, so inputs stop being styled ad-hoc per screen. The room
 * code has its own (CodeField).
 */

import { TextInput, type TextInputProps } from "react-native";
import { WELL } from "./Slab";
import { font, palette, radius } from "../theme";

interface FieldProps extends TextInputProps {
  focused?: boolean;
  /** Pressed into a raised card instead of lying on it. */
  sunken?: boolean;
}

export function Field({ focused = false, sunken = false, style, ...rest }: FieldProps) {
  return (
    <TextInput
      placeholderTextColor={palette.mutedSteel}
      {...rest}
      style={[
        {
          minHeight: 56,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: focused ? palette.porcelain : palette.hairline,
          backgroundColor: palette.raisedSlate,
          color: palette.porcelain,
          paddingHorizontal: 16,
          fontFamily: font.regular,
          fontSize: 16,
          // Always named, 0 included: iOS hands a closed text box on to the next
          // one with its old spacing still set.
          letterSpacing: 0,
        },
        sunken && { ...WELL, minHeight: 52, borderRadius: 15, borderColor: focused ? palette.porcelain : "transparent", fontFamily: font.semibold },
        style,
      ]}
    />
  );
}
