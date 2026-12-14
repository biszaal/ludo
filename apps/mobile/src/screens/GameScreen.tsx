/**
 * Local game screen — wires the shared GameView to the local hot-seat store.
 * Input is disabled during a bot's turn (the bot plays on its own timer).
 * In vs-AI games the human seat carries the device profile; bot seats are
 * labeled by color. Rematch restarts with the same setup.
 *
 * Reactions work locally too (reactions-only — there is nobody to text): the
 * emoji pops as a bubble on the human's chip with its sound, purely on-device.
 */

import { useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../components/Button";
import { CoinGlyph } from "../components/CoinsPill";
import { GemGlyph } from "../components/GemGlyph";
import { GameView, type GameChat } from "../components/GameView";
import { resolveEmoji } from "../lib/emoji";
import { firstGameHint } from "../lib/firstGameFlow";
import { playSound } from "../lib/sound";
import { useConfig } from "../store/configStore";
import { useGameStore } from "../store/gameStore";
import { useProfile } from "../store/profileStore";
import { colorLabel, useT } from "../i18n";
import { font, palette, space } from "../theme";


export function GameScreen() {
  const t = useT();
  const state = useGameStore((s) => s.state);
  const validMoves = useGameStore((s) => s.validMoves);
  const lastRoll = useGameStore((s) => s.lastRoll);
  const rollSeq = useGameStore((s) => s.rollSeq);
  const bustHold = useGameStore((s) => s.bustHold);
  const message = useGameStore((s) => s.message);
  const botIds = useGameStore((s) => s.botIds);
  const lastConfig = useGameStore((s) => s.lastConfig);
  const roll = useGameStore((s) => s.roll);
  const selectToken = useGameStore((s) => s.selectToken);
  const leaveGame = useGameStore((s) => s.leaveGame);
  const newLocalGame = useGameStore((s) => s.newLocalGame);
  const isCurrentBot = useGameStore((s) => s.isCurrentBot);
  const displayName = useProfile((s) => s.displayName);
  const avatarId = useProfile((s) => s.avatarId);
  const diceSkinId = useProfile((s) => s.diceSkinId);
  const firstStage = useProfile((s) => s.firstGameStage);
  const firstReward = useConfig((s) => s.config.event.firstGameReward);

  // Local reactions-only chat: my emoji bubbles on my chip, with its voice.
  const [myBubble, setMyBubble] = useState<{ value: string; kind: "reaction"; seq: number } | null>(null);

  if (!state) return null;

  const botTurn = isCurrentBot();
  const vsAI = botIds.length > 0;
  const active = state.players.find((p) => p.id === state.currentTurnPlayerId)!;
  const botLabel = t("status.thinking", { color: colorLabel(active.color) });

  // vs AI: rotate the board so the human's seat is bottom-left. Pass & play keeps
  // the fixed orientation (the device is shared, so there's no single "you").
  const human = vsAI ? state.players.find((p) => !botIds.includes(p.id)) : undefined;
  const humanColor = human?.color;

  // Reactions in local play (vs AI only — pass & play has no single "you"):
  // one-way, on-device bubbles; the chat sheet stays hidden (reactionsOnly).
  const chat: GameChat | undefined =
    vsAI && human
      ? {
          events: [],
          unread: 0,
          latestBubbles: myBubble ? { [human.userId]: myBubble } : {},
          myUserId: human.userId,
          onSendReaction: (value) => {
            const spec = resolveEmoji(value);
            if (spec) playSound(spec.sound);
            setMyBubble({ value, kind: "reaction", seq: (myBubble?.seq ?? 0) + 1 });
          },
          onSendMessage: () => {},
          onOpened: () => {},
          reactionsOnly: true,
        }
      : undefined;

  // vs AI: the human seat is "you"; pass & play seats stay color-named.
  const nameFor = (playerId: string): string | null => {
    if (!vsAI) return null;
    if (botIds.includes(playerId)) {
      const bot = state.players.find((p) => p.id === playerId)!;
      return t("status.aiSeat", { color: colorLabel(bot.color) });
    }
    return displayName;
  };

  // The instant first game (lib/firstGameFlow.ts): Skip is on the board the
  // whole game and goes straight to the lobby. Skip is the one way to give up
  // the welcome gift, so it retires the stage itself; any other way out
  // (the menu, the app closing) leaves the gift owed to the next finished game.
  const showSkip = firstStage === "playing" && state.status === "active";
  const skipFirstGame = () => {
    useProfile.getState().setFirstGameStage("done");
    leaveGame();
  };
  // What finishing pays, said on the board while it is still on offer.
  const hint = firstGameHint(firstStage, firstReward, state.status === "active");

  return (
    <View style={{ flex: 1 }}>
    <GameView
      inviteFriendsAfter
      state={state}
      validMoves={validMoves}
      lastRoll={lastRoll}
      rollSeq={rollSeq}
      message={message}
      canAct={!botTurn && !bustHold && state.status === "active"}
      bustHold={bustHold}
      waitingLabel={botTurn ? botLabel : null}
      onRoll={roll}
      onSelectToken={selectToken}
      onLeave={leaveGame}
      onRematch={lastConfig ? () => newLocalGame(lastConfig) : undefined}
      nameFor={nameFor}
      avatarFor={(playerId) => (vsAI && !botIds.includes(playerId) ? avatarId : null)}
      diceSkinFor={(playerId) => (vsAI && !botIds.includes(playerId) ? diceSkinId : null)}
      viewColor={humanColor}
      chat={chat}
    />
    {(showSkip || hint) && (
      <SafeAreaView pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}>
        {showSkip && <Button label={t("intro.skip")} onPress={skipFirstGame} variant="ghost" compact />}
        {hint && (
          <View
            pointerEvents="none"
            accessible
            accessibilityLabel={`${t("firstGame.finishHint")}: ${hint.coins > 0 ? `${hint.coins} ${t("firstGame.coinsA11y")}` : ""} ${hint.gems > 0 ? `${hint.gems} ${t("firstGame.gemsA11y")}` : ""}`.trim()}
            style={{ marginTop: space.xs, maxWidth: "58%", alignItems: "center", gap: 2 }}
          >
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
              {t("firstGame.finishHint")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              {hint.coins > 0 && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <CoinGlyph size={14} />
                  <Text style={{ fontFamily: font.display, fontSize: 14, color: palette.porcelain }}>{hint.coins}</Text>
                </View>
              )}
              {hint.gems > 0 && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <GemGlyph size={14} />
                  <Text style={{ fontFamily: font.display, fontSize: 14, color: palette.porcelain }}>{hint.gems}</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </SafeAreaView>
    )}
    </View>
  );
}
