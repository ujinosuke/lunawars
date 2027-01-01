import { describe, expect, it } from 'vitest';
import { nextActions } from '../src/core/ai';
import { apply, type GameEvent } from '../src/core/game';
import { createGame, unitAt, type GameState } from '../src/core/state';
import { MAP_SMELTER, MAPS, type MapDef } from '../src/data/maps';
import { STAGES } from '../src/data/stages';
import type { Side, UnitTypeId } from '../src/data/units';

type U = [Side, UnitTypeId, number, number, number?];

/** 9×9 の道路マップ。司令塔は左上と右下。 */
function setup(units: U[], tiles: Record<string, string> = {}, stock: MapDef['stock'] = []): GameState {
  const rows = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => tiles[`${c},${r}`] ?? (c + r === 0 ? 'A' : c + r === 16 ? 'B' : '=')).join(''));
  const map: MapDef = { id: 'test', name: 'test', rows, units: units.map(([side, type, c, r]) => ({ side, type, c, r })), stock };
  const s = createGame(map, 1);
  return { ...s, units: s.units.map((u, i) => ({ ...u, count: units[i][4] ?? 8 })) };
}

/** 手番の側の番が終わるか決着がつくまで動かす。違法な操作なら apply が例外を投げる。 */
function playPhase(s: GameState): { state: GameState; events: GameEvent[] } {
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

describe('敵AI', () => {
  it('司令塔を占領できるなら、攻撃より先に占領して勝つ', () => {
    const { state } = playPhase(setup([[0, 'infantry', 8, 6], [0, 'tank', 4, 4], [1, 'truck', 4, 2]]));
    expect(state.result).toEqual({ winner: 0, reason: 'capture' });
  });

  it('司令塔を占領されそうなら、部隊でふさぐ', () => {
    const { state } = playPhase(setup([[0, 'heavy', 2, 1], [0, 'tank', 3, 0], [1, 'bike', 0, 7], [1, 'tank', 8, 8]]));
    expect(state.units.some((u) => u.type === 'bike')).toBe(true);
    expect(unitAt(state, { c: 0, r: 0 })?.side).toBe(0);
  });

  it('番を終えたとき、防げるなら司令塔を空けない', () => {
    const s = setup([[0, 'tank', 0, 0], [1, 'bike', 0, 8], [1, 'truck', 4, 4]]);
    expect(unitAt(playPhase(s).state, { c: 0, r: 0 })?.side).toBe(0);
  });

  it('届く工場を占領する', () => {
    const { events } = playPhase(setup([[0, 'infantry', 2, 2], [1, 'tank', 8, 7]], { '3,3': 'F' }, [{ c: 3, r: 3, units: ['tank'] }]));
    expect(events.some((e) => e.type === 'factoryCaptured')).toBe(true);
  });

  it('先に間接攻撃をしてから、近接攻撃をする', () => {
    const { events } = playPhase(setup([[0, 'tank', 2, 4], [0, 'artillery', 1, 4], [1, 'tank', 4, 4]]));
    const battles = events.filter((e) => e.type === 'battle');
    expect(battles[0]?.attacker.type).toBe('artillery');
    expect(battles.length).toBe(2);
  });

  it('砲撃バギーは近づいて2マス先から撃ち、離れて番を終える', () => {
    const { events } = playPhase(setup([[0, 'rocketBuggy', 2, 4], [1, 'heavy', 7, 4]]));
    const own = events.filter((e) => e.type === 'moved' || e.type === 'battle');
    expect(own.map((e) => e.type)).toEqual(['moved', 'battle', 'moved']);
  });

  it('勝ち目のない攻撃はしない', () => {
    const { events } = playPhase(setup([[0, 'infantry', 2, 4, 2], [0, 'tank', 0, 1], [1, 'fortress', 4, 4]]));
    expect(events.some((e) => e.type === 'battle' && e.attacker.type === 'infantry')).toBe(false);
  });

  it('傷ついた部隊は工場に戻って回復する', () => {
    const { events } = playPhase(setup([[0, 'heavy', 2, 3, 2], [0, 'tank', 0, 1], [1, 'tank', 8, 7]], { '2,1': 'a' }));
    expect(events.some((e) => e.type === 'stored' && e.unit.type === 'heavy')).toBe(true);
  });

  it('固定砲は、工場の隣の輸送車に積んで前へ運び、降ろす', () => {
    let s = setup([[0, 'truck', 1, 2], [1, 'tank', 8, 7], [1, 'heavy', 8, 6], [1, 'heavy', 7, 7]], { '1,1': 'a' }, [{ c: 1, r: 1, units: ['cannon'] }]);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const out = playPhase(s);
      seen.push(...out.events.map((e) => e.type));
      s = apply(out.state, { type: 'endPhase' }).state; // 相手は動かない
    }
    expect(seen).toContain('loaded');
    expect(seen).toContain('unloaded');
  });

  it('元の状態を変えず、同じ盤面には同じ手を返す', () => {
    const s = createGame(MAP_SMELTER, 1);
    const copy = structuredClone(s);
    expect(nextActions(s)).toEqual(nextActions(copy));
    expect(s).toEqual(copy);
  });

  it.each([...MAPS, ...STAGES.map((x) => x.map)].map((m) => [m.name, m] as const))('%s を最後まで反則なしで戦える', (_, map) => {
    let s = createGame(map, 1);
    while (!s.result) s = playPhase(s).state;
    expect(s.result.reason).not.toBe('surrender');
  }, 30_000);
});
