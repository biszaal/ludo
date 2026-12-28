/**
 * A gift with a note: a letter comes out of its envelope, then what is in it.
 * The title, the message, the signature and the amounts are the note's own
 * (lib/gifts.ts); only the button and the coins line belong to the app.
 *
 * The coins were paid when the gift was sent, so however the card is closed
 * (Collect, the backdrop, Back) the gift is the player's. `onClose` gets where
 * the amounts were on screen, for the flight up to the wallet.
 *
 * The letter has no line height on purpose: a message may be in Hindi, Nepali
 * or Bengali, and Android has cut the last word of those when one is set.
 *
 * With reduced motion the envelope is already open, the amounts are already
 * whole and nothing moves.
 */

import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Canvas, Circle, Group, Path, RoundedRect } from "@shopify/react-native-skia";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { CoinGlyph } from "./CoinsPill";
import { GemGlyph } from "./GemGlyph";
import type { Currency, GiftNote } from "../lib/gifts";
import { countUpAt, GIFT_COUNT_MS, steady } from "../lib/countUp";
import { formatExact } from "../lib/format";
import { playSound } from "../lib/sound";
import { win as winHaptic } from "../lib/haptics";
import { useFullMotion } from "../lib/useMotion";
import { useLayout } from "../lib/useLayout";
import { font, palette, shade, space } from "../theme";
import { useT } from "../i18n";

export type ViewRef = ComponentRef<typeof View>;
export type Point = { x: number; y: number };
/** Where each amount was on screen; a currency the gift does not have is absent. */
export type PrizePoints = Partial<Record<Currency, Point>>;

/** The envelope, before the tablet scale. */
const W = 220;
const H = 92;
const FLAP_H = 74;
const SEAL = 44;

/** What happens when, in ms from the card appearing. The amounts pop in
 *  as "+0" and only then start to climb, or the climb is lost in the pop. */
const T = { seal: 620, flap: 780, letter: 1080, prizes: 1600, count: 1970, land: 1970 + GIFT_COUNT_MS };

/** The middle of a view in window coordinates; null when it is not on screen. */
export function centreOf(view: ViewRef | null): Point | null {
  const r = view?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
}

export function GiftNoteSheet({ note, onClose }: { note: GiftNote; onClose: (from: PrizePoints) => void }) {
  const t = useT();
  const { scale: k } = useLayout();
  const full = useFullMotion();
  const coinRef = useRef<ViewRef>(null);
  const gemRef = useRef<ViewRef>(null);

  // A sound as the letter opens, then a sound and a buzz as the amounts land.
  const animated = useRef(full);
  useEffect(() => {
    if (!animated.current) {
      playSound("msg");
      winHaptic();
      return;
    }
    const letter = setTimeout(() => playSound("msg"), T.seal);
    const land = setTimeout(() => {
      playSound("ding");
      winHaptic();
    }, T.land);
    return () => {
      clearTimeout(letter);
      clearTimeout(land);
    };
  }, []);

  // A busy Android phone can lose a canvas's first drawing, and it then stays
  // missing. Rendering again draws it again: once when the amounts are on
  // screen, and once as they land.
  const [, redraw] = useState(0);
  useEffect(() => {
    const timers = [T.count, T.land].map((ms) => setTimeout(() => redraw(ms), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    onClose({ ...centre("coin", coinRef), ...centre("gem", gemRef) });
  };

  return (
    <Sheet onClose={close} variant="popup">
      <View style={{ alignItems: "center", gap: space.lg, paddingTop: space.md }}>
        <Text
          accessibilityRole="header"
          style={{ fontFamily: font.display, fontSize: 24, color: palette.porcelain, textAlign: "center" }}
        >
          {note.title}
        </Text>

        <Envelope note={note} k={k} full={full} />

        <View style={{ flexDirection: "row", gap: space.xl }}>
          {note.coins > 0 ? (
            <Prize index={0} full={full} label={`${formatExact(note.coins)} ${t("firstGame.coinsA11y")}`} amount={note.coins}>
              <View ref={coinRef} collapsable={false}>
                <CoinGlyph size={Math.round(32 * k)} />
              </View>
            </Prize>
          ) : null}
          {note.gems > 0 ? (
            <Prize index={note.coins > 0 ? 1 : 0} full={full} label={`${formatExact(note.gems)} ${t("firstGame.gemsA11y")}`} amount={note.gems}>
              <View ref={gemRef} collapsable={false}>
                <GemGlyph size={Math.round(32 * k)} />
              </View>
            </Prize>
          ) : null}
        </View>

        {note.coins > 0 ? (
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
            {t("firstGame.coinsNote")}
          </Text>
        ) : null}
        <Button label={t("gift.collect")} onPress={close} />
      </View>
    </Sheet>
  );
}

function centre(kind: Currency, ref: RefObject<ViewRef | null>): PrizePoints {
  const point = centreOf(ref.current);
  return point ? { [kind]: point } : {};
}

function Prize({ index, full, label, amount, children }: { index: number; full: boolean; label: string; amount: number; children: React.ReactNode }) {
  const p = useSharedValue(full ? 0 : 1);
  useEffect(() => {
    if (full) p.value = withDelay(T.prizes + index * 90, withTiming(1, { duration: 280, easing: Easing.bezier(0.34, 1.45, 0.5, 1) }));
  }, [full, index, p]);
  const style = useAnimatedStyle(() => ({
    // Never quite 0: Android skips what is fully transparent, and the gem's
    // only drawing could be lost with it.
    opacity: Math.max(0.01, Math.min(1, p.value * 2)),
    transform: [{ scale: interpolate(p.value, [0, 1], [0.4, 1]) }],
  }));
  return (
    <Animated.View accessible accessibilityLabel={label} style={[{ alignItems: "center", gap: space.sm, minWidth: 104 }, style]}>
      {children}
      <Amount to={amount} full={full} />
    </Animated.View>
  );
}

/**
 * The number, climbing from 0 to what the gift holds, with a small bump as it
 * gets there. It keeps its own count so that a frame redraws one line of text,
 * not the whole letter. The digits are equal width: this font's own are not
 * (a 1 is little over half a 0), and the number would shake as it climbs.
 */
function Amount({ to, full }: { to: number; full: boolean }) {
  const [shown, setShown] = useState(full ? 0 : to);
  const animated = useRef(full);
  const bump = useSharedValue(1);
  useEffect(() => {
    if (!animated.current) return;
    let frame = 0;
    const wait = setTimeout(() => {
      const start = performance.now();
      const tick = () => {
        const p = (performance.now() - start) / GIFT_COUNT_MS;
        setShown(countUpAt(0, to, p, steady));
        if (p < 1) frame = requestAnimationFrame(tick);
        else bump.value = withSequence(withTiming(1.14, { duration: 90 }), withTiming(1, { duration: 170 }));
      };
      tick();
    }, T.count);
    return () => {
      clearTimeout(wait);
      cancelAnimationFrame(frame);
    };
  }, [to, bump]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  return (
    <Animated.Text style={[{ fontFamily: font.display, fontSize: 22, color: palette.porcelain, fontVariant: ["tabular-nums"] }, style]}>
      +{formatExact(shown)}
    </Animated.Text>
  );
}

/**
 * Back to front: the inside and the lifted flap, the letter, then the pocket
 * with the closed flap and its seal. The letter is in the normal flow, so a
 * long message makes the whole piece taller instead of running into the title.
 */
function Envelope({ note, k, full }: { note: GiftNote; k: number; full: boolean }) {
  const seal = useSharedValue(full ? 0 : 1);
  const flap = useSharedValue(full ? 0 : 1);
  const letter = useSharedValue(full ? 0 : 1);
  const letterH = useSharedValue(900);
  useEffect(() => {
    if (!full) return;
    const quick = { duration: 240, easing: Easing.in(Easing.quad) };
    seal.value = withDelay(T.seal, withTiming(1, quick));
    flap.value = withDelay(T.flap, withTiming(1, { duration: 380, easing: Easing.inOut(Easing.quad) }));
    letter.value = withDelay(T.letter, withTiming(1, { duration: 620, easing: Easing.bezier(0.3, 1.25, 0.5, 1) }));
  }, [full, seal, flap, letter]);

  // The flap folds away in the first half and stands up behind in the second.
  const down = useAnimatedStyle(() => ({ transform: [{ scaleY: interpolate(flap.value, [0, 0.5], [1, 0], "clamp") }] }));
  const up = useAnimatedStyle(() => ({ transform: [{ scaleY: interpolate(flap.value, [0.5, 1], [0, 1], "clamp") }] }));
  const sealStyle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(seal.value, [0, 0.3, 1], [1, 1.15, 0]) }] }));
  const letterStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - letter.value) * letterH.value }, { rotate: `${-1.5 * letter.value}deg` }],
  }));

  const s = (n: number) => n * k;
  const flat = { position: "absolute" as const, left: 0, bottom: 0 };
  return (
    <View style={{ width: s(W) }}>
      <View style={[flat, { width: s(W), height: s(H) }]}>
        <Animated.View style={[{ position: "absolute", left: 0, top: -s(FLAP_H - 10), transformOrigin: "50% 100%" }, up]}>
          <Art w={W} h={FLAP_H} k={k}>
            <Path path={`M 2 ${FLAP_H} L 98 9 Q 110 2 122 9 L 218 ${FLAP_H} Z`} color={FLAP_BACK} />
          </Art>
        </Animated.View>
        <Art w={W} h={H} k={k}>
          <RoundedRect x={0} y={0} width={W} height={H} r={12} color={INSIDE} />
        </Art>
      </View>

      <View style={{ overflow: "hidden", paddingTop: s(12), paddingHorizontal: s(12), marginBottom: s(6) }}>
        <Animated.View
          onLayout={(e) => {
            letterH.value = e.nativeEvent.layout.height + s(12);
          }}
          style={[
            {
              minHeight: s(176),
              paddingHorizontal: s(16),
              paddingTop: s(16),
              paddingBottom: s(84),
              gap: s(8),
              borderRadius: s(10),
              backgroundColor: palette.ivoryCell,
            },
            letterStyle,
          ]}
        >
          <Text style={{ fontFamily: font.medium, fontSize: s(16), color: palette.feltCharcoal }}>{note.message}</Text>
          {note.signature ? (
            <Text style={{ fontFamily: font.semibold, fontSize: s(13), color: shade(palette.feltCharcoal, 0.3) }}>{note.signature}</Text>
          ) : null}
        </Animated.View>
      </View>

      <View style={[flat, { width: s(W), height: s(H) }]} pointerEvents="none">
        <Art w={W} h={H} k={k}>
          <Path path="M 0 12 V 80 Q 0 92 12 92 H 208 Q 220 92 220 80 V 12 L 122 66 Q 110 73 98 66 Z" color={POCKET} />
          <Path path="M 4 88 L 98 34 Q 110 27 122 34 L 216 88 Q 213 92 208 92 H 12 Q 7 92 4 88 Z" color={POCKET_LOW} />
          <Path path="M 4 88 L 98 34 Q 110 27 122 34 L 216 88" color={CREASE} style="stroke" strokeWidth={1.5} />
        </Art>
        <Animated.View style={[{ position: "absolute", left: 0, top: 0, transformOrigin: "50% 0%" }, down]}>
          <Art w={W} h={FLAP_H} k={k}>
            <Path path="M 0 10 Q 0 0 12 0 H 208 Q 220 0 220 10 L 122 66 Q 110 73 98 66 Z" color={FLAP} />
            <Path path="M 0 10 L 98 66 Q 110 73 122 66 L 220 10" color={CREASE} style="stroke" strokeWidth={1.5} />
          </Art>
        </Animated.View>
        <Animated.View style={[{ position: "absolute", left: s((W - SEAL) / 2), bottom: s(14) }, sealStyle]}>
          <Art w={SEAL} h={SEAL} k={k}>
            <Circle cx={22} cy={23} r={20} color={shade(GOLD_RIM, -0.35)} />
            <Circle cx={22} cy={21} r={20} color={GOLD} />
            <Circle cx={22} cy={21} r={18.5} color={GOLD_RIM} style="stroke" strokeWidth={3} />
            <Path path="M 22 9 L 25.2 17.4 L 34 17.8 L 27.1 23.3 L 29.5 32 L 22 27 L 14.5 32 L 16.9 23.3 L 10 17.8 L 18.8 17.4 Z" color={GOLD_RIM} />
          </Art>
        </Animated.View>
      </View>
    </View>
  );
}

/** Paper in the slate family, so the ivory letter is the brightest thing on it. */
const INSIDE = shade(palette.feltCharcoal, -0.15);
const POCKET = shade(palette.liftedSlate, 0.06);
const POCKET_LOW = shade(palette.liftedSlate, 0.1);
const FLAP = shade(palette.liftedSlate, 0.12);
const FLAP_BACK = palette.liftedSlate;
const CREASE = "rgba(255,255,255,0.14)";
/** The coin's own gold (CoinGlyph). */
const GOLD = "#F5C542";
const GOLD_RIM = "#C8951B";

/** A canvas in the envelope's own units, drawn at the device's scale. */
function Art({ w, h, k, children }: { w: number; h: number; k: number; children: React.ReactNode }) {
  return (
    <Canvas style={{ width: w * k, height: h * k }}>
      <Group transform={[{ scale: k }]}>{children}</Group>
    </Canvas>
  );
}
