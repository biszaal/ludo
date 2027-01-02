/**
 * The reward spin (server: migration 0086), in its own full-screen window
 * (SpinWindow). Pressed or flicked, either way round, it is the same spin.
 *
 * The server picks every prize. Setting off claims first; the wheel then turns
 * onto the segment the server answered with, using the wheel the server says
 * it drew from (not the one shown before the tap), so a tier that changed at
 * the daily reset can never land on the wrong prize. A claim that fails leaves
 * the spin owed and the button live; the store retries with the same request
 * id, so a lost reply can't pay twice.
 *
 * Opened with nothing owed (from a countdown or locked tile), it shows the
 * wheel the next daily spin uses (the server's `preview`, 0089) and says when
 * that spin comes. An older server sends no preview, and the sheet then shows
 * only the countdown, as before.
 *
 * A mystery box, an avatar or a dice design (0106) gets a moment of its own once
 * the wheel has stopped on it: PrizeReveal, laid over all but the button.
 *
 * No odds are shown (decided 6 Dec 2026). That is only allowed because every
 * spin is free: if a spin can ever be bought, with money, gems or coins, the
 * App Store and Google Play require each prize's odds before the purchase.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import {
  cancelAnimation,
  Easing,
  runOnJS,
  runOnUI,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { CoinShower, type Shower } from "./CoinShower";
import { mouth, PrizeReveal, type RevealStage } from "./PrizeReveal";
import { SpinWheel, WheelBeams } from "./SpinWheel";
import { GoldButton, SpinNote, SpinTitle, SpinTopBar, SpinWindow, StreakLamps, useSpinLayout, type Balances } from "./SpinWindow";
import { useEntitlements } from "../store/entitlementsStore";
import { useProfile } from "../store/profileStore";
import { useSpin } from "../store/spinStore";
import { useWallet } from "../store/walletStore";
import { formatCountdown, msUntilReset, rimMetal, streakFor, tileView, wheelTarget, type Prize, type Segment, type SpinState, type Streak } from "../lib/spin";
import { wearable } from "../lib/cosmetics";
import { angleStep, flickSpeed, FREE_SPEED, landing, MIN_FLICK_MS, MIN_FREE_MS, SETTLE_MS, slowing, spinSpeed, SPIN_UP, touchAngle, WIND_UP } from "../lib/wheelMotion";
import { formatExact } from "../lib/format";
import { useEffectsTier } from "../lib/useMotion";
import { playSound, warmReactionSound } from "../lib/sound";
import { tapLight, win as winHaptic } from "../lib/haptics";
import { BEHIND, projectPolar, TILT } from "../render/wheelView";
import { useT } from "../i18n";

type Phase = "idle" | "spinning" | "won";
type Tier = "bronze" | "silver" | "gold";

/** How long the free spin could go on for if the server never answered. */
const FREE_MS = 60_000;
/** The beams are drawn this much wider than the wheel's own light. */
const BEAMS_REACH = 1.7;
/** The shop reads what is owned from the server when it opens; this is for now. */
const own = (sku: string) => useEntitlements.setState((s) => (s.owned.includes(sku) ? s : { owned: [...s.owned, sku] }));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function SpinSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const layout = useSpinLayout();
  const { width, height } = layout;
  // Someone who asked for less motion gets a short, plain turn onto the prize. A
  // phone that struggles still gets the show; the wheel itself draws less.
  const full = useEffectsTier() !== "still";
  const state = useSpin((s) => s.state);
  const claim = useSpin((s) => s.claim);
  const coins = useWallet((s) => s.balance);
  const gems = useWallet((s) => s.gems);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const next = state?.next ?? null;
  // Nothing owed: the wheel that is coming, to look at (never spun from here).
  const preview = next ? null : state?.preview ?? null;
  const waitingWheel = next ? { wheel: next.wheel, segments: next.segments } : preview;

  const rotation = useSharedValue(0);
  const landingFrom = useSharedValue(0);
  const beams = useSharedValue(0.5);
  const [phase, setPhase] = useState<Phase>("idle");
  // The wheel on screen: its name picks the rim, its segments the wedges.
  const [shown, setShown] = useState<{ wheel: string; segments: Segment[] } | null>(waitingWheel);
  // What the window said when the spin set off. The store moves on to the next
  // spin the moment the server answers; the window waits for the wheel.
  const [held, setHeld] = useState<{ label: string; match: boolean; streak: Streak | null; coins: number | null; gems: number | null } | null>(null);
  const [paid, setPaid] = useState(true);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weak, setWeak] = useState(false);
  const [winner, setWinner] = useState<number | null>(null);
  const [shower, setShower] = useState<Shower | null>(null);
  // A special prize on show, and whether an avatar or dice was put on.
  const [reveal, setReveal] = useState<RevealStage | null>(null);
  const [worn, setWorn] = useState(false);
  const balances = useRef<Balances>({});

  // Closed mid-spin: a claim or an animation that finishes afterwards must not
  // touch state, play the cheer or buzz over Home.
  const mounted = useRef(true);
  useEffect(() => {
    warmReactionSound("whoosh");
    return () => {
      mounted.current = false;
    };
  }, []);
  // One spin at a time, decided before React re-renders: two taps in the same
  // frame both see phase "idle", but only the first finds this unset.
  const busy = useRef(false);

  // While nothing is turning, show the wheel the next spin will use (or, with
  // nothing owed, the one the next daily spin will).
  useEffect(() => {
    if (phase === "idle") setShown(waitingWheel);
  }, [phase, next, preview]);

  const label = (s: SpinState | null): string => {
    const daily = s?.next ? (s.next.source === "daily" ? s.next.wheel : null) : s?.preview?.wheel;
    if (daily) return t("spin.tileWheel", { tier: t(`spin.tier.${daily as Tier}`) });
    if (!s?.next) return "";
    return s.next.source === "first" ? t("spin.source.first") : t("spin.source.match", { n: s?.owed?.match ?? 1 });
  };

  const pay = () => setPaid(true);

  const landed = (p: Prize, segment: number, jackpot: boolean) => {
    if (!mounted.current) return;
    busy.current = false;
    landingFrom.value = 0;
    setWinner(segment);
    setPrize(p);
    setPhase("won");
    if (p.item || p.box) setReveal("shut");
    playSound(p.box ? "ding" : "win");
    if (jackpot) playSound("cheer");
    winHaptic();
    if (p.item) return pay();
    if (p.box) return; // paid out when the player opens it
    const from = projectPolar(0.62, 0, 0.1);
    pour(p, jackpot, { x: (width - layout.wheel) / 2 + from.x * layout.wheel, y: layout.wheelTop + from.y * layout.wheel });
  };

  /** Send the coins or gems to their balance, which counts up as they arrive. */
  const pour = (p: Prize, jackpot: boolean, from: { x: number; y: number }) => {
    const home = balances.current[p.gems ? "gem" : "coin"];
    if (!full || !home) return pay();
    setShower({ prize: p, jackpot, from, home });
  };

  const openBox = () => {
    if (reveal !== "shut") return;
    tapLight();
    setReveal("opening");
  };
  const boxBurst = () => {
    if (!prize) return;
    setReveal("done");
    playSound("win");
    winHaptic();
    pour(prize, false, mouth(layout));
  };
  const wear = () => {
    const it = prize?.item ? wearable(prize.item) : null;
    if (!it) return;
    tapLight();
    if (it.category === "avatar") useProfile.getState().setAvatar(it.item.id);
    else useProfile.getState().setDiceSkin(it.item.id);
    playSound("pop");
    setWorn(true);
    setReveal("done");
  };

  // A tick per peg: a light haptic, and a click once the wheel has slowed
  // enough for clicks to be heard one by one rather than as a buzz.
  const lastHaptic = useRef(0);
  const lastClick = useRef(0);
  const onPegPass = useCallback(() => {
    const now = Date.now();
    if (now - lastHaptic.current > 60) {
      lastHaptic.current = now;
      tapLight();
    }
    if (full && now - lastClick.current > 110) {
      lastClick.current = now;
      playSound("tap");
    }
  }, [full]);

  /** Set the wheel turning at once. It keeps going until `land` or `coast`. */
  const setOff = (speed: number, flicked: boolean) => {
    if (!full) return;
    playSound("whoosh");
    const r = rotation.value;
    const away = flicked ? r : r + SPIN_UP.deg;
    const free = withTiming(away + speed * FREE_MS, { duration: FREE_MS, easing: Easing.linear });
    rotation.value = flicked
      ? free
      : withSequence(
          withTiming(r - WIND_UP.deg, { duration: WIND_UP.ms, easing: Easing.out(Easing.quad) }),
          withTiming(away, { duration: SPIN_UP.ms, easing: Easing.in(Easing.quad) }),
          free,
        );
  };

  // A spin that ends without a prize (refused, offline) coasts to a stop
  // instead of freezing mid-turn.
  const coast = (speed: number) => {
    if (!full) return;
    cancelAnimation(rotation);
    rotation.value = withTiming(rotation.value + speed * 260, { duration: 700, easing: Easing.out(Easing.cubic) });
  };

  /** Onto the prize, from wherever the wheel is on the frame this runs. */
  const land = (won: { prize: Prize; segment: number; segments: Segment[] }, speed: number) => {
    const count = won.segments.length;
    const { prize: p, segment } = won;
    const jackpot = !!won.segments[segment]?.jackpot;
    if (jackpot && full) warmReactionSound("cheer");
    runOnUI(() => {
      "worklet";
      const done = (finished?: boolean) => {
        "worklet";
        if (finished) runOnJS(landed)(p, segment, jackpot);
      };
      const from = rotation.value;
      if (!full) {
        rotation.value = withTiming(wheelTarget(segment, count, from, 1), { duration: 1200, easing: Easing.out(Easing.cubic) }, done);
        return;
      }
      const l = landing(segment, count, from, speed);
      landingFrom.value = Math.abs(speed);
      rotation.value = withSequence(
        withTiming(l.past, { duration: l.ms, easing: slowing }),
        withTiming(l.rest, { duration: SETTLE_MS, easing: Easing.inOut(Easing.quad) }, done),
      );
    })();
  };

  // Also behind "Spin again": straight into the next spin, no second tap.
  // `flick` is the speed the player's own finger gave it.
  const spin = async (flick: number | null = null) => {
    if (!next || busy.current) return;
    busy.current = true;
    const speed = flick ?? FREE_SPEED;
    setError(null);
    setWeak(false);
    setPrize(null);
    setShower(null);
    setWinner(null);
    setReveal(null);
    setWorn(false);
    setPaid(false);
    setShown({ wheel: next.wheel, segments: next.segments });
    setHeld({ label: label(state), match: next.source === "match", streak: streakFor(state, streakDay, bonusClaimable), coins, gems });
    tapLight();
    setPhase("spinning");
    setOff(speed, flick !== null);
    const turning = wait(full ? (flick === null ? MIN_FREE_MS : MIN_FLICK_MS) : 0);
    const stop = () => {
      busy.current = false;
      pay();
      coast(speed);
      setPhase("idle");
    };
    try {
      const result = await claim(next.source);
      if (result?.ok && result.prize.item) own(result.prize.item);
      await turning;
      if (!mounted.current) return;
      if (result === null || !result.ok) {
        stop(); // not owed any more: the store has refreshed what is
        if (result?.ok === false && result.reason === "disabled") onClose();
        return;
      }
      setShown({ wheel: result.wheel, segments: result.segments });
      land(result, speed);
    } catch {
      if (!mounted.current) return;
      stop();
      setError(t("spin.error"));
    }
  };

  // --- The player's own hand on the wheel ---------------------------------------
  // The responder is made once; this is what it finds on the day.
  const hand = { ready: !!next && phase !== "spinning", won: phase === "won", spin, middle: { x: layout.wheel / 2, y: layout.wheel * projectPolar(0, 0, 0.04).y } };
  const latest = useRef(hand);
  latest.current = hand;
  const responder = useMemo(() => {
    let angle = 0;
    let turned = 0;
    let from = 0;
    let start = { x: 0, y: 0 };
    let track: [number, number][] = [];
    const at = (dx: number, dy: number) => {
      const { middle } = latest.current;
      return touchAngle(start.x + dx - middle.x, start.y + dy - middle.y, Math.cos(TILT));
    };
    const letGo = () => {
      const now = Date.now();
      const flick = flickSpeed(track, now);
      const speed = spinSpeed(flick);
      if (speed !== null) return void latest.current.spin(speed);
      rotation.value = withTiming(from + turned + flick * 260, { duration: 420, easing: Easing.out(Easing.quad) });
      if (Math.abs(turned) > 4) setWeak(true);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.ready && !busy.current,
      onMoveShouldSetPanResponder: () => latest.current.ready && !busy.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        // Taking hold of a wheel that has paid out is asking for the next one.
        if (latest.current.won) {
          setPrize(null);
          setWinner(null);
          setPhase("idle");
        }
        cancelAnimation(rotation);
        start = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
        angle = at(0, 0);
        turned = 0;
        from = rotation.value;
        track = [[Date.now(), 0]];
      },
      onPanResponderMove: (_e, g) => {
        const to = at(g.dx, g.dy);
        turned += angleStep(angle, to);
        angle = to;
        rotation.value = from + turned;
        track.push([Date.now(), turned]);
        if (track.length > 40) track.splice(0, 20);
      },
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
    });
  }, [rotation]);

  const segments = shown?.segments ?? next?.segments ?? null;
  const wheelName = shown?.wheel ?? next?.wheel ?? "silver";
  const during = phase === "idle" ? null : held;
  // Once a match spin has paid, its "2 left today" is out of date.
  const chip = !during ? label(state) : phase === "won" && during.match ? (next?.source === "match" ? label(state) : "") : during.label;
  const streak = during ? during.streak : streakFor(state, streakDay, bonusClaimable);
  const view = tileView(state, Date.now());
  // Shown whenever nothing is owed, the locked first-game state included.
  const untilReset = msUntilReset(state, Date.now());
  const countdown = untilReset !== null ? formatCountdown(untilReset) : null;
  const nextIn = countdown ? t("spin.next", { time: t("spin.countdown", { h: countdown.h, m: countdown.m }) }) : undefined;

  const thing = prize?.item ? wearable(prize.item) : null;
  const won = !prize
    ? ""
    : prize.item
      ? t("spin.wonItem", { name: thing?.item.label ?? t(prize.item.startsWith("dice.") ? "shop.dice" : "shop.avatar") })
      : prize.gems
        ? t("spin.wonGems", { n: formatExact(prize.gems) })
        : t("spin.wonCoins", { n: formatExact(prize.coins ?? 0) });

  let note: React.ReactNode = null;
  if (error) note = <SpinNote small={error} />;
  else if (prize) {
    note = <SpinNote key="prize" bright huge={winner !== null && !!shown?.segments[winner]?.jackpot} big={won} small={next ? undefined : nextIn} />;
  } else if (phase === "idle") {
    note = next ? (
      <SpinNote small={t(weak ? "spin.harder" : "spin.flickHint")} />
    ) : (
      <SpinNote big={nextIn} small={view.kind === "locked" ? t("spin.tileLocked") : t("spin.matchHint", { max: state?.matchMax ?? 3 })} />
    );
  }

  const beamsSide = layout.wheel * BEHIND * BEAMS_REACH;
  const wheelLeft = (width - layout.wheel) / 2;
  return (
    <SpinWindow onClose={onClose}>
      <View pointerEvents="none" style={{ position: "absolute", left: (width - beamsSide) / 2, top: layout.wheelTop + (layout.wheel - beamsSide) / 2 }}>
        <WheelBeams size={layout.wheel} reach={BEAMS_REACH} power={beams} />
      </View>
      {/* A special prize brings its own words, and a box must not be given away. */}
      {reveal ? null : <SpinTitle layout={layout} title={t("spin.title")} wheel={chip} metal={rimMetal(wheelName)} />}
      {segments ? (
        <View
          {...responder.panHandlers}
          style={{ position: "absolute", left: wheelLeft, top: layout.wheelTop, width: layout.wheel, height: layout.wheel }}
        >
          <SpinWheel
            segments={segments}
            wheel={wheelName}
            rotation={rotation}
            landingFrom={landingFrom}
            size={layout.wheel}
            winner={phase === "won" ? winner : null}
            beams={beams}
            onPegPass={onPegPass}
          />
        </View>
      ) : null}
      {streak && !reveal ? (
        <View pointerEvents="none" style={{ position: "absolute", left: layout.side, right: layout.side, top: layout.lampsTop }}>
          <StreakLamps streak={streak} layout={layout} />
        </View>
      ) : null}
      <View
        accessibilityLiveRegion="polite"
        pointerEvents="none"
        style={{ position: "absolute", left: layout.side, right: layout.side, top: layout.noteTop, height: layout.noteHeight, justifyContent: "center" }}
      >
        {reveal ? null : note}
      </View>
      {reveal && prize ? (
        <PrizeReveal
          layout={layout}
          prize={prize}
          stage={reveal}
          won={won}
          small={worn ? t("spin.inUse") : reveal === "done" && !next ? nextIn : undefined}
          onOpen={openBox}
          onBurst={boxBurst}
          onLater={() => setReveal(null)}
        />
      ) : null}
      <SpinTopBar
        top={layout.barTop}
        side={layout.side}
        coins={paid ? coins : (held?.coins ?? coins)}
        gems={paid ? gems : (held?.gems ?? gems)}
        onClose={onClose}
        onPlaced={(kind, at) => {
          balances.current[kind] = at;
        }}
      />
      <View style={{ position: "absolute", left: layout.buttonSide, right: layout.buttonSide, top: layout.buttonTop }}>
        {phase === "spinning" ? (
          <GoldButton label={t("spin.button")} onPress={() => {}} disabled height={layout.button} />
        ) : prize?.box && reveal && reveal !== "done" ? (
          <GoldButton label={t("spin.open")} onPress={openBox} disabled={reveal === "opening"} height={layout.button} />
        ) : reveal === "shut" && thing ? (
          <GoldButton label={t(thing.category === "dice" ? "spin.useDice" : "spin.wear")} onPress={wear} height={layout.button} />
        ) : next ? (
          <GoldButton label={t(phase === "won" ? "spin.again" : "spin.button")} onPress={() => void spin()} height={layout.button} />
        ) : (
          <GoldButton label={t("spin.done")} onPress={onClose} height={layout.button} />
        )}
      </View>
      {shower ? (
        <CoinShower
          shower={shower}
          width={width}
          height={height}
          onLand={() => {
            pay();
            playSound("ding");
          }}
          onDone={() => setShower(null)}
        />
      ) : null}
    </SpinWindow>
  );
}
