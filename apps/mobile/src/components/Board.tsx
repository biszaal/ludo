/**
 * Skia-rendered Ludo board on the dark felt table, skinned by a BoardTheme
 * (classic = the bright Ludo Club look). Pure projection of the engine
 * GameState. The board is drawn as two stacked canvases — the static surface
 * below (memoized on size + theme, and repainted only when one of those
 * changes) and the pawns above — so an animating pawn never drags the plate's
 * ~500 draw ops through the frame with it. Tokens are glossy 3D pawns that hop
 * cell-by-cell along their path and fan out when several share a cell. Taps are
 * captured by transparent RN overlays.
 */

import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { Pressable, View } from "react-native";
import { Canvas, Circle, DashPathEffect, Group, Line, LinearGradient, Path, RadialGradient, RoundedRect, Skia, vec } from "@shopify/react-native-skia";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useEffectsTier, useFullMotion } from "../lib/useMotion";
import { HighFrameRate } from "../../modules/high-frame-rate";
import {
  SAFE_SQUARES,
  type Color as PlayerColor,
  type GameState,
  type Token,
  type TokenPosition,
} from "@ludo/engine";
import { playHop } from "../lib/sound";
import { hopTick } from "../lib/haptics";
import { cueDurations, soundLeadMs } from "../lib/moveTiming";
import { FLY_MS, computeWaypoints, originsFromLastAction, positionKey, walkDurationMs } from "../render/waypoints";
import { nudgeDelay } from "../render/boardMoments";
import { BoardMoments, useBoardMoments } from "./BoardMoments";
import { HOP_AIR, cuesBy, hopHeight, landingsBy, walkPoint, type WalkPt } from "../render/walkPath";
import { shade } from "../theme";
import type { BoardTheme, PlateWash } from "../render/boardThemes";
import { appendGlyph } from "../render/boardGlyphs";
import { artSeed, frameBand, frameDecor, plateTexture, yardEmblem, type Art } from "../render/boardArt";
import { mulberry32 } from "../render/pipShapes";
import { appendMotif, motifStyle } from "../render/faceMotifs";
import { useScreenReader } from "../lib/useScreenReader";
import { useT } from "../i18n";
import {
  HOME_CELLS,
  START_CELL_INDEX,
  TRACK_CELLS,
  YARD_BLOCKS,
  yardGeometry,
  YARD_SLOTS,
  cellSize,
  tokenCenterPx,
} from "../render/boardLayout";

const COLORS: PlayerColor[] = ["red", "green", "yellow", "blue"];
const SAFE = new Set(SAFE_SQUARES);

/**
 * The track grid + pawns are scaled toward the board centre by this factor, so a
 * board-coloured frame rings the whole play area — the outer cells sit clearly
 * INSIDE the plate instead of running off its rounded edge. Applied identically
 * to the drawn cells (a Skia scale in BoardSurface) and to pawn seats/waypoints
 * (in JS, so the tap layer stays aligned). 1 = no frame; lower = thicker frame.
 */
const BOARD_INTERIOR_SCALE = 0.94;

/** How far a capture knocks the board down, as a share of its size: about 2.5
 *  points on a phone. Felt more than seen. */
const NUDGE = 0.007;

// Hop/fly durations live in lib/moveTiming: feedback.ts mirrors them so landing
// sounds (capture, safe chime) fire when the pawn arrives, not when state lands.

/**
 * A hop's sound and its haptic, which no longer fire at the same moment.
 *
 * Both are driven from the animation's own clock (not a setTimeout), so they
 * stay locked to the visible hop regardless of JS-thread load. What changed is
 * WHICH beat each one is locked to: the sound is asked for soundLeadMs() before
 * the pawn touches down, because a sound is not audible when it is asked for
 * (see lib/moveTiming), while the haptic keeps the landing itself — the
 * vibrator's own delay is a fraction of the audio pipeline's, and leading a buzz
 * by the sound's lead would put it plainly ahead of the picture.
 *
 * Separate throttles for the same reason: they are now separate events. Each
 * collapses the case where several pawns land on the same frame — a move that
 * also sends a captured pawn home — into one thock instead of a smeared
 * overlap. HOP_STEP_MS (160) is well above the gate, so genuine per-cell hops
 * are never dropped.
 */
const FEEDBACK_GATE_MS = 70;

let lastHopSoundAt = 0;
function hopSound(): void {
  const now = Date.now();
  if (now - lastHopSoundAt < FEEDBACK_GATE_MS) return;
  lastHopSoundAt = now;
  playHop();
}

let lastHopTickAt = 0;
function hopHaptic(): void {
  const now = Date.now();
  if (now - lastHopTickAt < FEEDBACK_GATE_MS) return;
  lastHopTickAt = now;
  hopTick();
}

interface BoardProps {
  size: number;
  state: GameState;
  theme: BoardTheme;
  isMovable: (tokenId: string) => boolean;
  onSelectToken: (tokenId: string) => void;
  /**
   * The local player's color. The whole board is rotated so this color's yard
   * always sits bottom-left (Ludo Club style) — each player sees their own seat
   * in the same, easy-to-reach corner. Omit for a fixed default orientation.
   */
  viewColor?: PlayerColor;
  /**
   * Frenzy: only this color's pawns make hop sounds and hop ticks. Every seat
   * moves at once there, and four seats hopping together is a din that buries
   * your own pawn. Omitted, every pawn sounds (turn-based play: one mover).
   */
  soundColor?: PlayerColor;
}

/** Quarter-turns (90° CW) needed to bring each yard to the bottom-left. */
const VIEW_QUARTER: Record<PlayerColor, number> = { red: 3, green: 2, yellow: 1, blue: 0 };

interface Spot {
  x: number;
  y: number;
  r: number;
}

/**
 * Memoized: in online play the store is written for chat, presence, lobby and
 * timer traffic far more often than the game state actually moves, and each of
 * those used to re-run all of the geometry below and re-record the board's
 * Skia picture. Callers must keep `isMovable`/`onSelectToken` stable for this
 * to bite (GameView does).
 */
export const Board = memo(function Board({ size, state, theme, isMovable, onSelectToken, viewColor, soundColor }: BoardProps) {
  const t = useT();
  const screenReader = useScreenReader();
  // Read once here, not per pawn. The movable-pawn bob is the single largest
  // sustained cost in normal play: a Skia canvas rasterizes in FULL whenever any
  // shared value inside it moves, so one repeating loop keeps all sixteen pawns
  // repainting at display rate for as long as the player is deciding — which is
  // most of every turn. On a device that cannot afford it, the lift holds still.
  const fullMotion = useFullMotion();
  const effects = useEffectsTier();
  // Whoever the board is turned towards is this phone's player; a shared phone
  // turns it towards nobody.
  const moments = useBoardMoments(state, viewColor);
  const cell = cellSize(size);
  const q = viewColor ? VIEW_QUARTER[viewColor] : 0;
  const center = size / 2;

  // Rotate a logical board point into on-screen coordinates for the current view.
  // The static surface below is rotated with the same angle, so pawns (drawn
  // upright at these points) and the board line up exactly. Taps use these too.
  const rotatePt = useCallback(
    (x: number, y: number): Spot2 => {
      if (q === 0) return { x, y };
      const dx = x - center;
      const dy = y - center;
      if (q === 1) return { x: center - dy, y: center + dx };
      if (q === 2) return { x: center - dx, y: center - dy };
      return { x: center + dy, y: center - dx }; // q === 3
    },
    [q, center],
  );

  // Scale a board point toward the centre so pawns land on the framed (inset)
  // cells. Rotation and this inset both pivot on the centre, so they commute —
  // pawns line up with BoardSurface's scaled interior at any view angle.
  const insetPt = useCallback(
    (x: number, y: number): Spot2 => ({ x: center + (x - center) * BOARD_INTERIOR_SCALE, y: center + (y - center) * BOARD_INTERIOR_SCALE }),
    [center],
  );

  const toScreen = useCallback(
    (x: number, y: number): Spot2 => {
      const r = rotatePt(x, y);
      return insetPt(r.x, r.y);
    },
    [rotatePt, insetPt],
  );

  // A capture you made or suffered gives the board one small knock as the pawn
  // lands. A view transform, so neither canvas repaints for it.
  const nudge = useSharedValue(0);
  const { fresh } = moments;
  useEffect(() => {
    const at = nudgeDelay(fresh, effects);
    if (at === null) return;
    nudge.value = withDelay(
      at,
      withSequence(
        withTiming(1, { duration: 50, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
        withTiming(0, { duration: 190, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
      ),
      ReduceMotion.Never,
    );
    // `effects` is read as it was when the moment arrived: a tier that settles a
    // second into the game must not replay the last knock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh, nudge]);
  const nudgePx = size * NUDGE;
  const nudgeStyle = useAnimatedStyle(() => ({ transform: [{ translateY: nudge.value * nudgePx }] }));

  // Extra Skia canvas room around the plate so a tall pawn (or its bob) on the
  // top row rises past the board's edge instead of being clipped. The board's
  // layout footprint stays `size`; the canvas just bleeds outward (see below).
  const pad = Math.round(cell * 0.7);

  // Theme objects are module constants, so reference equality keeps this memo effective.
  const staticBoard = useMemo(
    () => <BoardSurface size={size} theme={theme} ornament={fullMotion} />,
    [size, theme, fullMotion],
  );
  const layout = useMemo(() => computeLayout(state.tokens, cell), [state.tokens, cell]);

  // Where each pawn came from, read out of the state's own lastAction rather
  // than remembered across renders. See originsFromLastAction: a ref updated in
  // an effect is a cache of render history, and it only has to be wrong once —
  // wiped, or already run ahead — to flatten a move into a straight fly. This
  // derivation gives the same answer on every re-render of the same state, so
  // render order, effect timing and remounts stop being able to break it.
  const origins = useMemo(() => originsFromLastAction(state), [state]);

  // Pure projection of (tokens, layout, origins, view angle) — memoizing it
  // changes no result, it only stops the walk being re-derived for all sixteen
  // pawns on re-renders that touch nothing the board draws (a movable-set
  // change, a toast, an overlay opening).
  const renderData = useMemo(
    () =>
      state.tokens.map((token) => {
        const spot = layout.get(token.id)!;
        const prev = origins.get(token.id);
        const walked = computeWaypoints(token.color, prev, token.position, spot, cell);
        const waypoints = walked.points.map((p) => toScreen(p.x, p.y));
        const seat = toScreen(spot.x, spot.y);
        return {
          token,
          spot: { x: seat.x, y: seat.y, r: spot.r * BOARD_INTERIOR_SCALE },
          prev,
          waypoints,
          walk: walked.walk,
          stepMs: walked.stepMs,
          retrace: walked.retrace,
          preRollMs: walked.preRollMs,
        };
      }),
    [state.tokens, layout, origins, cell, toScreen],
  );

  // How long each capturing mover takes to reach a track cell, so a captured
  // token can wait until the mover arrives before starting its walk home.
  const moverHopMs = useMemo(() => {
    const out = new Map<number, number>();
    for (const { token, prev } of renderData) {
      if (prev && positionKey(prev) !== positionKey(token.position) && typeof token.position === "object" && token.position.type === "track") {
        const ms = walkDurationMs(token.color, prev, token.position);
        out.set(token.position.index, Math.max(out.get(token.position.index) ?? 0, ms));
      }
    }
    return out;
  }, [renderData]);

  // The local player has pawns to pick from — the tap layer is live, and the
  // movable pawns are bobbing.
  const choosing = renderData.some(({ token }) => isMovable(token.id));

  // Painter's order: pawns lower on screen draw over the ones above, so a tall
  // piece overlapping the cell behind it reads as standing depth.
  const painted = useMemo(() => [...renderData].sort((a, b) => a.spot.y - b.spot.y), [renderData]);

  return (
    <Animated.View
      style={[{
        width: size,
        height: size,
        borderRadius: plateRadius(size),
        backgroundColor: theme.boardBase,
        // Lifts the board off the blue table (Ludo Club look).
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
        elevation: 14,
        // Let the oversized canvas (and pawns rising past the top row) draw
        // beyond this footprint instead of being clipped to it.
        overflow: "visible",
      }, nudgeStyle]}
    >
      {/* Two canvases, and the split is the whole point.

          A Skia canvas repaints in FULL whenever any shared value inside it
          moves. With the plate and the pawns sharing one canvas, every hop —
          and every frame of the idle "tap me" bob, which runs for most of a
          turn — re-rasterized the ~500 nodes of static board underneath as
          well: 52 track cells, four yards, the home runs, the centre wedges,
          all of it, sixty times a second, to move sixteen pawns.

          Split apart, the plate reads no shared values at all. Skia draws it
          once per (size, theme, view angle) and the compositor reuses that
          surface; only the pawn layer above it repaints per frame. */}
      <Canvas style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}>
        {q === 0 ? (
          staticBoard
        ) : (
          <Group origin={{ x: center, y: center }} transform={[{ rotate: (q * Math.PI) / 2 }]}>
            {staticBoard}
          </Group>
        )}
      </Canvas>

      {/* The animated layer. It bleeds `pad` past every edge (offset back by
          -pad) so a tall pawn on the top row — or one at the apex of its bob —
          rises past the plate instead of being clipped to it; everything is
          drawn shifted by +pad to compensate. Pawn seats are already rotated
          into screen space in JS (rotatePt/insetPt), so unlike the plate this
          layer needs no rotation of its own. */}
      {/* Hops at the display's full rate on Android's adaptive refresh, where
          an opponent's move otherwise renders at 60Hz. Not while the player is
          choosing: the only thing moving then is the slow "tap me" bob, which
          60 carries perfectly well, and a player can sit deliberating for a
          while. Full tier only, like every other motion cost. */}
      <HighFrameRate
        enabled={fullMotion && !choosing}
        pointerEvents="none"
        style={{ position: "absolute", left: -pad, top: -pad, width: size + pad * 2, height: size + pad * 2 }}
      >
        <Canvas style={{ width: size + pad * 2, height: size + pad * 2 }}>
          <Group transform={[{ translateX: pad }, { translateY: pad }]}>
            {/* Rings and washes under the pawns, sparks over them, all in this
                canvas: it is already repainting while a pawn walks. */}
            <BoardMoments layer="under" moments={moments.live} tier={effects} theme={theme} cell={cell} scale={BOARD_INTERIOR_SCALE} toScreen={toScreen} />
            {painted
              .map(({ token, spot, prev, waypoints, walk, stepMs, retrace, preRollMs }) => (
                <AnimatedPawn
                  key={token.id}
                  waypoints={waypoints}
                  walk={walk}
                  stepMs={stepMs}
                  retrace={retrace}
                  preRollMs={preRollMs}
                  posKey={positionKey(token.position)}
                  r={spot.r}
                  color={theme.team[token.color]}
                  stroke={theme.pawnStroke}
                  delay={capturedDelay(token, prev, moverHopMs)}
                  movable={isMovable(token.id)}
                  phase={tokenIndex(token.id) % 4}
                  fullMotion={fullMotion}
                  quiet={soundColor !== undefined && token.color !== soundColor}
                />
              ))}
            <BoardMoments layer="over" moments={moments.live} tier={effects} theme={theme} cell={cell} scale={BOARD_INTERIOR_SCALE} toScreen={toScreen} />
          </Group>
        </Canvas>
      </HighFrameRate>

      {/* The tap-me cue lives inside each movable pawn now (a gentle vertical
          bob + squashing ground shadow, in AnimatedPawn) — it rides the same
          cheap Skia transform path the hop uses, so no compositor overlay and
          no picture re-record. */}

      {/* Single tap layer: selects the movable token NEAREST the tap, so fanned
          tokens sharing a cell are disambiguated precisely (no overlapping hit
          boxes stealing the touch). */}
      {screenReader && renderData.map(({ token, spot }) => {
        const number = state.tokens.filter(pawn => pawn.color === token.color).findIndex(pawn => pawn.id === token.id) + 1;
        const position = token.position === "home" ? t("game.pawnYard")
          : token.position === "finished" ? t("game.pawnFinished")
          : t(token.position.type === "track" ? "game.pawnTrack" : "game.pawnHomeLane", { number: token.position.index + 1 });
        const movable = isMovable(token.id);
        return (
          <Pressable
            key={token.id}
            accessible
            accessibilityRole="button"
            accessibilityLabel={t("game.pawnA11y", { color: t(`color.${token.color}`), number, position })}
            accessibilityHint={movable ? t("game.movePawn") : undefined}
            accessibilityState={{ disabled: !movable }}
            disabled={!movable}
            onPress={() => { if (isMovable(token.id)) onSelectToken(token.id); }}
            style={{ position: "absolute", left: Math.max(0, Math.min(size - 44, spot.x - 22)), top: Math.max(0, Math.min(size - 44, spot.y - 22)), width: 44, height: 44 }}
          />
        );
      })}
      {choosing && !screenReader && (
        <Pressable
          accessibilityLabel={t("game.boardA11y")}
          style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}
          onPress={(e) => {
            const { locationX, locationY } = e.nativeEvent;
            let bestId: string | null = null;
            let bestDist = Infinity;
            for (const { token, spot } of renderData) {
              if (!isMovable(token.id)) continue;
              const dx = spot.x - locationX;
              const dy = spot.y - locationY;
              const dist = dx * dx + dy * dy;
              if (dist < bestDist) {
                bestDist = dist;
                bestId = token.id;
              }
            }
            if (bestId && Math.sqrt(bestDist) <= cell * 1.1) onSelectToken(bestId);
          }}
        />
      )}
    </Animated.View>
  );
});

// --- Static board surface -----------------------------------------------------
// Exported so previews (theme swatches, how-to-play art) can draw a board with
// no GameState. Pure Skia; safe inside any Canvas.

/**
 * `ornament` is the motion tier reaching the plate, and it DEFAULTS TO ON.
 *
 * The default matters more than the flag. This surface is shared with the shop
 * swatch, the customize locker, the hub's hero diorama and the how-to-play
 * diagrams, and a preview of a board must never show less than what the player
 * would be buying. Only the in-game Board passes the tier down; every other
 * caller keeps the full treatment on any device.
 *
 * What it turns off is the three layers that have to be GENERATED — the plate
 * texture, the frame band (with its yard flourish) and the four yard emblems.
 * They are the ones that cost: each walks a seeded PRNG to build dots, strokes
 * and motifs in JS before Skia ever sees them, and that work lands on the JS
 * thread in the moment a game opens, ahead of the first board paint. The
 * vignette and the centre crest stay — one node each, nothing generated, and
 * the crest is the piece of a premium board you actually read.
 *
 * That is the same line Dice.tsx draws for the same reason: a player who paid
 * for obsidian still gets obsidian — its colours, its gradient, its team
 * palette, its cell fills, its glyph and its medallion. What goes is per-pixel
 * ornament nobody can resolve on a phone that cannot afford to draw it.
 */

export function BoardSurface({ size, theme, ornament = true }: { size: number; theme: BoardTheme; ornament?: boolean }) {
  const cell = cellSize(size);
  const startIndices = new Set(Object.values(START_CELL_INDEX));
  const center = size / 2;
  // Premium treatments, each defaulting to exactly what the board drew before
  // they existed (see boardThemes.ts) — so the four original themes render byte
  // for byte as they always have.
  const plate: PlateWash = theme.plate ?? { colors: [shade(theme.boardBase, 0.02), shade(theme.boardBase, -0.07)] };
  const lip = theme.lip ?? "rgba(255,255,255,0.5)";
  // The frame (plate corner, rim, lip) is drawn in fixed points tuned for a
  // full-size board. Below FRAME_FULL_SIZE it shrinks with the board instead,
  // so a shop thumbnail is the same board scaled down rather than a small
  // board with a full-size 18pt corner that cuts into the yards.
  const k = frameScale(size);
  const plateR = plateRadius(size);
  const edgeWidth = (theme.edgeWidth ?? 2.5) * k;
  const emboss = theme.emboss ?? { top: "rgba(255,255,255,0.75)", bottom: "rgba(0,0,0,0.06)" };
  // Undefined rather than 1 when unset: an opacity of 1 still asks Skia for a
  // layer, and every board that has ever shipped drew these without one.
  const tint = theme.plateTint === undefined || theme.plateTint >= 1 ? undefined : theme.plateTint;
  const yardPlate = theme.yardPlate ?? theme.boardBase;
  // The yard slab (boardThemes.ts's yardGlass). Off for every board that does
  // not ask for it, which is all of them but Glacier Optic — and off for the
  // disc and ring yards whatever they ask for, since those build the tile out
  // of the board's own material and light it their own way.
  const glass = theme.yardStyle && theme.yardStyle !== "solid" ? null : theme.yardGlass ?? null;
  const sheen = theme.sheen ?? 0.05;
  // The material and the worked edge (render/boardArt.ts). Both are plain
  // geometry generated from a per-theme seed, so they cost one pass through the
  // picture that Board already records once per (size, theme) — nothing here is
  // re-derived while the game is running.
  const texture = ornament && theme.texture ? plateTexture(theme.texture.kind, artSeed(theme.id, theme.texture.kind), size) : null;
  // The clear plate between the rim lip and the first yard tile is 3.78% of
  // the board (see boardThemes.ts), so the band gets 1.1%-3.5% of it and no
  // more — any wider and the ornament runs under the yards.
  const bandInset = size * 0.011;
  const bandWidth = size * 0.024;
  const band = ornament && theme.band ? frameBand(theme.band.kind, size, bandInset, bandWidth) : null;
  const decor = ornament && theme.decor ? frameDecor(theme.decor, size) : null;
  const cellR = theme.cellRadius ? cell * theme.cellRadius : 2;
  // Seeded per-cell tone. Drawn from one PRNG walked in track order, so a board
  // varies the same way on every device — and so two neighbouring cells are
  // never handed the same value, which a per-index hash would happily do.
  const jitter = useMemo(() => {
    const v = theme.cellVariance ?? 0;
    if (!v) return null;
    const rnd = mulberry32(artSeed(theme.id, "cells"));
    return Array.from({ length: TRACK_CELLS.length + 32 }, () => (rnd() - 0.5) * 2 * v);
  }, [theme.id, theme.cellVariance]);
  return (
    <Group>
      {/* Plate: vertical light-to-dark wash + bevel (outer edge, inner light lip).
          The plate fills the full footprint; the track interior below is scaled
          in (BOARD_INTERIOR_SCALE) so a board-coloured frame rings the cells. */}
      <RoundedRect x={0} y={0} width={size} height={size} r={plateR}>
        <Wash w={plate} size={size} />
      </RoundedRect>
      {theme.plateTop ? (
        <RoundedRect x={0} y={0} width={size} height={size} r={plateR}>
          <Wash w={theme.plateTop} size={size} />
        </RoundedRect>
      ) : null}
      {/* Material, then a vignette, then the rim. Clipped to the plate so a
          vein or a leaf that runs off the edge is cut by the board's own
          rounded corner instead of squaring it off. */}
      {texture && !theme.interior ? (
        <Group clip={plateClip(size)}>
          <ArtLayer art={texture} color={theme.texture!.color} alpha={theme.texture!.alpha} />
        </Group>
      ) : null}
      {theme.vignette ? (
        <RoundedRect x={0} y={0} width={size} height={size} r={plateR}>
          <RadialGradient
            c={vec(size / 2, size / 2)}
            r={size * 0.72}
            colors={["rgba(0,0,0,0)", `rgba(0,0,0,${theme.vignette})`]}
            positions={[0.45, 1]}
          />
        </RoundedRect>
      ) : null}
      <RoundedRect x={1.5 * k} y={1.5 * k} width={size - 3 * k} height={size - 3 * k} r={16 * k} color={theme.boardEdge} style="stroke" strokeWidth={edgeWidth}>
        {theme.edgeDash ? <DashPathEffect intervals={theme.edgeDash} /> : null}
      </RoundedRect>
      <RoundedRect x={4 * k} y={4 * k} width={size - 8 * k} height={size - 8 * k} r={14 * k} color={lip} style="stroke" strokeWidth={1.5 * k} />
      {/* The worked edge, in the clear plate between the lip and the first
          yard tile. That gap is ~3.8% of the board, which is why the band is
          sized off `size` rather than off the cell. */}
      {band ? <ArtLayer art={band} color={theme.band!.color} alpha={theme.band!.alpha} /> : null}


      <Group origin={{ x: center, y: center }} transform={[{ scale: BOARD_INTERIOR_SCALE }]}>

      {/* The deck under the track, when the board's frame and its playing
          surface are different materials. Omitted, the plate shows through the
          grout exactly as before. */}
      {theme.interior ? (
        <>
          <RoundedRect x={0} y={0} width={size} height={size} r={14 * k}>
            <Wash w={theme.interior} size={size} />
          </RoundedRect>
          {/* A material belongs to the surface it is a material OF. A board
              with its own deck is brushed or woven on the deck, not on the
              rail around it — and painting it on the plate would simply put it
              under the deck, where nothing would ever see it. */}
          {texture ? (
            <Group clip={roundedClip(0, 0, size, 14 * k)}>
              <ArtLayer art={texture} color={theme.texture!.color} alpha={theme.texture!.alpha} />
            </Group>
          ) : null}
        </>
      ) : null}

      {/* Yards: raised gradient tile (drop shadow + top lip), inset inner plate,
          and recessed slot discs ringed in the team color. */}
      {COLORS.map((color) => {
        const b = YARD_BLOCKS[color];
        const team = theme.team[color];
        const { pad, w, iw, r: yardR, lipR: yardLipR, bandR: yardBandR, innerR: yardInnerR, lipInset, drop: yardDrop } =
          yardGeometry(cell, b.size);
        const x = b.col * cell + pad;
        const y = b.row * cell + pad;
        const ix = b.col * cell + cell * 0.9;
        const iy = b.row * cell + cell * 0.9;
        const wellBevel = Math.max(1, iw * 0.016);
        return (
          <Group key={`yard-${color}`}>
            <RoundedRect x={x} y={y + yardDrop} width={w} height={w} r={yardR} color={glass ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.18)"} />
            {/* The slab's own side, between the face and its contact shadow —
                the darkest, most saturated tint on the tile, because it is the
                longest path the light takes through the material. Offset half
                as far as the shadow, so the tile's footprint does not grow:
                the clearance below a yard is ~0.16 cells (pad + cellInset) and
                the shadow already spends most of it. */}
            {glass ? (
              <RoundedRect x={x} y={y + yardDrop * 0.55} width={w} height={w} r={yardR} color={shade(team, -0.62)} />
            ) : null}
            {theme.yardStyle === "disc" ? (
              <Group>
                {/* A round bed set into the board's material, with the tile's
                    four corners left to ornament. Square yards are most of why
                    every Ludo board on earth reads the same at a glance; a disc
                    changes the silhouette without moving a single slot — all
                    four still sit inside it (the inner disc is sized off the
                    slot ring, not guessed). */}
                <RoundedRect x={x} y={y} width={w} height={w} r={yardR}>
                  <LinearGradient
                    start={vec(x, y)}
                    end={vec(x, y + w)}
                    colors={[shade(yardPlate, 0.12), yardPlate, shade(yardPlate, -0.16)]}
                    positions={[0, 0.5, 1]}
                  />
                </RoundedRect>
                {band
                  ? ([
                      [-1, -1],
                      [1, -1],
                      [1, 1],
                      [-1, 1],
                    ] as const).map(([sx, sy], i) => (
                      <Path
                        key={`flourish-${color}-${i}`}
                        path={markPath(theme, x + w / 2 + sx * w * 0.4, y + w / 2 + sy * w * 0.4, cell * 0.34, cell * 0.15)}
                        color={theme.band!.yardColor ?? theme.band!.color}
                        opacity={theme.band!.alpha * 0.8}
                      />
                    ))
                  : null}
                <Circle cx={x + w / 2} cy={y + w / 2} r={w * 0.47}>
                  <LinearGradient
                    start={vec(x, y)}
                    end={vec(x, y + w)}
                    colors={[shade(team, 0.22), team, shade(team, -0.18)]}
                    positions={[0, 0.55, 1]}
                  />
                </Circle>
                <Circle cx={x + w / 2} cy={y + w / 2} r={w * 0.47} color="rgba(255,255,255,0.35)" style="stroke" strokeWidth={2} />
              </Group>
            ) : theme.yardStyle === "ring" ? (
              <Group>
                {/* The board's own material, with the seat colour set as a band
                    around it — see BoardTheme.yardStyle on why the tile stops
                    being a solid block of seat colour on these boards. */}
                <RoundedRect x={x} y={y} width={w} height={w} r={yardR}>
                  <LinearGradient
                    start={vec(x, y)}
                    end={vec(x, y + w)}
                    colors={[shade(yardPlate, 0.14), yardPlate, shade(yardPlate, -0.16)]}
                    positions={[0, 0.5, 1]}
                  />
                </RoundedRect>
                <RoundedRect
                  x={x + cell * 0.19}
                  y={y + cell * 0.19}
                  width={w - cell * 0.38}
                  height={w - cell * 0.38}
                  r={yardBandR}
                  color={team}
                  style="stroke"
                  strokeWidth={cell * 0.3}
                />
                <RoundedRect
                  x={x + cell * 0.19}
                  y={y + cell * 0.19}
                  width={w - cell * 0.38}
                  height={w - cell * 0.38}
                  r={yardBandR}
                  color={shade(team, 0.3)}
                  opacity={0.5}
                  style="stroke"
                  strokeWidth={1}
                />
                <RoundedRect x={x + lipInset} y={y + lipInset} width={w - lipInset * 2} height={w - lipInset * 2} r={yardLipR} color="rgba(255,255,255,0.18)" style="stroke" strokeWidth={1.5} />
              </Group>
            ) : glass ? (
              <Group>
                {/* A slab with a light over its top-left shoulder. The wash runs
                    diagonally and ends two stops darker than the old vertical
                    one: a face that only falls off by 18% is a coloured square,
                    however cleanly it is drawn. */}
                <Group opacity={tint}>
                  <RoundedRect x={x} y={y} width={w} height={w} r={yardR}>
                    <LinearGradient
                      start={vec(x, y)}
                      end={vec(x + w * 0.55, y + w)}
                      colors={[shade(team, 0.3), team, shade(team, -0.3), shade(team, -0.46)]}
                      positions={[0, 0.4, 0.82, 1]}
                    />
                  </RoundedRect>
                </Group>
                {/* Specular. Outside the tint group on purpose: plateTint says
                    how deep the SEAT COLOUR is laid into the material, and a
                    highlight is not the seat's colour, it is the room's. Kept
                    short and weak — a sweep that reaches the middle of the tile
                    stops being light on glass and becomes a white smear on
                    plastic, and it takes the seat's colour with it. */}
                <RoundedRect x={x} y={y} width={w} height={w} r={yardR}>
                  <LinearGradient
                    start={vec(x, y)}
                    end={vec(x + w * 0.8, y + w * 0.8)}
                    colors={[
                      `rgba(255,255,255,${(0.2 * glass.gloss).toFixed(3)})`,
                      `rgba(255,255,255,${(0.05 * glass.gloss).toFixed(3)})`,
                      "rgba(255,255,255,0)",
                    ]}
                    positions={[0, 0.24, 0.52]}
                  />
                </RoundedRect>
                {/* A continuous hairline so the tile's edge never breaks, then
                    the two halves of the bevel over it. */}
                <RoundedRect x={x + lipInset} y={y + lipInset} width={w - lipInset * 2} height={w - lipInset * 2} r={yardLipR} color="rgba(255,255,255,0.12)" style="stroke" strokeWidth={1} />
                {/* Bevel. The white lip every other board draws runs the whole
                    way round, which is a light source in four places at once —
                    the one thing that most reliably flattens a raised edge.
                    Here the upper half is lit and the lower half is cut away.
                    Each half is painted with a radial centred on ITS corner, so
                    the two fade out before they meet: a bevel that stops dead
                    halfway along an edge is read as a drawn line, which is the
                    whole thing this is trying not to be. */}
                <Path
                  path={bevelUpper(x + lipInset, y + lipInset, w - lipInset * 2, yardLipR)}
                  style="stroke"
                  strokeWidth={Math.max(1.2, w * 0.011)}
                  strokeCap="round"
                >
                  <RadialGradient
                    c={vec(x, y)}
                    r={w * 0.95}
                    colors={["rgba(255,255,255,0.72)", "rgba(255,255,255,0.28)", "rgba(255,255,255,0)"]}
                    positions={[0.18, 0.6, 1]}
                  />
                </Path>
                <Path
                  path={bevelLower(x + lipInset, y + lipInset, w - lipInset * 2, yardLipR)}
                  style="stroke"
                  strokeWidth={Math.max(1.2, w * 0.011)}
                  strokeCap="round"
                >
                  <RadialGradient
                    c={vec(x + w, y + w)}
                    r={w * 0.95}
                    colors={["rgba(6,12,28,0.62)", "rgba(6,12,28,0.24)", "rgba(6,12,28,0)"]}
                    positions={[0.18, 0.6, 1]}
                  />
                </Path>
              </Group>
            ) : (
              <Group opacity={tint}>
                <RoundedRect x={x} y={y} width={w} height={w} r={yardR}>
                  <LinearGradient start={vec(x, y)} end={vec(x, y + w)} colors={[shade(team, 0.22), team, shade(team, -0.18)]} positions={[0, 0.55, 1]} />
                </RoundedRect>
                <RoundedRect x={x + lipInset} y={y + lipInset} width={w - lipInset * 2} height={w - lipInset * 2} r={yardLipR} color="rgba(255,255,255,0.35)" style="stroke" strokeWidth={2} />
              </Group>
            )}
            {/* A floor under the inner plate, for the boards whose yards are
                cut rather than printed. The plate is sunk, so the light crosses
                more material to reach it and the same tint comes back deeper —
                which is the only honest reason an inner plate should be a
                different colour from the tile around it. Tinted, so it is still
                the seat's own colour that got deeper. */}
            {glass ? (
              <Group opacity={tint}>
                <RoundedRect x={ix} y={iy} width={iw} height={iw} r={yardInnerR}>
                  <LinearGradient
                    start={vec(ix, iy)}
                    end={vec(ix, iy + iw)}
                    colors={[shade(team, -0.3 - 0.22 * glass.depth), shade(team, -0.16 - 0.1 * glass.depth)]}
                  />
                </RoundedRect>
              </Group>
            ) : null}
            {theme.yardStyle === "disc" ? (
              <Circle cx={x + w / 2} cy={y + w / 2} r={w * 0.4} color={theme.cellFill} />
            ) : (
              <RoundedRect x={ix} y={iy} width={iw} height={iw} r={yardInnerR} color={theme.cellFill} />
            )}
            {/* One composed figure per yard, centred (render/boardArt.ts's
                yardEmblem). The yard plates are the largest uninterrupted
                surfaces on the board, and what belongs on a surface like that
                is an emblem — a parterre, a medallion, a constellation — not a
                sprinkling of texture. */}
            {ornament && theme.emblem ? (
              <Group
                clip={
                  theme.yardStyle === "disc"
                    ? circleClip(x + w / 2, y + w / 2, w * 0.4)
                    : roundedClip(ix, iy, iw, yardInnerR)
                }
              >
                <ArtLayer
                  art={yardEmblem(theme.emblem.kind, theme.yardStyle === "disc" ? w * 0.8 : iw)}
                  color={theme.emblem.color}
                  alpha={theme.emblem.alpha}
                  dx={theme.yardStyle === "disc" ? x + w * 0.1 : ix}
                  dy={theme.yardStyle === "disc" ? y + w * 0.1 : iy}
                />
              </Group>
            ) : null}
            {theme.yardStyle === "disc" ? (
              <Circle cx={x + w / 2} cy={y + w / 2} r={w * 0.4} color={shade(team, -0.3)} opacity={0.4} style="stroke" strokeWidth={1.5} />
            ) : (
              <RoundedRect x={ix} y={iy} width={iw} height={iw} r={yardInnerR} color={shade(team, -0.3)} opacity={0.35} style="stroke" strokeWidth={1.5} />
            )}
            {/* What actually makes the plate sunk rather than merely darker:
                the near wall throws a shadow across the top-left of the floor,
                and the far wall catches the light the near one blocked. Drawn
                over the emblem and the cut line, because an occlusion is the
                last thing light does to a surface, not the first. Same two
                paths as the slab's bevel with the tones swapped — a recess is
                a raised tile turned inside out. */}
            {glass ? (
              <Group>
                <Path
                  path={bevelUpper(ix + wellBevel / 2, iy + wellBevel / 2, iw - wellBevel, yardInnerR)}
                  style="stroke"
                  strokeWidth={wellBevel}
                  strokeCap="round"
                >
                  <RadialGradient
                    c={vec(ix, iy)}
                    r={iw}
                    colors={[
                      `rgba(4,10,24,${(0.6 * glass.depth).toFixed(3)})`,
                      `rgba(4,10,24,${(0.22 * glass.depth).toFixed(3)})`,
                      "rgba(4,10,24,0)",
                    ]}
                    positions={[0.15, 0.62, 1]}
                  />
                </Path>
                <Path
                  path={bevelLower(ix + wellBevel / 2, iy + wellBevel / 2, iw - wellBevel, yardInnerR)}
                  style="stroke"
                  strokeWidth={wellBevel * 0.75}
                  strokeCap="round"
                >
                  <RadialGradient
                    c={vec(ix + iw, iy + iw)}
                    r={iw}
                    colors={[
                      `rgba(255,255,255,${(0.34 * glass.depth).toFixed(3)})`,
                      `rgba(255,255,255,${(0.12 * glass.depth).toFixed(3)})`,
                      "rgba(255,255,255,0)",
                    ]}
                    positions={[0.15, 0.62, 1]}
                  />
                </Path>
              </Group>
            ) : null}
            {YARD_SLOTS[color].map(([gx, gy], i) => {
              const cx = gx * cell;
              const cy = gy * cell;
              const r = cell * 0.38;
              return (
                <Group key={`slot-${color}-${i}`}>
                  <Circle cx={cx} cy={cy} r={cell * 0.44} color={shade(theme.slotFill ?? theme.slotEmpty, -0.22)} />
                  <Circle cx={cx} cy={cy} r={r}>
                    <RadialGradient
                      c={vec(cx, cy - r * 0.3)}
                      r={r * 1.6}
                      colors={[shade(theme.slotFill ?? theme.slotEmpty, -0.14), shade(theme.slotFill ?? theme.slotEmpty, 0.1)]}
                    />
                  </Circle>
                  {/* Inner-shadow crescent along the top — reads as a recess. */}
                  <Path path={topArc(cx, cy, r)} color="rgba(0,0,0,0.18)" style="stroke" strokeWidth={3} />
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={cell * 0.44}
                    color={theme.slotRing ?? shade(team, -0.12)}
                    opacity={theme.slotRing ? 1 : 0.5}
                    style="stroke"
                    strokeWidth={1.5}
                  />
                </Group>
              );
            })}
          </Group>
        );
      })}

      {/* Home-column runs: gradient colored path cells */}
      {COLORS.map((color) =>
        HOME_CELLS[color].map(([col, row], i) => (
          <ColorCell
            key={`home-${color}-${i}`}
            x={col * cell}
            y={row * cell}
            cell={cell}
            team={theme.team[color]}
            r={cellR}
            jitter={jitter ? jitter[TRACK_CELLS.length + COLORS.indexOf(color) * 5 + i]! : 0}
            opacity={tint}
          />
        )),
      )}

      {/* Track cells: plain cells get a subtle emboss (light top / dark bottom
          hairline); start cells are colored like the path with a white star. */}
      {TRACK_CELLS.map(([col, row], idx) => {
        const isStart = startIndices.has(idx);
        const cx = (col + 0.5) * cell;
        const cy = (row + 0.5) * cell;
        if (isStart) {
          return (
            <Group key={`track-${idx}`}>
              <ColorCell x={col * cell} y={row * cell} cell={cell} team={startColor(idx, theme)} r={cellR} jitter={0} opacity={tint} />
              <Path path={markPath(theme, cx, cy, cell * 0.3, cell * 0.13)} color="rgba(255,255,255,0.9)" />
            </Group>
          );
        }
        const g = cellInset(cell);
        const j = jitter ? jitter[idx]! : 0;
        return (
          <Group key={`track-${idx}`}>
            {theme.cellTop ? (
              <RoundedRect x={col * cell + g} y={row * cell + g} width={cell - g * 2} height={cell - g * 2} r={cellR}>
                <LinearGradient
                  start={vec(0, row * cell)}
                  end={vec(0, row * cell + cell)}
                  colors={j ? [shade(theme.cellTop, j), shade(theme.cellFill, j)] : [theme.cellTop, theme.cellFill]}
                />
              </RoundedRect>
            ) : (
              <RoundedRect
                x={col * cell + g}
                y={row * cell + g}
                width={cell - g * 2}
                height={cell - g * 2}
                r={cellR}
                color={j ? shade(theme.cellFill, j) : theme.cellFill}
              />
            )}
            <RoundedRect x={col * cell + g} y={row * cell + g} width={cell - g * 2} height={cell - g * 2} r={cellR} color={theme.cellBorder} style="stroke" strokeWidth={1} />
            <Line p1={vec(col * cell + g + 2.5, row * cell + g + 1.1)} p2={vec(col * cell + cell - g - 2.5, row * cell + g + 1.1)} color={emboss.top} strokeWidth={1.2} />
            <Line p1={vec(col * cell + g + 2.5, row * cell + cell - g - 1.1)} p2={vec(col * cell + cell - g - 2.5, row * cell + cell - g - 1.1)} color={emboss.bottom} strokeWidth={1.2} />
            {SAFE.has(idx) && <Path path={markPath(theme, cx, cy, cell * 0.28, cell * 0.12)} color={theme.starColor} />}
          </Group>
        );
      })}

      {/* Center finishing triangles: soft drop shadow, gradient wedges, white seams */}
      <RoundedRect x={6 * cell - 2} y={6 * cell + 2} width={3 * cell + 4} height={3 * cell + 4} r={4} color="rgba(0,0,0,0.15)" />
      {(
        [
          ["green", [6, 6], [9, 6]],
          ["yellow", [9, 6], [9, 9]],
          ["blue", [9, 9], [6, 9]],
          ["red", [6, 9], [6, 6]],
        ] as const
      ).map(([color, a, b]) => (
        <Group key={`center-${color}`}>
          <Path path={triangle([a[0], a[1]], [b[0], b[1]], [7.5, 7.5], cell)}>
            <LinearGradient
              start={vec(7.5 * cell, 6 * cell)}
              end={vec(7.5 * cell, 9 * cell)}
              colors={[shade(theme.team[color], 0.22), theme.team[color], shade(theme.team[color], -0.18)]}
              positions={[0, 0.55, 1]}
            />
          </Path>
          <Path path={triangle([a[0], a[1]], [b[0], b[1]], [7.5, 7.5], cell)} color="rgba(255,255,255,0.5)" style="stroke" strokeWidth={1} />
        </Group>
      ))}
      {/* The medallion sits ON the finishing wedges, not under them: the four
          wedges are opaque and fill the centre square edge to edge, so anything
          drawn beneath is simply not there. Finished pawns land above it (they
          live on the other canvas), which is the right order — a crest is the
          plate the winners stand on. */}
      {theme.crest ? (
        <Path
          path={crestPath(theme.crest.kind, center, center, theme.crest.scale * cell)}
          color={theme.crest.color}
          opacity={theme.crest.alpha}
          style={motifStyle(theme.crest.kind).style}
          strokeWidth={motifStyle(theme.crest.kind).width * theme.crest.scale * cell}
        />
      ) : null}
      <RoundedRect x={6 * cell} y={6 * cell} width={3 * cell} height={3 * cell} r={3} color={theme.boardEdge} style="stroke" strokeWidth={1.5} />
      </Group>

      {/* Placed ornament, clipped to the FRAME — the ring of plate outside the
          playfield. Drawn last and cut by that ring rather than drawn early and
          painted over: the deck wash covers all but the outermost 3% of the
          board, so ornament laid down before it was very nearly invisible. The
          clip is also what enforces the tier's one rule mechanically — an item
          can be any size and still cannot reach a cell a token lands on. */}
      {decor ? (
        <Group clip={frameRing(size)}>
          {decor.map((d, i) => (
            <ArtLayer key={`decor-${i}`} art={d.art} color={d.color} alpha={d.alpha} />
          ))}
        </Group>
      ) : null}

      {/* Soft diagonal sheen over the whole plate. 0.05 is the original
          plastic-board gloss; a lacquer theme raises it, a matte stone one
          drops it nearly to nothing. */}
      <Path path={`M 0 0 L ${size} 0 L 0 ${size * 0.55} Z`} color={`rgba(255,255,255,${sheen})`} />
    </Group>
  );
}

/**
 * Paints a PlateWash into whatever shape encloses it — the plate, the second
 * layer over it, or the deck under the track.
 *
 * The radial form is not decoration: a poured or cast material (resin, glass,
 * glaze) has its brightest point somewhere ON the surface, while a linear wash
 * can only put it along an edge, which is what makes a flat board read as
 * printed. Defaults reproduce the original vertical light-to-dark plate
 * exactly, so a theme that declares no wash is unchanged.
 */
function Wash({ w, size }: { w: PlateWash; size: number }) {
  if (w.angle === "radial") {
    const [fx, fy] = w.center ?? [0.3, 0.1];
    return <RadialGradient c={vec(size * fx, size * fy)} r={size * (w.radius ?? 1.2)} colors={w.colors} positions={w.positions} />;
  }
  return (
    <LinearGradient
      start={vec(0, 0)}
      end={w.angle === "diagonal" ? vec(size, size) : vec(0, size)}
      colors={w.colors}
      positions={w.positions}
    />
  );
}

/** A colored path cell (home runs + start cells): vertical gradient + tonal edge. */
function ColorCell({
  x,
  y,
  cell,
  team,
  r = 2,
  jitter = 0,
  opacity,
}: { x: number; y: number; cell: number; team: string; r?: number; jitter?: number; opacity?: number }) {
  const g = cellInset(cell);
  return (
    <Group opacity={opacity}>
      <RoundedRect x={x + g} y={y + g} width={cell - g * 2} height={cell - g * 2} r={r}>
        <LinearGradient start={vec(x, y)} end={vec(x, y + cell)} colors={[shade(team, 0.16 + jitter), shade(team, -0.1 + jitter)]} />
      </RoundedRect>
      <RoundedRect x={x + g} y={y + g} width={cell - g * 2} height={cell - g * 2} r={r} color={shade(team, -0.25)} opacity={0.4} style="stroke" strokeWidth={1} />
    </Group>
  );
}

/**
 * Gap between a cell's edge and its tile, scaled with the board so the plate
 * color shows through as "grout" at every size — this is what makes Night /
 * Walnut / Sand actually read as their plate color in-game, exactly like the
 * Settings thumbnails (which render this same surface small, where the gaps
 * are proportionally huge).
 */
function cellInset(cell: number): number {
  return Math.max(0.5, cell * 0.045);
}

/**
 * Half a rounded square's perimeter: the top and left edges, and the corner
 * between them. Stroked light on a raised tile and dark inside a sunk one —
 * the whole difference between "there is an edge here" and "the edge faces the
 * light". A stroke all the way round says the light comes from four places at
 * once, which is why the boards that draw one read as printed.
 */
function bevelUpper(x: number, y: number, w: number, r: number) {
  const p = Skia.PathBuilder.Make();
  p.moveTo(x, y + w - r);
  p.lineTo(x, y + r);
  p.arcToTangent(x, y, x + r, y, r);
  p.lineTo(x + w - r, y);
  return p.detach();
}

/** The other half — the right and bottom edges. See bevelUpper. */
function bevelLower(x: number, y: number, w: number, r: number) {
  const p = Skia.PathBuilder.Make();
  p.moveTo(x + w, y + r);
  p.lineTo(x + w, y + w - r);
  p.arcToTangent(x + w, y + w, x + w - r, y + w, r);
  p.lineTo(x + r, y + w);
  return p.detach();
}

/** Stroke path along a circle's top half — the slot recess's inner shadow. */
function topArc(cx: number, cy: number, r: number) {
  const p = Skia.PathBuilder.Make();
  p.addArc(Skia.XYWHRect(cx - r, cy - r, r * 2, r * 2), 180, 180);
  return p.detach();
}

// --- 3D animated pawn -------------------------------------------------------

interface AnimatedPawnProps {
  waypoints: Spot2[];
  /** True for a walkable move — hop cell-by-cell even for one cell. */
  walk: boolean;
  /** Duration of each step. Forward moves are leisurely; a capture retrace is
   *  a fast scurry, since it can cover the whole lap back to the yard. */
  stepMs: number;
  /** This walk is a captured pawn's trip home: it glides the route as one
   *  continuous slide rather than hopping it, and sounds one thock on arrival
   *  instead of 50. */
  retrace: boolean;
  /** Hold before the first hop so its sound can be asked for in time on a
   *  phone whose sound arrives late (render/waypoints.hopPreRollMs). */
  preRollMs: number;
  posKey: string;
  r: number;
  color: string;
  stroke: string;
  /** Wait this many ms before animating — captured tokens wait for the mover. */
  delay: number;
  /** True while this pawn is a legal move this turn — shows the bob + shadow cue. */
  movable: boolean;
  /** 0–3 stagger bucket so co-located movable pawns don't bob in lockstep. */
  phase: number;
  /** False on a device that cannot afford the repeating bob — the lift is then
   *  held still, which leaves this canvas with nothing animating at all. */
  fullMotion: boolean;
  /** Hops without the sound and the tick (see BoardProps.soundColor). */
  quiet: boolean;
}

interface Spot2 {
  x: number;
  y: number;
}

/** A walk in flight, as the UI thread needs it: where it set off from, the
 *  cells it lands on, whether it hops (a retrace glides), how much of each
 *  step is spent in the air (the rest sits on the cell), and how far ahead of
 *  each landing its thock is asked for, in cells of this walk. */
interface WalkRoute {
  from: WalkPt;
  points: WalkPt[];
  hops: boolean;
  air: number;
  retrace: boolean;
  leadCells: number;
}

/** A hop's peak, as a share of the pawn's radius. 0.5 was the old height;
 *  with the slower, calmer hop it read as a skim, and 0.65 was asked for on
 *  device as "a little higher" (2026-09-27). */
const HOP_LIFT_R = 0.65;

/**
 * Memoized. `waypoints` now comes from Board's memoized `renderData`, so on a
 * re-render that only flips the movable set (roll → awaiting-move) the pawns
 * that did not change skip entirely. Skipping a render whose props are all
 * referentially equal is a no-op for the intent/prev refs below — equal props
 * mean an unchanged `posKey`, which is the only thing they latch on.
 */
const AnimatedPawn = memo(function AnimatedPawn({ waypoints, walk, stepMs, retrace, preRollMs, posKey, r, color, stroke, delay, movable, phase, fullMotion, quiet }: AnimatedPawnProps) {
  const last = waypoints[waypoints.length - 1]!;
  const tx = useSharedValue(last.x);
  const ty = useSharedValue(last.y);
  // The "tap me" cue: `bob` yo-yos 0→1 forever; `cue` fades the whole effect
  // (lift + shadow) in and out with `movable` so it never pops on/off.
  const bob = useSharedValue(0);
  const cue = useSharedValue(0);
  /**
   * The fly's sound clock: a shared value nothing draws with, animated purely
   * so its completion callback lands the sound's lead before the pawn does — the
   * thock is owed partway through the fly, at no boundary the fly itself has.
   * Being unread by any Skia node, it never re-records the canvas picture.
   *
   * A walk does not use it: its thocks are read off the walk clock below.
   */
  const sfxClock = useSharedValue(0);
  /**
   * The walk clock: cells walked, up to the route's length, on ONE linear
   * timing for the whole move — from below zero when the move has a pre-roll. Position, lift, landing buzz and thock are all read off
   * it, so none of them can drift against another — see render/walkPath for
   * the per-cell timing chains this replaced and the ~40ms-per-landing lag they
   * built up at 60Hz. `route` is what the clock walks along.
   */
  const walkT = useSharedValue(0);
  const route = useSharedValue<WalkRoute | null>(null);
  /** Off the ground, 0..1 of the hop's peak. Read off the walk clock and kept
   *  apart from ty, so the shadow can stay on the board while the pawn leaves
   *  it. */
  const hop = useSharedValue(0);
  /** Landings buzzed and thocks played so far this walk. Counted rather than
   *  fired on a change: a thock already due on the walk's first frame never
   *  changes (see walkPath.cuesBy), and that silenced every move's first hop. */
  const landed = useSharedValue(0);
  const cued = useSharedValue(0);
  const mounted = useRef(false);
  const prevKey = useRef(posKey);
  const prevSpot = useRef(last);
  // Latch the animation intent for THIS posKey the first time we see it. The
  // render that first detects a position change still holds the true `prev`
  // (a captured pawn's last track cell), so its retrace waypoints are correct.
  // A later re-render for the SAME posKey recomputes prev = current and would
  // flatten the walk into a straight fly — the "captured pawn teleports home"
  // bug. Keying by posKey preserves the cell-by-cell intent even if React
  // defers this effect until after that recompute.
  const intentKey = useRef(posKey);
  const intent = useRef({ waypoints, walk, stepMs, retrace, preRollMs, delay });
  if (posKey !== intentKey.current) {
    intentKey.current = posKey;
    intent.current = { waypoints, walk, stepMs, retrace, preRollMs, delay };
  }

  // Every frame of a walk: stand the pawn where the clock says, and ask for
  // the landing buzz and the thock on the frame the clock crosses them. Runs
  // only while the clock moves — never for a pawn at rest, nor for a captured
  // pawn still waiting out its delay.
  useAnimatedReaction(
    () => walkT.value,
    (t) => {
      const w = route.value;
      if (w === null) return;
      const n = w.points.length;
      const p = walkPoint(w.from, w.points, t, w.air);
      tx.value = p.x;
      ty.value = p.y;
      hop.value = w.hops ? hopHeight(t, n, w.air) : 0;
      const nowLanded = landingsBy(t, n, w.retrace, w.air);
      if (nowLanded > landed.value) {
        landed.value = nowLanded;
        if (!quiet) runOnJS(hopHaptic)();
      }
      const nowCued = cuesBy(t, n, w.retrace, w.leadCells, w.air);
      if (nowCued > cued.value) {
        cued.value = nowCued;
        if (!quiet) runOnJS(hopSound)();
      }
    },
  );

  // Animate ONLY on a real position/spot change. Everything else (re-renders
  // from toasts, highlight toggles, unrelated store writes) must leave the
  // running animation alone — a captured token sits waiting out `delay` while
  // its mover walks over, and that wait must survive intermediate renders
  // (whose recomputed props would otherwise re-trigger this effect and cut the
  // choreography short).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prevKey.current = posKey;
      prevSpot.current = last;
      tx.value = last.x;
      ty.value = last.y;
      return;
    }
    if (posKey !== prevKey.current) {
      prevKey.current = posKey;
      prevSpot.current = last;
      const { waypoints: wps, walk: doWalk, stepMs: step, retrace: isRetrace, preRollMs: preRoll, delay: startDelay } = intent.current;
      const target = wps[wps.length - 1]!;
      // The landing haptic, on the frame the pawn actually touches down.
      // `finished` guards against interrupted moves.
      const onLand = (finished?: boolean) => {
        "worklet";
        if (finished) runOnJS(hopHaptic)();
      };
      // The same beat, the sound's lead earlier, for the thock. Driven by sfxClock
      // below rather than by the hop, so both stay on the animation's clock and
      // neither needs a setTimeout that would drift when several pawns move at
      // once.
      const onCue = (finished?: boolean) => {
        "worklet";
        if (finished && !quiet) runOnJS(hopSound)();
      };
      if (!doWalk) {
        // A fly is one segment on each axis, so it keeps its own timings: there
        // is no chain to drift. It does take over from any walk still running,
        // setting the pawn down if it was caught mid-hop.
        cancelAnimation(walkT);
        hop.value = 0;
        tx.value = withDelay(startDelay, withTiming(target.x, { duration: FLY_MS, easing: Easing.out(Easing.cubic) }));
        ty.value = withDelay(startDelay, withTiming(target.y, { duration: FLY_MS, easing: Easing.out(Easing.cubic) }, onLand));
        // The thock, on sfxClock. The value it counts to is meaningless — only
        // the callback matters.
        cancelAnimation(sfxClock);
        sfxClock.value = 0;
        sfxClock.value = withDelay(
          startDelay,
          withTiming(1, { duration: cueDurations(1, FLY_MS, FLY_MS, soundLeadMs())[0]!, easing: Easing.linear }, onCue),
        );
      } else {
        // Forward moves hop — it is the move's whole character — and sit on
        // each cell for a beat before the next (walkPath.HOP_AIR). A captured
        // pawn glides its route home instead (no lift, no sit), tracking the
        // path round the board's corners as one continuous slide rather than
        // bouncing fifty times; only its arrival buzzes and thocks.
        // Either way the trip takes exactly cells × step — walkDurationMs, which
        // the capture wait and the state pacing are both built on.
        const walkRoute: WalkRoute = {
          // Stamped on the UI thread below, from wherever the pawn really is.
          from: { x: 0, y: 0 },
          points: wps.map((p) => ({ x: p.x, y: p.y })),
          hops: !isRetrace,
          air: isRetrace ? 1 : HOP_AIR,
          retrace: isRetrace,
          leadCells: soundLeadMs() / step,
        };
        const cells = wps.length;
        // The pre-roll, in steps: the clock starts that far below zero, so the
        // pawn stands still for it while the first hop's sound — due at the
        // clock's start — is on its way (walkPath.cuesBy).
        const pre = preRoll / step;
        cancelAnimation(sfxClock); // a fly's thock still pending is not this move's
        runOnUI(() => {
          "worklet";
          // From the live position rather than the last resting spot, so a walk
          // that interrupts a fan shift (or a resync that interrupts a walk)
          // carries on from where the pawn is instead of jumping first.
          landed.value = 0;
          cued.value = 0;
          route.value = { ...walkRoute, from: { x: tx.value, y: ty.value } };
          walkT.value = -pre;
          walkT.value = withDelay(
            startDelay,
            withTiming(cells, { duration: (cells + pre) * step, easing: Easing.linear }),
          );
        })();
      }
    } else if (last.x !== prevSpot.current.x || last.y !== prevSpot.current.y) {
      // Same cell, fan offset shifted (a co-located token came or went).
      prevSpot.current = last;
      cancelAnimation(walkT);
      hop.value = 0;
      tx.value = withTiming(last.x, { duration: 200 });
      ty.value = withTiming(last.y, { duration: 200 });
    }
  }, [posKey, last.x, last.y, tx, ty, sfxClock, walkT, route, hop, landed, cued]);

  // Drive the bob only while this pawn is a legal move. It's a transform-only
  // animation on the Skia Group (the same cheap path the hop uses), so an idle
  // board's picture is still never re-recorded — only the matrix re-submits.
  // The `phase` delay staggers co-located movers so they don't bob in lockstep.
  useEffect(() => {
    if (movable) {
      // Reset to 0 FIRST: withRepeat(reverse) yoyos between the value at start
      // and 1, so a bob frozen mid-cycle from a previous turn would otherwise
      // give a short (or, if frozen at ~1, invisible) bounce. Starting from 0
      // guarantees every mover swings the identical full 0→1→0 amplitude.
      cancelAnimation(bob);
      bob.value = 0;
      cue.value = withTiming(1, { duration: 200 });
      if (fullMotion) {
        bob.value = withDelay(phase * 80, withRepeat(withTiming(1, { duration: 650, easing: Easing.inOut(Easing.sin) }), -1, true));
      } else {
        // Hold the lift still instead of yo-yoing it. The pawn reads as movable
        // exactly the same way — it is raised, with the shadow tucked under it
        // — but once `cue` finishes its 200ms fade nothing on this canvas is
        // moving, so the compositor stops asking for frames entirely.
        bob.value = withTiming(0.6, { duration: 200 });
      }
    } else {
      // Freeze bob where it is (don't reset here) and let `cue` fade to 0 so the
      // lift eases down smoothly. The next activation resets bob to 0 itself.
      cancelAnimation(bob);
      cue.value = withTiming(0, { duration: 200 });
    }
    return () => {
      cancelAnimation(bob);
      cancelAnimation(cue);
    };
  }, [movable, phase, bob, cue, fullMotion]);

  // Pawn: foot position (tx/ty), lifted by the hop and by the "tap me" bob.
  const transform = useDerivedValue(() => [
    { translateX: tx.value },
    { translateY: ty.value - hop.value * r * HOP_LIFT_R - bob.value * cue.value * (r * 0.4) },
  ]);

  // Ground shadow: stays on the board under the pawn's foot — never lifted —
  // squashed into an ellipse, and shrinks as the pawn rises. It shows for the
  // "tap me" lift and for every hop: a pawn and a shadow parting company is
  // what makes a hop read as leaving the board rather than gliding along an
  // arc (the pawn's own foot shadow rides up with it).
  const shadowTransform = useDerivedValue(() => {
    const s = 1 - bob.value * cue.value * 0.18 - hop.value * 0.3;
    return [{ translateX: tx.value }, { translateY: ty.value + r * 0.5 }, { scaleX: s }, { scaleY: 0.32 * s }];
  });
  const shadowOpacity = useDerivedValue(() => Math.max(cue.value * (1 - bob.value * cue.value * 0.4), hop.value * 0.8));

  return (
    <Group>
      <Group transform={shadowTransform} opacity={shadowOpacity}>
        <Circle cx={0} cy={0} r={r * 0.95}>
          <RadialGradient c={vec(0, 0)} r={r * 0.95} colors={["rgba(9,12,16,0.55)", "rgba(9,12,16,0)"]} />
        </Circle>
      </Group>
      <Group transform={transform}>
        <PawnShape r={r} color={color} stroke={stroke} />
      </Group>
    </Group>
  );
});

/**
 * The glossy 3D pawn drawn at the origin (exported for static uses like
 * how-to-play diagrams — wrap in a translated Group to place it).
 *
 * Ludo Club-style standing piece: the base disc sits on the cell (origin ≈
 * cell center) and the tapered body + ball head rise ~1.6r above it, tall
 * enough to overlap the cell behind — the pieces read as standing ON the
 * board, not printed in the squares.
 */
export function PawnShape({ r, color, stroke }: { r: number; color: string; stroke: string }) {
  const bodyGrad = [shade(color, 0.55), color, shade(color, -0.45)];
  const headGrad = [shade(color, 0.72), shade(color, 0.12), shade(color, -0.3)];

  // Base-and-body silhouette: elliptical foot bulging to ±0.70r, sides pulling
  // in to a 0.20r-wide neck at -0.62r (the head sphere sits above it).
  const body = useMemo(() => {
    const p = Skia.PathBuilder.Make();
    p.moveTo(-0.7 * r, 0.42 * r);
    p.quadTo(0, 0.7 * r, 0.7 * r, 0.42 * r); // foot underside
    p.quadTo(0.72 * r, 0.16 * r, 0.5 * r, 0.02 * r); // foot shoulder
    p.quadTo(0.24 * r, -0.18 * r, 0.2 * r, -0.62 * r); // taper to neck
    p.lineTo(-0.2 * r, -0.62 * r);
    p.quadTo(-0.24 * r, -0.18 * r, -0.5 * r, 0.02 * r);
    p.quadTo(-0.72 * r, 0.16 * r, -0.7 * r, 0.42 * r);
    p.close();
    return p.detach();
  }, [r]);

  return (
    <Group>
      {/* Ground shadow under the foot — sells the lift off the cell */}
      <Group transform={[{ translateY: r * 0.5 }, { scaleY: 0.36 }]}>
        <Circle cx={0} cy={0} r={r * 0.92} color="rgba(0,0,0,0.32)" />
      </Group>

      {/* Foot + tapered body */}
      <Path path={body}>
        <RadialGradient c={vec(-r * 0.35, -r * 0.15)} r={r * 1.7} colors={bodyGrad} />
      </Path>
      <Path path={body} color={stroke} style="stroke" strokeWidth={1.2} />

      {/* Collar where the neck meets the head */}
      <Group transform={[{ translateY: -r * 0.62 }, { scaleY: 0.4 }]}>
        <Circle cx={0} cy={0} r={r * 0.34} color={shade(color, -0.2)} />
      </Group>

      {/* Head */}
      <Circle cx={0} cy={-r * 1.08} r={r * 0.46}>
        <RadialGradient c={vec(-r * 0.18, -r * 1.26)} r={r * 0.8} colors={headGrad} />
      </Circle>
      <Circle cx={0} cy={-r * 1.08} r={r * 0.46} color={stroke} style="stroke" strokeWidth={1.2} />

      {/* Gloss highlight */}
      <Circle cx={-r * 0.14} cy={-r * 1.22} r={r * 0.14} color="rgba(255,255,255,0.65)" />
    </Group>
  );
}

// --- Layout / geometry helpers ---------------------------------------------

/** Compute each token's pixel spot, fanning out tokens that share a cell. */
function computeLayout(tokens: Token[], cell: number): Map<string, Spot> {
  const groups = new Map<string, Token[]>();
  for (const t of tokens) {
    const key = cellKey(t);
    const list = groups.get(key);
    if (list) list.push(t);
    else groups.set(key, [t]);
  }

  const layout = new Map<string, Spot>();
  // Sized so the standing pawn (≈2.2r tall) clearly overtops its cell.
  const baseR = cell * 0.4;
  for (const group of groups.values()) {
    const n = group.length;
    group.forEach((token, i) => {
      const base = tokenCenterPx(token.color, token.position, tokenIndex(token.id), cell);
      if (n === 1) {
        layout.set(token.id, { x: base.x, y: base.y, r: baseR });
        return;
      }
      const ringR = cell * (n <= 4 ? 0.2 : 0.26);
      const angle = (2 * Math.PI * i) / n - Math.PI / 2;
      const scale = n <= 2 ? 0.78 : n <= 4 ? 0.66 : 0.52;
      layout.set(token.id, {
        x: base.x + Math.cos(angle) * ringR,
        y: base.y + Math.sin(angle) * ringR,
        r: baseR * scale,
      });
    });
  }
  return layout;
}

/**
 * Delay (ms) before a captured token starts walking home: it waits until the
 * capturing mover reaches its cell. Zero for ordinary moves.
 */
function capturedDelay(token: Token, prev: TokenPosition | undefined, moverHopMs: Map<number, number>): number {
  if (prev && typeof prev === "object" && prev.type === "track" && token.position === "home") {
    return moverHopMs.get(prev.index) ?? 0;
  }
  return 0;
}

/** Tokens sharing this key occupy the same board cell and fan out. */
function cellKey(t: Token): string {
  if (t.position === "home") return `home-${t.id}`;
  if (t.position === "finished") return `fin-${t.id}`;
  if (t.position.type === "track") return `t${t.position.index}`;
  return `h${t.color}-${t.position.index}`;
}

function tokenIndex(tokenId: string): number {
  return Number(tokenId.split("-")[1] ?? 0);
}

function startColor(idx: number, theme: BoardTheme): string {
  const entry = (Object.entries(START_CELL_INDEX) as [PlayerColor, number][]).find(([, v]) => v === idx);
  return entry ? theme.team[entry[0]] : theme.cellFill;
}

/** Lighten (amt > 0) or darken (amt < 0) a #RRGGBB color toward white/black. */
function triangle(a: number[], b: number[], c: number[], cell: number) {
  const p = Skia.PathBuilder.Make();
  p.moveTo(a[0]! * cell, a[1]! * cell);
  p.lineTo(b[0]! * cell, b[1]! * cell);
  p.lineTo(c[0]! * cell, c[1]! * cell);
  p.close();
  return p.detach();
}

/**
 * Paints one Art bundle (render/boardArt.ts) in a single color, offset by
 * (dx, dy).
 *
 * The offset is baked into the paths rather than applied with a Group
 * transform, and that is deliberate: a Group carrying BOTH a clip and a
 * transform does not agree between renderers on which space the clip is in, and
 * the yard inlay needs both. Getting it wrong put three of the four yards'
 * clips off the board entirely — the art was generated, and invisible.
 *
 * Strokes and marks are each merged into ONE path per alpha bucket rather than
 * drawn node by node: a foliage texture is ~60 leaves and a Greek key is ~60
 * polylines, and 120 extra Skia nodes on a picture that already carries ~500 is
 * a real cost to record on a weak device. Bucketing by alpha keeps the depth
 * that varied opacity gives a texture while collapsing the node count to a
 * handful.
 */
function ArtLayer({ art, color, alpha, dx = 0, dy = 0 }: { art: Art; color: string; alpha: number; dx?: number; dy?: number }) {
  const buckets = useMemo(() => {
    const round = (a: number) => Math.round(Math.min(1, Math.max(0, a)) * 4) / 4;
    const fills = new Map<number, ReturnType<typeof Skia.PathBuilder.Make>>();
    const strokes = new Map<string, { path: ReturnType<typeof Skia.PathBuilder.Make>; w: number; a: number }>();

    for (const d of art.dots) {
      const key = round(d.a);
      let p = fills.get(key);
      if (!p) fills.set(key, (p = Skia.PathBuilder.Make()));
      p.addCircle(d.x + dx, d.y + dy, d.r);
    }
    for (const m of art.marks) {
      const key = round(m.a);
      let p = fills.get(key);
      if (!p) fills.set(key, (p = Skia.PathBuilder.Make()));
      appendGlyph(p, m.glyph, m.x + dx, m.y + dy, m.r, m.rot, m.sx ?? 1, m.sy ?? 1);
    }
    for (const m of art.motifs) {
      // Engine turning is cut, not inlaid, so it joins the stroke buckets and
      // the filled ornaments join the fills — motifStyle is the same rule the
      // dice faces follow (render/faceMotifs.ts).
      const style = motifStyle(m.kind);
      if (style.style === "fill") {
        const key = round(m.a);
        let p = fills.get(key);
        if (!p) fills.set(key, (p = Skia.PathBuilder.Make()));
        appendMotif(p, m.kind, m.x + dx, m.y + dy, m.r);
      } else {
        const w = Math.round(style.width * m.r * 2) / 2;
        const key = `${round(m.a)}:${w}`;
        let entry = strokes.get(key);
        if (!entry) strokes.set(key, (entry = { path: Skia.PathBuilder.Make(), w, a: round(m.a) }));
        appendMotif(entry.path, m.kind, m.x + dx, m.y + dy, m.r);
      }
    }
    for (const st of art.strokes) {
      // Width is bucketed too — a stroke path can only carry one width.
      const w = Math.round(st.w * 2) / 2;
      const key = `${round(st.a)}:${w}`;
      let entry = strokes.get(key);
      if (!entry) strokes.set(key, (entry = { path: Skia.PathBuilder.Make(), w, a: round(st.a) }));
      st.pts.forEach(([x, y], i) => (i === 0 ? entry!.path.moveTo(x + dx, y + dy) : entry!.path.lineTo(x + dx, y + dy)));
    }
    return { fills: [...fills.entries()].map(([a, path]) => [a, path.detach()] as const), strokes: [...strokes.values()].map(({ path, ...style }) => ({ ...style, path: path.detach() })) };
  }, [art, dx, dy]);

  return (
    <Group>
      {buckets.fills.map(([a, path], i) => (
        <Path key={`f${i}`} path={path} color={color} opacity={alpha * a} />
      ))}
      {buckets.strokes.map((s, i) => (
        <Path key={`s${i}`} path={s.path} color={color} opacity={alpha * s.a} style="stroke" strokeWidth={s.w} strokeCap="round" strokeJoin="round" />
      ))}
    </Group>
  );
}

/** The plate's own rounded rect, as a clip for the texture pass. */
/** Boards at least this big draw the frame at its designed point sizes. */
const FRAME_FULL_SIZE = 180;

/** 1 for a full-size board; below FRAME_FULL_SIZE, the board's share of it. */
function frameScale(size: number) {
  return Math.min(1, size / FRAME_FULL_SIZE);
}

/**
 * The plate's corner radius: 18 on any full-size board, and a tenth of the
 * board below that. A view that clips a BoardSurface should round its corners
 * by this, so the clip follows the plate instead of cutting it or leaving a gap.
 */
export function plateRadius(size: number) {
  return 18 * frameScale(size);
}

function plateClip(size: number) {
  const r = plateRadius(size);
  const p = Skia.PathBuilder.Make();
  p.addRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, size, size), r, r));
  return p.detach();
}

/** A round yard bed, as a clip for its emblem. */
function circleClip(cx: number, cy: number, r: number) {
  const p = Skia.PathBuilder.Make();
  p.addCircle(cx, cy, r);
  return p.detach();
}

/** A yard plate's rounded rect, as a clip for its emblem. */
/**
 * The plate minus the playfield: the band of board between the rim and the
 * first cell. `BOARD_INTERIOR_SCALE` is what makes it exist — the track is
 * scaled in, and this is the margin that leaves.
 */
function frameRing(size: number) {
  const inset = (size * (1 - BOARD_INTERIOR_SCALE)) / 2;
  const hole = Skia.PathBuilder.Make();
  const r = 14 * frameScale(size);
  hole.addRRect(Skia.RRectXY(Skia.XYWHRect(inset, inset, size - inset * 2, size - inset * 2), r, r));
  return Skia.Path.MakeFromOp(plateClip(size), hole.detach(), 2 /* Difference */) ?? plateClip(size);
}

function roundedClip(x: number, y: number, w: number, r: number) {
  const p = Skia.PathBuilder.Make();
  p.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, w), r, r));
  return p.detach();
}

/**
 * The start/safe-square marking: the theme's glyph, or the original star.
 *
 * The star branch is kept rather than routed through appendGlyph("star") so the
 * four original themes draw the exact path they always drew — their inner/outer
 * ratios differ by a hair between the two call sites, and "classic is not
 * restyled" is a promise the theme test enforces on colour and this keeps on
 * geometry.
 */
function markPath(theme: BoardTheme, cx: number, cy: number, outer: number, inner: number) {
  if (!theme.glyph || theme.glyph === "star") return starPath(cx, cy, outer, inner);
  const p = Skia.PathBuilder.Make();
  appendGlyph(p, theme.glyph, cx, cy, outer);
  return p.detach();
}

/** The centre medallion's path (render/faceMotifs.ts ornament, board-scaled). */
function crestPath(kind: Parameters<typeof appendMotif>[1], cx: number, cy: number, r: number) {
  const p = Skia.PathBuilder.Make();
  appendMotif(p, kind, cx, cy, r);
  return p.detach();
}

function starPath(cx: number, cy: number, outer: number, inner: number, points = 5) {
  const p = Skia.PathBuilder.Make();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.close();
  return p.detach();
}
