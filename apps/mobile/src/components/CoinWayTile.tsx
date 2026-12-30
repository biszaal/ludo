/**
 * One way to get coins, in the Get coins window: its picture, its name, and what it says
 * today. What can be had now carries a gold tag; what can't is dimmed, and still takes a
 * press, because the window it opens or the line under the tiles says when it can.
 */

import type { ReactNode, Ref } from "react";
import { Pressable, Text, View } from "react-native";
import type { ViewRef } from "./GiftNoteSheet";
import { FitPiece } from "./PictureTile";
import { Price, inWords } from "./Price";
import { Slab } from "./Slab";
import { MiniWheel } from "./SpinWheel";
import { WorkingSheen } from "./WorkingSheen";
import type { CoinWay } from "../lib/getCoins";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const EDGE = 5;
const RAD = 18;
const NAME = 15;
const DETAIL = 12.5;
/** Text a line of it takes, against its size. */
const LEADING = 1.25;
/** Can be had now. */
const GOLD = { face: "linear-gradient(#FFE28A, #FFC02E)", under: "#A86A08", ink: "#2B1A00", quiet: "#5B3C00" };
/** On the gold tile, where a gold tag would not be seen. */
const DARK = { face: "linear-gradient(#5A3A00, #3B2500)", under: "#241600", ink: "#FFE9B0" };
const STEEL = { face: "linear-gradient(#414C60, #2C3543)", under: "#0D1117", ink: "#D6DCE6" };

type Box = { width: number; height: number };

interface CoinWayTileProps {
  way: CoinWay;
  /** Face and under-edge together. */
  width: number;
  height: number;
  /** Has a row to itself: the picture stands beside the words. */
  wide: boolean;
  /** Tablets draw everything larger. */
  scale: number;
  /** The wheel the next spin uses. */
  wheel: string;
  /** Its request is on the way. */
  working: boolean;
  onPress: () => void;
  ref?: Ref<ViewRef>;
}

export function CoinWayTile({ way, width, height, wide, scale, wheel, working, onPress, ref }: CoinWayTileProps) {
  const t = useT();
  const { id, label, detail, now, pays, free } = way;
  const gold = id === "rescue";
  const face = height - EDGE;
  const pad = Math.round(9 * scale);
  const box: Box = wide
    ? { width: (id === "gems" ? 66 : 54) * scale, height: face - 12 }
    : { width: width * 0.72, height: Math.floor(face - (NAME + DETAIL) * LEADING * scale - pad - 11) };
  const later = !now && id !== "invite";
  const look = gold ? DARK : now ? GOLD : STEEL;
  const tag = pays !== null || free ? <Tag look={look} scale={scale} sunk={wide}>{free ? t("home.free") : <Price amount={pays!} size={14 * scale} color={look.ink} sign="+" />}</Tag> : null;
  const words = (
    <View style={wide ? { flex: 1, gap: 2 } : { alignSelf: "stretch", alignItems: "center" }}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold, fontSize: NAME * scale, color: gold ? GOLD.ink : later ? "#D6DCE6" : palette.porcelain }}>
        {label}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.15}
        style={{ fontFamily: font.medium, fontSize: DETAIL * scale, color: gold ? GOLD.quiet : palette.mutedSteel }}
      >
        {working ? t("common.loading") : detail}
      </Text>
    </View>
  );
  return (
    <View ref={ref} collapsable={false} style={{ width }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, detail, ...(pays !== null ? [inWords(pays)] : [])].join(", ")}
        accessibilityState={{ busy: working }}
        disabled={working}
        onPress={onPress}
        onPressIn={() => {
          playSound("tap");
          tapLight();
        }}
      >
        {({ pressed }) => (
          <Slab
            rad={RAD}
            edge={EDGE}
            tone="tile"
            pressed={pressed}
            style={gold ? { backgroundColor: GOLD.under } : null}
            faceStyle={{
              height: face,
              flexDirection: wide ? "row" : "column",
              alignItems: "center",
              justifyContent: wide ? "flex-start" : "flex-end",
              gap: wide ? 11 * scale : 0,
              paddingHorizontal: wide ? 10 * scale : 6,
              paddingBottom: wide ? 0 : pad,
              ...(gold ? { backgroundImage: GOLD.face, borderTopColor: "rgba(255,255,255,0.7)" } : null),
            }}
          >
            {/* A sheen fills its parent, and the face lets the tag leave it. */}
            {working ? (
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: RAD, overflow: "hidden" }}>
                <WorkingSheen color={palette.porcelain} />
              </View>
            ) : null}
            <View style={{ width: box.width, height: box.height, marginBottom: wide ? 0 : 4, alignItems: "center", justifyContent: "center", opacity: later ? 0.55 : 1 }}>
              <Picture id={id} box={box} ready={now} wheel={wheel} />
            </View>
            {words}
            {tag}
          </Slab>
        )}
      </Pressable>
    </View>
  );
}

function Picture({ id, box, ready, wheel }: { id: CoinWay["id"]; box: Box; ready: boolean; wheel: string }) {
  switch (id) {
    case "rescue": {
      // Most of its drawing is shadow, so it is drawn wider than its place.
      const wider = box.width * 1.8;
      return <FitPiece name="coins1" box={{ width: wider, height: wider }} />;
    }
    case "bonus":
      return <FitPiece name={ready ? "chestOpen" : "chestShut"} box={box} />;
    case "spin":
      return <MiniWheel size={Math.min(box.width, box.height)} wheel={wheel} />;
    case "ad":
      return <FitPiece name="adScreen" box={box} />;
    case "invite":
      return <FitPiece name="friends" box={box} />;
    case "gems":
      return <Swap box={box} />;
  }
}

/** A gem, an arrow, a coin. */
function Swap({ box }: { box: Box }) {
  const piece = { width: box.width * 0.4, height: box.height * 0.72 };
  const line = Math.max(2, box.width * 0.024);
  const arrow = box.width * 0.13;
  // Two edges of a turned box, like Tick: its corner is the tip.
  const side = arrow * 0.62;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: box.width * 0.03 }}>
      <FitPiece name="gem" box={piece} />
      <View style={{ width: arrow, height: side * 1.5, justifyContent: "center" }}>
        <View style={{ height: line, borderRadius: line / 2, backgroundColor: STEEL.ink }} />
        <View style={{ position: "absolute", right: side * 0.2, width: side, height: side, borderTopWidth: line, borderRightWidth: line, borderColor: STEEL.ink, borderRadius: line / 3, transform: [{ rotate: "45deg" }] }} />
      </View>
      <FitPiece name="coin" box={piece} />
    </View>
  );
}

/** What it pays. On a tall tile it hangs off the corner; on a wide one it sits at the end of the line. */
function Tag({ look, scale, sunk, children }: { look: { face: string; under: string; ink: string }; scale: number; sunk: boolean; children: ReactNode }) {
  return (
    <View
      style={[
        { borderRadius: 9 * scale, backgroundColor: look.under, paddingBottom: 3 },
        sunk ? null : { position: "absolute", right: -4, top: -9 },
      ]}
    >
      <View style={{ height: 26 * scale, borderRadius: 9 * scale, paddingHorizontal: 8 * scale, justifyContent: "center", backgroundImage: look.face, borderTopWidth: 1.5, borderTopColor: look === GOLD ? "#FFF3C4" : "rgba(255,255,255,0.2)" }}>
        {typeof children === "string" ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold, fontSize: 13.5 * scale, color: look.ink }}>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}
