/**
 * The curated subset of engine RuleConfig flags surfaced as "house rules" when
 * starting a local game. Blockades stay hidden (off in v1), and the bonus-roll
 * flags for capture/finish stay at their defaults — exposing every flag would
 * be noise, not choice. Online games always use DEFAULT_RULES.
 */

import type { RuleConfig } from "@ludo/engine";
import type { StringKey } from "../i18n";

export interface ExposedRule {
  key: keyof RuleConfig;
  label: StringKey;
  hint: StringKey;
}

export const EXPOSED_RULES: ExposedRule[] = [
  { key: "leaveYardOnSix", label: "rules.sixToLeave", hint: "rules.pawnsNeedSix" },
  { key: "extraTurnOnSix", label: "rules.extraRollOnSix", hint: "rules.extraRollLong" },
  { key: "threeSixesForfeit", label: "rules.threeSixes", hint: "rules.threeSixesLong" },
  { key: "exactRollToFinish", label: "rules.exactRoll", hint: "game.overshoot" },
  { key: "safeSquares", label: "rules.safeSquares", hint: "rules.noCapturesOnStars" },
  { key: "protectStacks", label: "rules.pairsProtect", hint: "rules.pairsProtectLong" },
];
