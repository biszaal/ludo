/**
 * The shader that colours the pawn's light (render/pieceLight.ts) with a team
 * colour. Apart from render/pawnSprite.ts, and free of Skia, so that a test can
 * compile it: a shader that does not compile is a board with no pawns on it.
 */

/** Samples each way inside one pixel of a sprite, at most. */
export const PAWN_SAMPLES = 4;

export const PAWN_SKSL = `
uniform shader light;
uniform float3 team;    // the colour, in linear light
uniform float tile;     // width of one tile of the light, in its pixels
uniform float ratio;    // light pixels to one sprite pixel
uniform float samples;  // each way

// Bright light rolls off towards white instead of clipping to a flat patch.
float3 roll(float3 v) {
  return mix(v, 0.75 + 0.25 * (1.0 - exp((0.75 - v) / 0.25)), step(0.75, v));
}

float3 toScreen(float3 v) {
  v = clamp(v, 0.0, 1.0);
  return mix(v * 12.92, 1.055 * pow(v, float3(1.0 / 2.4)) - 0.055, step(0.0031308, v));
}

half4 main(float2 at) {
  float2 from = floor(at);
  float4 sum = float4(0.0);
  for (int j = 0; j < ${PAWN_SAMPLES}; j++) {
    for (int i = 0; i < ${PAWN_SAMPLES}; i++) {
      if (float(i) < samples && float(j) < samples) {
        float2 p = (from + (float2(float(i), float(j)) + 0.5) / samples) * ratio;
        float3 lit = float3(light.eval(p).rgb);
        float edge = 0.62 * float(light.eval(p + float2(tile, 0.0)).r);
        float3 v = roll(team * lit.r * 1.8) + lit.g * 0.85;
        sum += float4(v * lit.b + team * 0.1 * edge, lit.b + edge);
      }
    }
  }
  if (sum.a <= 0.0) return half4(0.0);
  float a = min(1.0, sum.a / (samples * samples));
  return half4(half3(toScreen(sum.rgb / sum.a) * a), half(a));
}`;

/** "#RRGGBB" as linear light, 0 to 1 a channel. */
export function linearRGB(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = (byte: number) => {
    const v = byte / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}
