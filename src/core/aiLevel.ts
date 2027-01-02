import { AI_WEIGHTS, nextActions, type AiWeights } from './ai';
import { STRONG_WEIGHTS, strongActions, type StrongWeights } from './aiStrong';
import type { Action } from './game';
import type { GameState } from './state';

/** 敵AIの強さ。弱い順。 */
export const AI_LEVELS = ['weak', 'normal', 'strong'] as const;
export type AiLevel = (typeof AI_LEVELS)[number];
export const LEVEL_NAMES: Record<AiLevel, string> = { weak: '弱', normal: '普通', strong: '強' };

export const isAiLevel = (x: unknown): x is AiLevel => AI_LEVELS.includes(x as AiLevel);

/** 損害も危険も気にせず、届く敵を手当たり次第に攻撃する。 */
export const WEAK_WEIGHTS: AiWeights = { progress: 2.5, caution: 0, selfLoss: 0, attackBar: -100 };

/** level の強さで、次の行動を決める。change は強さを調べる道具が数値を変えるときに使う。 */
export function nextActionsAt(s: GameState, level: AiLevel, change: Partial<StrongWeights> = {}): Action[] {
  if (level === 'strong') return strongActions(s, { ...STRONG_WEIGHTS, ...change });
  return nextActions(s, { ...(level === 'weak' ? WEAK_WEIGHTS : AI_WEIGHTS), ...change });
}
