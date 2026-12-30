/**
 * The daily bonus: a road of seven squares with the player's pawn on it. Claiming is a
 * move: the pawn hops to today's square and the coins fly to the counter on Home. The
 * last square is home, and the pawn stays there for as long as no day is missed.
 *
 * This is the ONLY place a bonus is claimed. GetCoinsSheet links here rather
 * than claiming inline, so there is one claim path and one set of edge cases.
 * The server is idempotent by UTC date regardless (opDailyBonus CAS), so a
 * double-tap or a second device can't pay twice — the UI just shouldn't imply
 * otherwise.
 *
 * What the road shows is decided in lib/dailyRoad.ts.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { centreOf, type PrizePoints, type ViewRef } from "./GiftNoteSheet";
import { KEY_DETAIL, KeyLines, Price } from "./Price";
import { RaisedWindow } from "./RaisedWindow";
import { RewardFlight, flying, type Flight } from "./RewardFlight";
import { RoadPawn, type Stand } from "./RoadPawn";
import { ROAD_RED, RoadSquare, spokenPrize } from "./RoadSquare";
import { PROBLEM } from "./SetupParts";
import { WhiteKey } from "./WhiteKey";
import { useWallet } from "../store/walletStore";
import { isTimeout } from "../net/api";
import { useConfig } from "../store/configStore";
import { dailyRoad, roadFit, type DailyRoad, type Prize, type RoadFit, type RoadLeg } from "../lib/dailyRoad";
import type { Currency } from "../lib/gifts";
import { PushPromptOffer } from "../lib/pushPromptOffer";
import { playSound } from "../lib/sound";
import { win as winHaptic } from "../lib/haptics";
import { useLayout } from "../lib/useLayout";
import { useEffectsTier } from "../lib/useMotion";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** After the window has gone, so the question doesn't open over it. */
const REMIND_AFTER_MS = 400;

interface DailyBonusSheetProps {
  onClose: () => void;
  /** Where the coins and gems fly to. */
  pills?: () => PrizePoints;
  /** True from the claim until everything has arrived, so the counters can wait for it. */
  onPaying?: (paying: boolean) => void;
  /** One of them has reached its counter. */
  onArrive?: (kind: Currency) => void;
}

export function DailyBonusSheet({ onClose, pills, onPaying, onArrive }: DailyBonusSheetProps) {
  const t = useT();
  const economy = useConfig((s) => s.config.economy);
  const gemsOn = useConfig((s) => s.config.gems.enabled);
  const streakDay = useWallet((s) => s.streakDay);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const known = useWallet((s) => s.balance !== null);
  const refreshing = useWallet((s) => s.refreshing);
  const claimDailyBonus = useWallet((s) => s.claimDailyBonus);
  const still = useEffectsTier() === "still";

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** The road as it was when Claim was pressed, until the pawn lands on the new square. */
  const [held, setHeld] = useState<DailyRoad | null>(null);
  /** Out of the yard: where in the card the pawn hops to. */
  const [leaving, setLeaving] = useState<Stand | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const paid = useRef<Prize | null>(null);

  const now = dailyRoad({ streakDay, bonusClaimable }, economy, gemsOn);
  const live = known ? now : { ...now, claim: null, tomorrow: null };
  const road = held ?? live;
  const fit = useRoadFit(live.days.length);
  const { scale, square, spots, slim } = fit;

  const roadView = useRef<ViewRef>(null);
  const card = useRef<ViewRef>(null);
  /** The day the pawn is on its way to. It leaves when the claim is answered, and the squares change as it lands. */
  const [going, setGoing] = useState<number | null>(null);
  const pawn = going ?? road.pawn;

  // The reminder question is asked once the window has gone, because it never opens over
  // one: they just banked a day, which is the moment it is worth something. Our sheet
  // asks first; registerForPush raises the OS dialog only if they say yes.
  const open = useRef(true);
  const claimed = useRef(false);
  const remind = () => setTimeout(() => void PushPromptOffer.onClaim(), REMIND_AFTER_MS);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (claimed.current) remind();
    };
  }, []);

  /** The server has answered: move the pawn to the day it says, and pay on arrival. */
  const walk = (pays: boolean) => {
    if (pays) {
      if (!open.current) return void remind();
      claimed.current = true;
      paid.current = live.claim;
    }
    const next = dailyRoad(useWallet.getState(), economy, gemsOn).pawn;
    if (next === live.pawn) return arrive();
    if (live.pawn === 0) {
      const a = roadView.current?.getBoundingClientRect();
      const b = card.current?.getBoundingClientRect();
      const to = standOn(next, fit);
      if (!a || !b) return arrive();
      setLeaving({ x: a.x - b.x + to.x, y: a.y - b.y + to.y, scale: 1 });
    }
    setGoing(next);
  };

  /** Its foot is on the square: the square turns, and the coins leave for the counter. */
  const arrive = () => {
    setHeld(null);
    setGoing(null);
    const prize = paid.current;
    paid.current = null;
    if (!prize) return onPaying?.(false);
    playSound("cheer");
    winHaptic();
    const box = roadView.current?.getBoundingClientRect();
    const spot = spots[dailyRoad(useWallet.getState(), economy, gemsOn).pawn - 1];
    if (still || !box || !spot) return onPaying?.(false);
    const from = { x: box.x + spot.x, y: box.y + spot.y };
    const trip: Flight = { from: { coin: from, gem: prize.gems > 0 ? from : undefined }, to: pills?.() ?? {} };
    if (flying(trip).length > 0) setFlight(trip);
    else onPaying?.(false);
  };

  const landed = () => {
    setFlight(null);
    onPaying?.(false);
  };

  const onClaim = async () => {
    if (busy || held || !live.claim) return;
    setBusy(true);
    setHeld(live);
    onPaying?.(true);
    try {
      const claimed = await claimDailyBonus();
      if (claimed > 0) {
        setNote(null);
        walk(true);
      } else {
        // Already taken today — another device, or a retry that raced the claim.
        setNote(t("home.alreadyClaimed"));
        walk(false);
      }
      await useWallet.getState().refresh();
    } catch (e) {
      // A failed request is NOT a spent bonus. Saying "already claimed" here
      // sent players away from coins that were still theirs to take; the refresh
      // below puts the button back so they can simply try again.
      //
      // An UNANSWERED call is different from a refusal: the claim may have been
      // applied and only the reply was lost, so telling the player to check
      // their connection is wrong as often as it is right. The claim is
      // idempotent by construction — daily_bonus_claim (0033) does the whole
      // thing in one transaction under an ext_id of daily:<user>:<date> — so
      // simply asking again is safe, and answers the question properly whether
      // the first attempt landed or not.
      let settled = false;
      if (isTimeout(e)) {
        try {
          // Paid now, or paid by the claim whose answer was lost: the coins are theirs.
          await claimDailyBonus();
          setNote(null);
          walk(true);
          settled = true;
        } catch {
          // still unreachable — fall through to the connection note
        }
      }
      if (!settled) {
        setHeld(null);
        onPaying?.(false);
        // Say what actually went wrong. A blanket "check your connection" over
        // every failure is why this was impossible to diagnose from a
        // screenshot: an unreachable server, a refused claim and a bug in the
        // client all read identically. Only a genuinely unanswered call gets
        // the connection wording now.
        setNote(
          isTimeout(e)
            ? t("home.bonusServerFailed")
            : t("bonus.claimFailed", { reason: e instanceof Error ? e.message : String(e) }),
        );
      }
      await useWallet.getState().refresh();
    } finally {
      setBusy(false);
    }
  };

  const working = busy || held !== null;
  return (
    <RaisedWindow
      title={t("home.dailyBonus")}
      onClose={onClose}
      scale={scale}
      gap={fit.gap}
      padTop={fit.padTop}
      padBottom={fit.padBottom}
      corner={
        <View ref={card} collapsable={false}>
          {pawn === 0 || leaving ? (
            <>
              <Yard scale={scale} slim={slim} />
              <RoadPawn width={pawnWidth(fit)} at={leaving ?? inYard(fit)} hops={!still} onLand={arrive} onRest={() => setLeaving(null)} />
            </>
          ) : null}
        </View>
      }
      over={flight ? <RewardFlight flight={flight} onLand={(kind) => onArrive?.(kind)} onDone={landed} /> : null}
      footer={
        <View style={{ gap: fit.gap }}>
          {note ? (
            <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: road.claim ? PROBLEM : palette.mutedSteel, textAlign: "center" }}>
              {note}
            </Text>
          ) : null}
          {road.claim ? (
            <WhiteKey height={fit.key} label={working ? t("home.claiming") : t("bonus.claim")} working={working} onPress={() => void onClaim()}>
              <KeyLines title={working ? t("home.claiming") : t("bonus.claim")} scale={scale}>
                <Price amount={road.claim.coins} size={14.5 * scale} color={KEY_DETAIL} />
                {road.claim.gems > 0 ? <Price amount={road.claim.gems} currency="gems" size={14.5 * scale} color={KEY_DETAIL} /> : null}
              </KeyLines>
            </WhiteKey>
          ) : road.tomorrow ? (
            <Tomorrow prize={road.tomorrow} height={fit.key} scale={scale} />
          ) : (
            // Not known yet: the wallet is on its way, or couldn't be reached.
            <WhiteKey
              height={fit.key}
              label={refreshing ? t("common.loading") : t("common.retry")}
              disabled={refreshing}
              onPress={() => void useWallet.getState().refresh()}
            />
          )}
        </View>
      }
    >
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: "#B4BCC8", textAlign: "center", marginHorizontal: 6 }}>
        {road.home ? t("bonus.howHome", { coins: road.days.at(-1)!.coins }) : t("bonus.how")}
      </Text>
      <View ref={roadView} collapsable={false} style={{ height: fit.roadHeight }}>
        <Road fit={fit} reached={road.pawn} />
        {road.days.map((day, i) => {
          const last = i === road.days.length - 1;
          const width = last ? fit.inner : square.w;
          return (
            <View key={day.day} style={{ position: "absolute", left: spots[i]!.x - width / 2, top: spots[i]!.y - square.h / 2 }}>
              <RoadSquare day={day} last={last} home={road.home} taken={day.day === road.pawn} width={width} height={square.h} scale={scale} slim={slim} />
            </View>
          );
        })}
        {pawn > 0 ? (
          <RoadPawn
            width={pawnWidth(fit)}
            at={standOn(pawn, fit)}
            hops={!still && going !== null}
            hidden={leaving !== null}
            onLand={arrive}
          />
        ) : null}
      </View>
    </RaisedWindow>
  );
}

/** The sizes for this screen. The rules are in lib/dailyRoad.ts. */
function useRoadFit(days: number): RoadFit {
  const { width, height } = useSafeAreaFrame();
  const { insets, scale } = useLayout();
  return useMemo(
    () => roadFit({ width, height, top: insets.top, bottom: insets.bottom, scale, days }),
    [width, height, insets.top, insets.bottom, scale, days],
  );
}

const pawnWidth = (fit: RoadFit) => (fit.slim ? 38 : 46) * fit.scale;

/** Where the pawn's foot is on a day's square: a little below its middle, and to the right on the wide one. */
function standOn(day: number, { spots, scale, slim, inner }: RoadFit): Stand {
  const spot = spots[day - 1]!;
  const aside = day === spots.length ? inner * 0.3 : 4 * scale;
  return { x: spot.x + aside, y: spot.y - (slim ? 8 : 9) * scale, scale: 1 };
}

/** And in the yard, from the card's top left corner. */
function inYard({ scale, slim }: RoadFit): Stand {
  return slim ? { x: 32 * scale, y: 12 * scale, scale: 0.95 } : { x: 37 * scale, y: 14.7 * scale, scale: 0.91 };
}

/** The circle on the card's corner that the pawn starts from. */
function Yard({ scale, slim }: { scale: number; slim: boolean }) {
  const size = (slim ? 38 : 44) * scale;
  const ring = (d: number, color: string) => (
    <View style={{ position: "absolute", left: (size - d) / 2, top: (size - d) / 2 - size * 0.06, width: d, height: d, borderRadius: d / 2, backgroundColor: color }} />
  );
  return (
    <View style={{ position: "absolute", left: (slim ? 12 : 14) * scale, top: (slim ? 5 : 7) * scale, width: size, height: size + 3, borderRadius: size / 2, backgroundColor: "#8E2439" }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ROAD_RED }}>
        {ring(size * 0.84, "#FFFFFF")}
        {ring(size * 0.57, "#FF8FA0")}
      </View>
    </View>
  );
}

/** The pipe behind the pawn is the road's red, and ahead of it steel. */
const PIPE = {
  walked: { body: "#E8506B", light: "#FF9FB0", arrow: "#FFFFFF" },
  ahead: { body: "#93A0BA", light: "#C6D0E2", arrow: "#2A3342" },
  rim: "#0A0D12",
} as const;

/** The pipe that joins the days, under the squares, with arrows for the way it goes. */
function Road({ fit: { legs, pipe, arrow, scale }, reached }: { fit: RoadFit; reached: number }) {
  const bar = (key: string, { from, to }: RoadLeg, thick: number, color: string, shift = 0) => (
    <View
      key={key}
      style={{
        position: "absolute",
        left: Math.min(from.x, to.x) - thick / 2 + shift,
        top: Math.min(from.y, to.y) - thick / 2 + shift,
        width: Math.abs(from.x - to.x) + thick,
        height: Math.abs(from.y - to.y) + thick,
        borderRadius: thick / 2,
        backgroundColor: color,
      }}
    />
  );
  // Two edges of a turned box, like Tick: its corner is the tip.
  const side = arrow * Math.SQRT2;
  const line = 2.6 * scale;
  return (
    <>
      {legs.map((leg, i) => bar(`rim${i}`, leg, pipe + 5 * scale, PIPE.rim))}
      {legs.map((leg, i) => {
        const look = i + 1 < reached ? PIPE.walked : PIPE.ahead;
        return (
          <Fragment key={i}>
            {bar("body", leg, pipe, look.body)}
            {bar("light", leg, 2.5 * scale, look.light, -pipe * 0.24)}
            {leg.arrows.map((at, k) => (
              <View
                key={k}
                style={{
                  position: "absolute",
                  left: at.x - side / 2,
                  top: at.y - side / 2,
                  width: side,
                  height: side,
                  borderTopWidth: line,
                  borderRightWidth: line,
                  borderColor: look.arrow,
                  borderRadius: line / 3,
                  // The tip is a corner, so the box is moved back by half its reach.
                  transform: [{ rotate: `${leg.turn + 45}deg` }, { translateX: -side / 4 }, { translateY: side / 4 }],
                }}
              />
            ))}
          </Fragment>
        );
      })}
    </>
  );
}

/** In the key's place once today is claimed. */
function Tomorrow({ prize, height, scale }: { prize: Prize; height: number; scale: number }) {
  const t = useT();
  const size = 15 * scale;
  return (
    <View
      accessible
      accessibilityLabel={`${t("bonus.tomorrow")} ${spokenPrize(prize)}`}
      style={{ minHeight: height, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "center", columnGap: 7 }}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: size, color: "#D6DCE6" }}>{t("bonus.tomorrow")}</Text>
      <Price amount={prize.coins} size={size} />
      {prize.gems > 0 ? <Price amount={prize.gems} currency="gems" size={size} /> : null}
    </View>
  );
}
