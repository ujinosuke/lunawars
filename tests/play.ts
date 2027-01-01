import { expect, it } from 'vitest';
import { nextActions } from '../src/core/ai';
import { apply, type GameEvent } from '../src/core/game';
import { createGame, type GameState } from '../src/core/state';
import { STAGES } from '../src/data/stages';

/** 手番の側の番が終わるか決着がつくまで動かす。違法な操作なら apply が例外を投げる。 */
export function playPhase(s: GameState): { state: GameState; events: GameEvent[] } {
  const { side } = s;
  const events: GameEvent[] = [];
  for (let i = 0; s.side === side && !s.result; i++) {
    if (i > 200) throw new Error('番が終わらない');
    for (const a of nextActions(s)) {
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
  it.each(STAGES.filter((_, i) => i % 4 === part).map(({ map }) => [map.name, map] as const))('%s を最後まで反則なしで戦える', (_, map) => {
    let s = createGame(map, 1);
    while (!s.result) s = playPhase(s).state;
    expect(s.result.reason).not.toBe('surrender');
  }, 60_000);
}
