import { TERRAIN } from '../data/terrain';
import { EXP_PERCENT, type Weapon } from '../data/units';
import { distance, neighbors, type Hex } from './hex';
import { defOf, factoryAt, inMap, terrainAt, unitAt, type GameState, type Unit } from './state';

/** 乱数倍率（×10）と出現率（%）。 */
export const LUCK: readonly (readonly [tenths: number, percent: number])[] = [
  [2, 3], [5, 7], [6, 8], [7, 9], [8, 6], [9, 9], [10, 10],
  [11, 10], [12, 6], [13, 9], [14, 10], [15, 6], [20, 5], [40, 2],
];

/** 0以上1未満の乱数を倍率（×10）に変える。 */
export function luckFrom(roll: number): number {
  let p = roll * 100;
  for (const [tenths, percent] of LUCK) {
    p -= percent;
    if (p < 0) return tenths;
  }
  return 10;
}

export const weaponAgainst = (attacker: Unit, target: Unit): Weapon | null =>
  defOf(target).moveClass === 'air' ? defOf(attacker).air : defOf(attacker).ground;

export const isIndirect = (w: Weapon): boolean => w.range[1] > 1;

/** w を、移動した番にも撃てるか。 */
export const canMoveAndFire = (u: Unit, w: Weapon): boolean => !isIndirect(w) || defOf(u).shootAfterMove === true;

/** at にいるとして target を撃てるか。手番や行動済みは見ない。 */
export function inRange(attacker: Unit, target: Unit, at: Hex = attacker.pos): boolean {
  const w = weaponAgainst(attacker, target);
  if (!w || attacker.side === target.side) return false;
  const d = distance(at, target.pos);
  return d >= w.range[0] && d <= w.range[1];
}

export function canAttack(s: GameState, attacker: Unit, target: Unit): boolean {
  if (s.result || attacker.side !== s.side || attacker.attacked || attacker.finished) return false;
  if (factoryAt(s, attacker.pos)) return false; // 工場の中の部隊は、配置しかできない
  if (!inRange(attacker, target)) return false;
  return !attacker.moved || canMoveAndFire(attacker, weaponAgainst(attacker, target)!);
}

export const attackTargets = (s: GameState, attacker: Unit): Unit[] =>
  s.units.filter((t) => canAttack(s, attacker, t));

/**
 * 包囲: 目標の周囲6ヘックスすべてに攻撃側のユニットか ZOC がかかっている。
 * マップの外には ZOC がないので、端にいるユニットは包囲できない。
 */
export function isSurrounded(s: GameState, target: Unit): boolean {
  const isFoe = (h: Hex): boolean => {
    const u = unitAt(s, h);
    return u !== undefined && u.side !== target.side;
  };
  return neighbors(target.pos).every((n) => inMap(s, n) && (isFoe(n) || neighbors(n).some(isFoe)));
}

export interface Fighter {
  /** 補正後の1機あたりの値（0〜100）。 */
  attack: number;
  defense: number;
  terrain: number;
  support: number;
}

export interface Matchup {
  attacker: Fighter;
  defender: Fighter;
  surrounded: boolean;
  indirect: boolean;
}

const terrainBonus = (s: GameState, u: Unit): number =>
  defOf(u).moveClass === 'air' ? 0 : TERRAIN[terrainAt(s, u.pos)].defense;

const cap = (n: number): number => Math.min(100, n);

/** center に隣接する mate の味方（mate 自身は除く）の value×機数 の合計。 */
function supportSum(s: GameState, center: Unit, mate: Unit, value: (u: Unit) => number): number {
  let sum = 0;
  for (const h of neighbors(center.pos)) {
    const u = unitAt(s, h);
    if (u && u.side === mate.side && u.id !== mate.id) sum += value(u) * u.count;
  }
  return sum;
}

/** 乱数を除いた、戦闘前の両軍の強さ。 */
export function matchup(s: GameState, a: Unit, d: Unit): Matchup {
  const weapon = weaponAgainst(a, d);
  if (!weapon) throw new Error('この相手は攻撃できない');
  const indirect = isIndirect(weapon);
  const aTerrain = terrainBonus(s, a);
  const dTerrain = terrainBonus(s, d);

  if (indirect) {
    return {
      attacker: { attack: cap(weapon.power), defense: cap(defOf(a).defense + aTerrain), terrain: aTerrain, support: 0 },
      defender: { attack: 0, defense: cap(defOf(d).defense + dTerrain), terrain: dTerrain, support: 0 },
      surrounded: false, indirect,
    };
  }

  // 攻撃支援は「目標」に隣接する攻撃側、防御支援は「攻撃側ユニット」に隣接する防御側から受ける。
  // 割る数はどちらも攻撃側の機数×2。
  const divisor = a.count * 2;
  const aSupport = Math.floor(supportSum(s, d, a, (u) => weaponAgainst(u, d)?.power ?? 0) / divisor);
  const dSupport = Math.floor(supportSum(s, a, d, (u) => defOf(u).defense) / divisor);
  const surrounded = isSurrounded(s, d);
  const halve = (n: number): number => (surrounded ? Math.floor(n / 2) : n);
  const counter = inRange(d, a) ? weaponAgainst(d, a)!.power : 0;
  return {
    attacker: { attack: cap(weapon.power + aSupport), defense: cap(defOf(a).defense + aTerrain), terrain: aTerrain, support: aSupport },
    defender: { attack: cap(halve(counter)), defense: cap(halve(defOf(d).defense + dSupport + dTerrain)), terrain: dTerrain, support: dSupport },
    surrounded, indirect,
  };
}

/** 攻撃を受けたあとの残り機数。luck は倍率×10、exp は攻撃した側の経験値。 */
export function remaining(count: number, attack: number, defense: number, attackers: number, luck: number, exp = 0): number {
  const perUnit = Math.floor((attack * (100 - defense)) / 100);
  const damage = Math.floor((perUnit * attackers * luck * EXP_PERCENT[exp]) / 1000);
  const hp = count * 100 + (count > 1 ? 50 : 0);
  return Math.max(0, Math.min(count, Math.floor((hp - damage) / 100)));
}

/** 両軍の残り機数 [攻撃側, 防御側]。攻撃と反撃は同時に解決する。 */
export function resolve(m: Matchup, a: Unit, d: Unit, aLuck: number, dLuck: number): [number, number] {
  return [
    remaining(a.count, m.defender.attack, m.attacker.defense, d.count, dLuck, d.exp),
    remaining(d.count, m.attacker.attack, m.defender.defense, a.count, aLuck, a.exp),
  ];
}

/** 戦闘で得る経験値 [攻撃側, 防御側]。 */
export function expGain(d: Unit, left: readonly [number, number]): [number, number] {
  const unhurt = left[1] === d.count;
  return [left[1] === 0 ? 2 : unhurt ? 0 : 1, unhurt ? 2 : 1];
}
