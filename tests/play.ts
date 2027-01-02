import { expect, it } from 'vitest';
import { AI_LEVELS, LEVEL_NAMES, nextActionsAt, type AiLevel } from '../src/core/aiLevel';
import { apply, type GameEvent } from '../src/core/game';
import { createGame, type GameState } from '../src/core/state';
import { STAGES } from '../src/data/stages';

/** 手番の側の番が終わるか決着がつくまで動かす。違法な操作なら apply が例外を投げる。 */
export function playPhase(s: GameState, level: AiLevel = 'normal'): { state: GameState; events: GameEvent[] } {
  const { side } = s;
  const events: GameEvent[] = [];
  for (let i = 0; s.side === side && !s.result; i++) {
    if (i > 200) throw new Error('番が終わらない');
    for (const a of nextActionsAt(s, level)) {
      const out = apply(s, a);
      s = out.state;
      events.push(...out.events);
      if (s.result) break;
    }
  }
  return { state: s, events };
}

/** 4つのファイルに分けて並行に進めるため、part 番目の組の面だけを戦う。 */
export function playStages(part: number): void {
  const games = STAGES.filter((_, i) => i % 4 === part).flatMap(({ map }) => AI_LEVELS.map((level) => [map.name, LEVEL_NAMES[level], map, level] as const));
  it.each(games)('%s を、強さ「%s」で最後まで反則なしで戦える', (_, __, map, level) => {
    let s = createGame(map, 1);
    while (!s.result) s = playPhase(s, level).state;
    expect(s.result.reason).not.toBe('surrender');
  }, 60_000);
}
