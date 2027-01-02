import { describe, expect, it } from 'vitest';
import { attackTargets, canAttack, expGain, isSurrounded, LUCK, luckFrom, matchup, remaining } from '../src/core/combat';
import { apply } from '../src/core/game';
import { distance, neighbors, sameHex } from '../src/core/hex';
import { hexKey, reachable, unloadHexes } from '../src/core/movement';
import { createGame, factoryAt, forces, getUnit, unitAt, type GameState, type Unit } from '../src/core/state';
import { MAPS, type MapDef } from '../src/data/maps';
import { UNITS, type Side, type UnitTypeId } from '../src/data/units';

type U = [Side, UnitTypeId, number, number, number?];

/** 9×9 の道路マップ（地形効果0）。tiles で一部の地形を上書きする。司令塔は左上と右下。 */
function setup(units: U[], tiles: Record<string, string> = {}, stock: MapDef['stock'] = []): GameState {
  const rows = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => tiles[`${c},${r}`] ?? (c + r === 0 ? 'A' : c + r === 16 ? 'B' : '=')).join(''));
  const map: MapDef = { id: 'test', name: 'test', rows, units: units.map(([side, type, c, r]) => ({ side, type, c, r })), stock };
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
  it('移動後に攻撃しなければ行動終了になる', () => {
    const s = setup([[0, 'tank', 4, 4], [0, 'tank', 0, 4], [1, 'heavy', 4, 2]]);
    const attack = { type: 'attack', unit: 0, target: 2 } as const;
    const near = act(s, move(0, 4, 3));
    expect(getUnit(near, 0).finished).toBe(false);
    expect(() => apply(near, attack)).not.toThrow();
    // 待機する、別の部隊が動く、撃てる相手がいない場所へ動く、のどれでも終わる
    expect(() => apply(act(near, { type: 'wait', unit: 0 }), attack)).toThrow();
    expect(() => apply(act(near, move(1, 0, 3)), attack)).toThrow();
    expect(getUnit(act(s, move(0, 4, 5)), 0).finished).toBe(true);
    expect(() => apply(s, { type: 'wait', unit: 0 })).toThrow();
    expect(getUnit(act(near, { type: 'wait', unit: 0 }, END, END), 0).finished).toBe(false);
  });
  it('バギーは攻撃後に停止すると、その番はもう動けない', () => {
    const s = act(setup([[0, 'buggy', 4, 4], [1, 'fortress', 4, 3]]), { type: 'attack', unit: 0, target: 1 }, { type: 'wait', unit: 0 });
    expect(() => apply(s, move(0, 4, 5))).toThrow();
    expect(getUnit(act(s, END, END, move(0, 4, 5)), 0).pos).toEqual({ c: 4, r: 5 });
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

const act = (s: GameState, ...actions: Parameters<typeof apply>[1][]): GameState =>
  actions.reduce((x, a) => apply(x, a).state, s);
const move = (unit: number, c: number, r: number) => ({ type: 'move', unit, to: { c, r } }) as const;
const unload = (unit: number, c: number, r: number) => ({ type: 'unload', unit, to: { c, r } }) as const;
const END = { type: 'endPhase' } as const;
const edit = (s: GameState, id: number, patch: Partial<Unit>): GameState =>
  ({ ...s, units: s.units.map((u) => (u.id === id ? { ...u, ...patch } : u)) });

describe('部隊の性能', () => {
  it('23種あり、両軍の名前は重複しない', () => {
    const defs = Object.values(UNITS);
    expect(defs).toHaveLength(23);
    expect(new Set(defs.map((d) => d.name)).size).toBe(23);
  });
  it('軽車両は平地2・丘4で、荒地と山と谷に入れない', () => {
    const s = setup([[0, 'bike', 4, 4]], { '4,3': '.', '4,5': 'h', '5,4': 'w', '3,4': 'M', '5,3': 'v' });
    const r = reach(s, 0);
    expect([r.get('4,3')?.cost, r.get('4,5')?.cost]).toEqual([2, 4]);
    for (const k of ['5,4', '3,4', '5,3']) expect(r.has(k)).toBe(false);
  });
  it('砲撃バギーは地上を2マス先だけ、航空機は隣を撃つ', () => {
    const s = setup([[0, 'rocketBuggy', 4, 4], [1, 'tank', 4, 3], [1, 'tank', 4, 2], [1, 'tank', 4, 1], [1, 'fighter', 4, 5]]);
    expect(attackTargets(s, getUnit(s, 0)).map((u) => u.id)).toEqual([2, 4]);
  });
  it('砲撃バギーは移動してから2マス先を撃ち、残りの移動力でまた動ける', () => {
    let s = act(setup([[0, 'rocketBuggy', 0, 4], [1, 'tank', 5, 4], [0, 'artillery', 8, 4]]), move(0, 3, 4));
    expect(attackTargets(s, getUnit(s, 0)).map((u) => u.id)).toEqual([1]);
    s = apply(s, { type: 'attack', unit: 0, target: 1 }).state;
    expect(getUnit(s, 0)).toMatchObject({ count: 8, attacked: true, spent: 3 }); // 反撃は受けない
    expect(Math.max(...[...reach(s, 0).values()].map((x) => x.cost))).toBe(3);
    s = act(s, move(0, 0, 4));
    expect(() => apply(s, move(0, 1, 4))).toThrow();
    expect(() => apply(s, { type: 'attack', unit: 0, target: 1 })).toThrow();
  });
  it('対空ミサイル車は航空機だけを射程2〜5で撃つ', () => {
    const s = setup([[0, 'samCar', 4, 7], [1, 'fighter', 4, 6], [1, 'fighter', 4, 2], [1, 'tank', 4, 4], [1, 'fighter', 4, 1]]);
    expect(attackTargets(s, getUnit(s, 0)).map((u) => u.id)).toEqual([2]);
  });
  it('地雷と固定砲は動けないが、ZOCと防御支援はある', () => {
    const s = setup([[0, 'mine', 4, 4], [0, 'cannon', 0, 4], [1, 'tank', 4, 2], [0, 'tank', 5, 3]]);
    expect(reach(s, 0).size + reach(s, 1).size).toBe(0);
    expect(() => apply(s, move(0, 4, 5))).toThrow();
    const foe = { ...s, side: 1 as const };
    expect(reachable(foe, getUnit(foe, 2), 4).has('4,5')).toBe(false);
    expect(match(act(foe, move(2, 4, 3)), 2, 3).defender.support).toBe(40);
  });
});

describe('工場', () => {
  const F = { '4,4': 'F' };
  const stock = (...units: UnitTypeId[]) => [{ c: 4, r: 4, units }];

  it('歩兵は中立工場を占領して★4を得る。中の部隊はその番から、歩兵は次の番から配置できる', () => {
    const before = edit(setup([[0, 'infantry', 4, 5, 3], [1, 'tank', 8, 0]], F, stock('tank', 'fighter')), 0, { exp: 1 });
    const out = apply(before, move(0, 4, 4));
    expect(out.events.map((e) => e.type)).toEqual(['moved', 'factoryCaptured']);
    let s = out.state;
    expect(unitAt(s, { c: 4, r: 4 })).toBeUndefined();
    expect(factoryAt(s, { c: 4, r: 4 })).toMatchObject({ owner: 0 });
    expect(getUnit(s, 0)).toMatchObject({ count: 8, exp: 5 });
    expect(() => apply(s, move(0, 4, 3))).toThrow();
    s = act(s, move(2, 4, 3));
    expect(getUnit(s, 2)).toMatchObject({ side: 0, moved: true, pos: { c: 4, r: 3 } });
    expect(factoryAt(s, { c: 4, r: 4 })?.units.map((u) => u.id)).toEqual([3, 0]);
    expect(getUnit(act(s, END, END, move(0, 4, 5)), 0).pos).toEqual({ c: 4, r: 5 });
  });
  it('歩兵系3種だけが中立と敵の工場に入れる', () => {
    for (const ch of ['F', 'b']) for (const type of Object.keys(UNITS) as UnitTypeId[]) {
      const s = setup([[0, type, 4, 5]], { '4,4': ch });
      expect(reach(s, 0).has('4,4'), type).toBe(['infantry', 'heavyInfantry', 'bike'].includes(type));
    }
  });
  it('他の部隊は中立工場を通り抜けられるが、止まれない', () => {
    const wall = Object.fromEntries(Array.from({ length: 9 }, (_, c) => [`${c},4`, 'M']));
    const r = reach(setup([[0, 'tank', 4, 5]], { ...wall, '4,4': 'F' }), 0);
    expect([r.has('4,4'), r.has('4,3')]).toEqual([false, true]);
  });
  it('自軍工場に入ると全回復し、次の番まで配置できない。★は残る', () => {
    let s = edit(setup([[0, 'tank', 4, 5, 2], [1, 'tank', 8, 0]], { '4,4': 'a' }), 0, { exp: 3 });
    s = act(s, move(0, 4, 4));
    expect(getUnit(s, 0)).toMatchObject({ count: 8, exp: 3 });
    expect(() => apply(s, move(0, 4, 3))).toThrow();
    expect(getUnit(act(s, END, END, move(0, 4, 3)), 0).pos).toEqual({ c: 4, r: 3 });
  });
  it('工場の隣の、入れる地形にだけ配置でき、次の番まで何もできない', () => {
    const tiles = { '4,4': 'a', '4,3': 'M', '4,5': 'w', '3,4': 'h', '5,4': 'F' };
    const s = setup([[1, 'tank', 5, 2], [0, 'tank', 3, 3]], tiles, stock('tank', 'fortress', 'infantry', 'mine', 'buggy'));
    const at = (id: number) => [...reach(s, id).keys()].sort();
    expect(at(2)).toEqual(['3,4', '4,5', '5,3']);
    expect(at(3)).toEqual(['3,4', '5,3']); // 移動力2では荒地に入れない
    expect(at(4)).toEqual(['3,4', '4,3', '4,5', '5,3']);
    expect(at(5)).toEqual(['5,3']); // 設置兵器は道路・橋・平地だけ
    const t = act(s, move(6, 5, 3));
    expect(attackTargets(s, { ...getUnit(t, 6), finished: false })).toHaveLength(1);
    expect(attackTargets(t, getUnit(t, 6))).toHaveLength(0);
    expect(() => apply(t, move(6, 6, 3))).toThrow();
    const next = act(t, END, END);
    expect(attackTargets(next, getUnit(next, 6))).toHaveLength(1);
    expect(reach(next, 6).size).toBeGreaterThan(0);
  });
  it('工場の中からは、射程に敵がいても攻撃できない。配置はできる', () => {
    const s = setup([[1, 'tank', 4, 3], [1, 'tank', 4, 1]], { '4,4': 'a' }, stock('tank', 'artillery'));
    for (const id of [2, 3]) {
      expect(attackTargets(s, getUnit(s, id))).toHaveLength(0);
      for (const target of [0, 1]) expect(() => apply(s, { type: 'attack', unit: id, target })).toThrow();
      expect(getUnit(act(s, move(id, 4, 5)), id).pos).toEqual({ c: 4, r: 5 });
    }
  });
  it('敵の工場や中立工場からは配置できない', () => {
    for (const ch of ['F', 'b']) {
      const s = setup([[0, 'tank', 0, 1]], { '4,4': ch }, stock('tank'));
      expect(() => apply(s, move(1, 4, 3))).toThrow();
    }
  });
  it('敵の最後の部隊がいる工場を奪うと勝ち', () => {
    const s = setup([[0, 'infantry', 4, 5]], { '4,4': 'b' }, stock('tank'));
    expect(act(s, move(0, 4, 4)).result).toEqual({ winner: 0, reason: 'annihilation' });
  });
});

describe('輸送', () => {
  it('輸送車は歩兵系と設置兵器、輸送機は地上部隊すべてを積める', () => {
    const list = (carrier: UnitTypeId) => (Object.keys(UNITS) as UnitTypeId[]).filter((type) => {
      const s = setup([[0, carrier, 4, 3]], { '4,4': 'a' }, [{ c: 4, r: 4, units: [type] }]);
      return reach(s, 1).has('4,3');
    });
    expect(list('truck').sort()).toEqual(['bike', 'cannon', 'heavyInfantry', 'infantry', 'mine']);
    expect(list('airlifter')).toHaveLength(23 - 4); // 航空機4種以外
  });
  it('積んだあと輸送ユニットは動けるが、降ろせるのは次の番から', () => {
    let s = setup([[0, 'truck', 4, 4], [0, 'infantry', 4, 5], [1, 'tank', 8, 0]]);
    s = act(s, move(1, 4, 4));
    expect(s.units).toHaveLength(2);
    expect(getUnit(s, 0).cargo).toMatchObject({ id: 1 });
    s = act(s, move(0, 1, 4));
    expect(() => apply(s, unload(0, 1, 5))).toThrow();
    s = act(s, END, END, move(0, 1, 6), unload(0, 1, 7));
    expect(getUnit(s, 0).cargo).toBeNull();
    expect(getUnit(s, 1)).toMatchObject({ pos: { c: 1, r: 7 }, moved: true });
    expect(() => apply(s, move(1, 1, 8))).toThrow();
  });
  it('降ろした部隊は、その番は攻撃もできず、次の番から動ける', () => {
    const base = setup([[0, 'airlifter', 4, 4], [1, 'tank', 4, 2], [0, 'tank', 0, 1]]);
    for (const type of ['tank', 'buggy'] as const) {
      const s = act(edit(base, 0, { cargo: { ...getUnit(base, 2), id: 9, type } }), unload(0, 4, 3));
      expect(attackTargets(s, getUnit(s, 9))).toHaveLength(0);
      expect(() => apply(s, move(9, 3, 3))).toThrow();
      const next = act(s, END, END);
      expect(attackTargets(next, getUnit(next, 9))).toHaveLength(1);
    }
  });
  it('降ろせるのは空いた道路・橋・平地と自軍工場だけ。工場なら格納される', () => {
    const base = setup([[0, 'airlifter', 4, 4], [0, 'tank', 5, 3]], { '4,3': 'h', '4,5': 'F', '3,3': 'a', '3,4': '.', '5,4': 'w' });
    const s = act(edit(base, 0, { cargo: { ...getUnit(base, 1), id: 9, count: 2 } }));
    expect(unloadHexes(s, getUnit(s, 0)).map(hexKey).sort()).toEqual(['3,3', '3,4']);
    expect(getUnit(act(s, unload(0, 3, 3)), 9)).toMatchObject({ count: 8, finished: true });
  });
  it('積めるのは1部隊だけ。荷のある輸送車は輸送機に載らないが、空なら載る', () => {
    const s = setup([[0, 'truck', 4, 4], [0, 'infantry', 4, 5], [0, 'infantry', 5, 4], [0, 'airlifter', 4, 3]]);
    expect(reach(s, 0).has('4,3')).toBe(true);
    const loaded = act(s, move(1, 4, 4));
    expect(reach(loaded, 0).has('4,3')).toBe(false);
    expect(reach(loaded, 2).has('4,4')).toBe(false);
  });
  it('固定砲は工場から隣の輸送車に積み、置いたあとは積み直せない', () => {
    let s = setup([[0, 'truck', 4, 3], [1, 'tank', 8, 0]], { '4,4': 'a' }, [{ c: 4, r: 4, units: ['cannon'] }]);
    s = act(s, move(2, 4, 3), END, END, unload(0, 4, 2), END, END);
    expect(getUnit(s, 2).pos).toEqual({ c: 4, r: 2 });
    expect(() => apply(s, move(2, 4, 3))).toThrow();
  });
  it('輸送ユニットが減ると積荷もその機数までになり、全滅すると失われる', () => {
    const base = setup([[0, 'fortress', 4, 3], [1, 'airlifter', 4, 4, 3], [1, 'infantry', 8, 0]]);
    // 要塞戦車の対空攻撃。乱数の種を変えて、減った場合と全滅した場合の両方を確かめる
    const s = edit(base, 1, { cargo: { ...getUnit(base, 0), id: 9, side: 1, count: 8 } });
    const weak = edit(s, 0, { count: 3 });
    const seen = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const t = apply({ ...weak, seed }, { type: 'attack', unit: 0, target: 1 }).state.units.find((u) => u.id === 1);
      if (!t) seen.add('dead');
      else if (t.count < 3) { expect(t.cargo?.count).toBe(t.count); seen.add('hurt'); }
      else { expect(t.cargo?.count).toBe(8); seen.add('safe'); }
    }
    expect([...seen].sort()).toEqual(['dead', 'hurt', 'safe']);
  });
  it('積荷のある輸送ユニットを格納すると、両方が別々に並ぶ', () => {
    const base = setup([[0, 'truck', 4, 5, 2], [0, 'infantry', 4, 6, 2]], { '4,4': 'a' });
    const s = act(base, move(1, 4, 5), move(0, 4, 4));
    expect(factoryAt(s, { c: 4, r: 4 })?.units.map((u) => [u.id, u.count, u.cargo])).toEqual([[0, 8, null], [1, 8, null]]);
  });
});

describe('経験値', () => {
  it('攻撃側は全滅させて2・損害なしで0、防御側は無傷で2、ほかは1', () => {
    const d = getUnit(setup([[1, 'tank', 4, 4]]), 0);
    expect([expGain(d, [8, 0]), expGain(d, [8, 8]), expGain(d, [5, 3])]).toEqual([[2, 1], [0, 2], [1, 1]]);
  });
  it('与えるダメージだけが増え、★7で1.8倍、★8で2倍、上限は8', () => {
    expect(remaining(8, 50, 50, 8, 10, 0)).toBe(6); // 850-200
    expect(remaining(8, 50, 40, 8, 10, 7)).toBe(4); // 850-432
    expect(remaining(8, 50, 40, 8, 10, 8)).toBe(3); // 850-480
    const s = edit(setup([[0, 'heavy', 4, 3], [1, 'infantry', 4, 4, 1], [1, 'tank', 8, 0]]), 0, { exp: 7 });
    expect(getUnit(act(s, { type: 'attack', unit: 0, target: 1 }), 0).exp).toBe(8);
  });
});

describe('全滅の判定', () => {
  it('攻撃力のない輸送機と地雷だけが残ったら全滅。輸送機の積荷が戦えるなら続く', () => {
    const s = setup([[0, 'heavy', 4, 3], [1, 'infantry', 4, 4, 1], [1, 'airlifter', 8, 0], [1, 'mine', 8, 2], [1, 'tank', 8, 4]]);
    const attack = { type: 'attack', unit: 0, target: 1 } as const;
    const gone = { ...s, units: s.units.filter((u) => u.type !== 'tank') };
    expect(act(gone, attack).result).toEqual({ winner: 0, reason: 'annihilation' });
    expect(act(edit(gone, 2, { cargo: getUnit(s, 4) }), attack).result).toBeNull();
  });
  it('地雷だけが残っても全滅。積荷と自軍工場の部隊は戦力に数える', () => {
    const s = setup([[0, 'heavy', 4, 3], [1, 'infantry', 4, 4, 1], [1, 'mine', 8, 0]]);
    const attack = { type: 'attack', unit: 0, target: 1 } as const;
    expect(act(s, attack).result).toEqual({ winner: 0, reason: 'annihilation' });
    const t = setup([[0, 'heavy', 4, 3], [1, 'infantry', 4, 4, 1]], { '8,0': 'b' }, [{ c: 8, r: 0, units: ['tank', 'mine'] }]);
    expect(act(t, attack).result).toBeNull();
    expect(forces(t, 1)).toHaveLength(2);
  });
});

describe.each(MAPS.map((m) => [m.name, m] as const))('マップ %s', (_, map) => {
  const s = createGame(map, 1);
  it('点対称で、両軍の部隊が同じ', () => {
    const at = (c: number, r: number) => s.terrain[r * s.cols + c];
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
      expect(at(c, r)).toBe(at(s.cols - 1 - c, s.rows - 1 - r));
    }
    expect(s.units.filter((u) => u.side === 0)).toHaveLength(s.units.length / 2);
  });
  it('部隊は重ならず、入れる地形にいる', () => {
    expect(new Set(s.units.map((u) => hexKey(u.pos))).size).toBe(s.units.length);
    for (const u of s.units) {
      expect(reachable(s, u).size).toBeGreaterThan(0);
      const t = s.terrain[u.pos.r * s.cols + u.pos.c];
      expect(['mountain', 'valley', 'factory', 'camp']).not.toContain(t);
    }
  });
  it('歩兵も車両も敵の司令塔まで道がつながっている', () => {
    const empty = { ...s, units: s.units.filter((u) => u.side === 0) };
    for (const u of empty.units) expect(reachable({ ...empty, units: [u] }, u, 199).has(hexKey(s.camps[1])), u.type).toBe(true);
  });
  it('工場と中身も点対称', () => {
    for (const f of s.factories) {
      const pair = factoryAt(s, { c: s.cols - 1 - f.pos.c, r: s.rows - 1 - f.pos.r });
      expect(pair?.units.map((u) => u.type)).toEqual(f.units.map((u) => u.type));
      expect(pair?.owner).toBe(f.owner === null ? null : 1 - f.owner);
    }
  });
});

it('工場マップに全23種が登場する', () => {
  const s = createGame(MAPS[0], 1);
  const all = [...s.units, ...s.factories.flatMap((f) => f.units)].flatMap((u) => (u.cargo ? [u, u.cargo] : [u]));
  expect(new Set(all.map((u) => u.type)).size).toBe(23);
});

it('先手の地上部隊は、初手で敵の隣まで届かない（工場マップ）', () => {
  const s = createGame(MAPS[0], 1);
  for (const u of s.units.filter((x) => x.side === 0 && UNITS[x.type].moveClass !== 'air')) {
    for (const { hex } of reachable(s, u).values()) {
      expect(s.units.some((e) => e.side === 1 && distance(hex, e.pos) <= 1), u.type).toBe(false);
    }
  }
});
