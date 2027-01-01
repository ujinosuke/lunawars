import { describe, expect, it } from 'vitest';
import { attackTargets, canAttack, isSurrounded, LUCK, luckFrom, matchup, remaining } from '../src/core/combat';
import { apply } from '../src/core/game';
import { distance, neighbors, sameHex } from '../src/core/hex';
import { hexKey, reachable } from '../src/core/movement';
import { createGame, getUnit, type GameState } from '../src/core/state';
import { MAP_RILLE, type MapDef } from '../src/data/maps';
import type { Side, UnitTypeId } from '../src/data/units';

type U = [Side, UnitTypeId, number, number, number?];

/** 9×9 の道路マップ（地形効果0）。tiles で一部の地形を上書きする。司令塔は左上と右下。 */
function setup(units: U[], tiles: Record<string, string> = {}): GameState {
  const rows = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => tiles[`${c},${r}`] ?? (c + r === 0 ? 'A' : c + r === 16 ? 'B' : '=')).join(''));
  const map: MapDef = { name: 'test', rows, units: units.map(([side, type, c, r]) => ({ side, type, c, r })) };
  const s = createGame(map, 1);
  return { ...s, units: s.units.map((u, i) => ({ ...u, count: units[i][4] ?? 8 })) };
}
const reach = (s: GameState, id: number) => reachable(s, getUnit(s, id));
const match = (s: GameState, a = 0, d = 1) => matchup(s, getUnit(s, a), getUnit(s, d));

describe('ヘックス', () => {
  it('隣は6つで距離1、隣どうしは対称', () => {
    for (const h of [{ c: 4, r: 4 }, { c: 3, r: 4 }]) {
      const ns = neighbors(h);
      expect(new Set(ns.map(hexKey)).size).toBe(6);
      for (const n of ns) {
        expect(distance(h, n)).toBe(1);
        expect(neighbors(n).some((x) => sameHex(x, h))).toBe(true);
      }
    }
  });
  it('離れた距離', () => {
    expect(distance({ c: 0, r: 0 }, { c: 4, r: 0 })).toBe(4);
    expect(distance({ c: 0, r: 0 }, { c: 4, r: 2 })).toBe(4);
    expect(distance({ c: 0, r: 0 }, { c: 4, r: 4 })).toBe(6);
  });
});

describe('移動', () => {
  it('地形コストを払い、車両は山と谷に入れない', () => {
    const s = setup([[0, 'heavy', 4, 4]], { '4,3': 'w', '4,5': 'M', '5,4': 'v', '4,2': 'h' });
    const r = reach(s, 0);
    expect(r.get('4,3')?.cost).toBe(3);
    expect(r.has('4,5')).toBe(false);
    expect(r.has('5,4')).toBe(false);
  });
  it('歩兵は谷に入ると残り移動力を使い切る', () => {
    const wall = Object.fromEntries(Array.from({ length: 9 }, (_, r) => [`5,${r}`, 'v']));
    const r = reach(setup([[0, 'infantry', 4, 4]], wall), 0);
    expect(r.get('5,4')?.cost).toBe(3);
    expect(r.has('6,4')).toBe(false);
  });
  it('移動力が残っていない歩兵は谷に入れない', () => {
    const wall = Object.fromEntries(Array.from({ length: 9 }, (_, r) => [`5,${r}`, 'v']));
    expect(reach(setup([[0, 'infantry', 1, 4]], wall), 0).has('5,4')).toBe(false);
  });
  it('敵ZOCに入ると止まり、通り抜けられない', () => {
    // 敵3部隊のZOCが縦に並んで壁になる
    const s = setup([[0, 'fighter', 1, 4], [1, 'infantry', 5, 1], [1, 'infantry', 5, 4], [1, 'infantry', 5, 7]]);
    const r = reach(s, 0);
    expect(r.has('4,4')).toBe(true);
    expect([...r.values()].some((x) => x.hex.c >= 6)).toBe(false);
  });
  it('ZOCの中からでも1ヘックスは動ける', () => {
    const s = setup([[0, 'tank', 4, 4], [1, 'tank', 4, 3], [1, 'tank', 4, 5]]);
    const r = reach(s, 0);
    expect(r.size).toBe(4);
    expect([...r.values()].every((x) => x.cost === 1)).toBe(true);
  });
  it('味方は通り抜けられるが重なれない', () => {
    const s = setup([[0, 'infantry', 0, 4], [0, 'tank', 0, 3]], { '1,3': 'v', '1,2': 'v', '0,4': '=' });
    const r = reach(s, 0);
    expect(r.has('0,3')).toBe(false);
    expect(r.has('0,2')).toBe(true);
  });
  it('2回は移動できない', () => {
    const s = apply(setup([[0, 'tank', 4, 4], [1, 'tank', 8, 0]]), { type: 'move', unit: 0, to: { c: 4, r: 3 } }).state;
    expect(() => apply(s, { type: 'move', unit: 0, to: { c: 4, r: 4 } })).toThrow();
  });
});

describe('攻撃', () => {
  it('戦車は航空機を撃てず、戦闘機は両方撃てる', () => {
    const s = setup([[0, 'tank', 4, 4], [1, 'fighter', 4, 3], [0, 'fighter', 4, 2]]);
    expect(attackTargets(s, getUnit(s, 0))).toHaveLength(0);
    expect(attackTargets(s, getUnit(s, 2))).toHaveLength(1);
    expect(match(setup([[0, 'fighter', 4, 3], [1, 'fighter', 4, 4]])).defender.attack).toBe(70);
    expect(match(setup([[0, 'fighter', 4, 3], [1, 'tank', 4, 4]])).defender.attack).toBe(0);
  });
  it('自走砲は射程2〜4。隣は撃てず、移動後も撃てない', () => {
    const s = setup([[0, 'artillery', 0, 4], [1, 'tank', 0, 5], [1, 'tank', 0, 6], [1, 'tank', 0, 8], [1, 'tank', 5, 1]]);
    expect(attackTargets(s, getUnit(s, 0)).map((u) => u.id)).toEqual([2, 3]);
    const s2 = apply(s, { type: 'move', unit: 0, to: { c: 0, r: 3 } }).state;
    expect(attackTargets(s2, getUnit(s2, 0))).toHaveLength(0);
  });
  it('間接攻撃は反撃・支援・包囲がなく、地形だけが効く', () => {
    const s = setup([[0, 'artillery', 4, 7], [1, 'tank', 4, 4], [0, 'tank', 4, 3], [0, 'tank', 4, 5]], { '4,4': 'h' });
    expect(match(s)).toMatchObject({
      indirect: true, surrounded: false, attacker: { attack: 60, support: 0 }, defender: { attack: 0, defense: 60 },
    });
  });
  it('自走砲は隣から攻撃されると反撃できない', () => {
    expect(match(setup([[0, 'tank', 4, 4], [1, 'artillery', 4, 3]])).defender.attack).toBe(0);
  });
  it('バギーは攻撃後、残りの移動力で一度だけ動ける', () => {
    let s = setup([[0, 'buggy', 0, 4], [1, 'heavy', 5, 4], [1, 'tank', 8, 0]]);
    s = apply(s, { type: 'move', unit: 0, to: { c: 4, r: 4 } }).state;
    expect(() => apply(s, { type: 'move', unit: 0, to: { c: 3, r: 4 } })).toThrow();
    for (let seed = 0; ; seed++) {
      const t = apply({ ...s, seed }, { type: 'attack', unit: 0, target: 1 }).state;
      if (t.units.some((u) => u.id === 0)) { s = t; break; }
    }
    const spent = getUnit(s, 0).spent;
    expect(Math.max(...[...reach(s, 0).values()].map((x) => x.cost))).toBeLessThanOrEqual(8 - spent);
    s = apply(s, { type: 'move', unit: 0, to: { c: 1, r: 4 } }).state;
    expect(() => apply(s, { type: 'move', unit: 0, to: { c: 0, r: 4 } })).toThrow();
  });
  it('攻撃した戦車はもう動けない', () => {
    const s = apply(setup([[0, 'tank', 4, 4], [1, 'heavy', 4, 3]]), { type: 'attack', unit: 0, target: 1 }).state;
    expect(() => apply(s, { type: 'move', unit: 0, to: { c: 4, r: 5 } })).toThrow();
    expect(canAttack(s, getUnit(s, 0), getUnit(s, 1))).toBe(false);
  });
});

describe('特殊効果', () => {
  it('両側から2部隊で挟むと包囲', () => {
    const s = setup([[0, 'tank', 4, 3], [1, 'tank', 4, 4], [0, 'infantry', 4, 5]]);
    expect(isSurrounded(s, getUnit(s, 1))).toBe(true);
    // 攻撃力50→25、防御力40→20
    expect(match(s)).toMatchObject({ surrounded: true, defender: { attack: 25, defense: 20 } });
  });
  it('1部隊や片側だけでは包囲にならない', () => {
    const s = setup([[0, 'tank', 4, 3], [1, 'tank', 4, 4], [0, 'tank', 5, 3]]);
    expect(isSurrounded(s, getUnit(s, 1))).toBe(false);
  });
  it('マップ端では包囲できない', () => {
    const s = setup([[0, 'tank', 0, 3], [1, 'tank', 0, 4], [0, 'tank', 0, 5], [0, 'tank', 1, 4], [0, 'tank', 1, 3]]);
    expect(isSurrounded(s, getUnit(s, 1))).toBe(false);
  });
  it('地形を足してから半減する', () => {
    const s = setup([[0, 'tank', 4, 3], [1, 'tank', 4, 4], [0, 'infantry', 4, 5]], { '4,4': '.' });
    expect(match(s).defender.defense).toBe(22);
  });
  it('攻撃支援は目標に隣接する味方から、攻撃力の半分', () => {
    // 戦車50 + 重戦車70/2 = 85
    const s = setup([[0, 'tank', 4, 3], [1, 'tank', 4, 4], [0, 'heavy', 5, 3]]);
    expect(match(s).attacker).toMatchObject({ support: 35, attack: 85 });
  });
  it('防御支援は攻撃側に隣接する味方から、防御力の半分', () => {
    // 歩兵4 + 重戦車50/2 = 29。目標に隣接していても、攻撃側に隣接しなければ支援しない
    const s = setup([[0, 'tank', 4, 3], [1, 'infantry', 4, 4], [1, 'heavy', 4, 2], [1, 'heavy', 4, 5]]);
    expect(match(s).defender).toMatchObject({ support: 25, defense: 29 });
  });
  it('支援は双方の機数で変わる（割る数は攻撃側の機数）', () => {
    const s = setup([[0, 'tank', 4, 3, 4], [1, 'tank', 4, 4], [0, 'heavy', 5, 3, 2]]);
    expect(match(s).attacker.support).toBe(Math.floor((70 * 2) / 8));
  });
  it('対空攻撃力のないユニットは航空機への攻撃を支援できない', () => {
    const s = setup([[0, 'fighter', 4, 3], [1, 'fighter', 4, 4], [0, 'tank', 5, 3]]);
    expect(match(s).attacker.support).toBe(0);
  });
  it('地形効果は加算で、航空機には効かない', () => {
    const t = { '4,4': 'M', '4,3': 'M' };
    expect(match(setup([[0, 'tank', 5, 3], [1, 'infantry', 4, 4]], t)).defender.defense).toBe(44);
    expect(match(setup([[0, 'fighter', 4, 3], [1, 'fighter', 4, 4]], t))).toMatchObject({
      attacker: { defense: 50 }, defender: { defense: 50 },
    });
  });
  it('補正後の値は100が上限', () => {
    const s = setup([[0, 'heavy', 4, 3], [1, 'tank', 4, 4], [0, 'heavy', 5, 3], [0, 'heavy', 4, 5]]);
    expect(match(s).attacker.attack).toBe(100);
  });
});

describe('損害計算', () => {
  it('参考サイトの例: 90対50×8機で360ダメージ、70対30で392', () => {
    expect(remaining(8, 90, 50, 8, 10)).toBe(4); // 850-360=490
    expect(remaining(8, 70, 30, 8, 10)).toBe(4); // 850-392=458
  });
  it('1機だけの部隊はわずかなダメージで全滅、0ダメージなら無事', () => {
    expect(remaining(1, 10, 0, 1, 2)).toBe(0);
    expect(remaining(1, 0, 0, 8, 40)).toBe(1);
    expect(remaining(2, 10, 0, 1, 10)).toBe(2);
  });
  it('乱数表は合計100%で、両端が正しく引ける', () => {
    expect(LUCK.reduce((n, [, p]) => n + p, 0)).toBe(100);
    expect(luckFrom(0)).toBe(2);
    expect(luckFrom(0.0299)).toBe(2);
    expect(luckFrom(0.0301)).toBe(5);
    expect(luckFrom(0.9999)).toBe(40);
  });
});

describe('勝敗と手番', () => {
  it('歩兵が敵の司令塔に入ると勝ち、他のユニットでは勝てない', () => {
    const s = setup([[0, 'infantry', 8, 7], [0, 'tank', 7, 7], [1, 'tank', 0, 1]]);
    expect(apply(s, { type: 'move', unit: 1, to: { c: 8, r: 8 } }).state.result).toBeNull();
    const won = apply(s, { type: 'move', unit: 0, to: { c: 8, r: 8 } });
    expect(won.state.result).toEqual({ winner: 0, reason: 'capture' });
    expect(won.events.map((e) => e.type)).toEqual(['moved', 'captured', 'over']);
  });
  it('敵を全滅させると勝ち', () => {
    const s = setup([[0, 'heavy', 4, 3], [1, 'infantry', 4, 4, 1]]);
    expect(apply(s, { type: 'attack', unit: 0, target: 1 }).state.result).toEqual({ winner: 0, reason: 'annihilation' });
  });
  it('フェイズを終えると相手番になり、行動済みが戻る', () => {
    let s = setup([[0, 'tank', 4, 4], [1, 'tank', 8, 0]]);
    s = apply(s, { type: 'move', unit: 0, to: { c: 4, r: 3 } }).state;
    s = apply(s, { type: 'endPhase' }).state;
    expect([s.turn, s.side]).toEqual([1, 1]);
    expect(() => apply(s, { type: 'move', unit: 0, to: { c: 4, r: 4 } })).toThrow();
    s = apply(s, { type: 'endPhase' }).state;
    expect([s.turn, s.side, getUnit(s, 0).moved]).toEqual([2, 0, false]);
  });
  it('50ターンで決着がつかなければ引き分け', () => {
    let s = setup([[0, 'tank', 4, 4], [1, 'tank', 8, 0]]);
    while (!s.result) s = apply(s, { type: 'endPhase' }).state;
    expect([s.turn, s.result]).toEqual([50, { winner: null, reason: 'timeout' }]);
  });
  it('同じ乱数の種なら同じ結果になり、元の状態は変わらない', () => {
    const s = setup([[0, 'tank', 4, 3], [1, 'tank', 4, 4]]);
    const before = JSON.stringify(s);
    const a = { type: 'attack', unit: 0, target: 1 } as const;
    expect(apply(s, a).state).toEqual(apply(s, a).state);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('試作マップ', () => {
  const s = createGame(MAP_RILLE, 1);
  it('点対称で、両軍の部隊が同じ', () => {
    const at = (c: number, r: number) => s.terrain[r * s.cols + c];
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
      expect(at(c, r)).toBe(at(s.cols - 1 - c, s.rows - 1 - r));
    }
    expect(s.units.filter((u) => u.side === 0)).toHaveLength(s.units.length / 2);
  });
  it('部隊は重ならず、入れる地形にいて、初手で敵に届かない', () => {
    expect(new Set(s.units.map((u) => hexKey(u.pos))).size).toBe(s.units.length);
    for (const u of s.units) {
      expect(reachable(s, u).size).toBeGreaterThan(0);
      const t = s.terrain[u.pos.r * s.cols + u.pos.c];
      expect(['mountain', 'valley']).not.toContain(t);
    }
  });
  it('歩兵も車両も敵の司令塔まで道がつながっている', () => {
    const empty = { ...s, units: s.units.filter((u) => u.side === 0) };
    for (const u of empty.units) expect(reachable({ ...empty, units: [u] }, u, 99).has(hexKey(s.camps[1]))).toBe(true);
  });
});
