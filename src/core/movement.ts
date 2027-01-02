import { ALL, TERRAIN } from '../data/terrain';
import { neighbors, sameHex, type Hex } from './hex';
import { defOf, factoryAt, inMap, terrainAt, unitAt, type GameState, type Unit } from './state';

export interface Reach {
  hex: Hex;
  /** 今回の移動で使う移動力。 */
  cost: number;
  /** 出発地点から到着地点まで。 */
  path: Hex[];
}

export const hexKey = (h: Hex): string => `${h.c},${h.r}`;

/** h が side の敵の ZOC（隣接6ヘックス）に入っているか。 */
export function inEnemyZoc(s: GameState, h: Hex, side: number): boolean {
  return neighbors(h).some((n) => {
    const u = unitAt(s, n);
    return u !== undefined && u.side !== side;
  });
}

/** transport が u を積めるか。積めるのは1部隊だけで、何か積んだ輸送車は輸送機にも載らない。 */
export function canCarry(transport: Unit, u: Unit): boolean {
  const { carries } = defOf(transport);
  const { moveClass, canCapture } = defOf(u);
  if (!carries || transport.id === u.id || transport.side !== u.side || transport.cargo || u.cargo) return false;
  return carries === 'any' ? moveClass !== 'air' : moveClass === 'fixed' || canCapture === true;
}

export function canMove(s: GameState, u: Unit): boolean {
  if (s.result || u.side !== s.side || u.finished) return false;
  if (defOf(u).moveClass === 'fixed' && !factoryAt(s, u.pos)) return false; // 一度置いたら動かせない
  if (u.attacked) return defOf(u).moveAfterAttack === true && u.spent < defOf(u).move;
  return !u.moved;
}

/** u が h で移動を終えられるか。味方の輸送ユニットの上なら搭載、工場なら格納か占領になる。 */
function canStop(s: GameState, u: Unit, h: Hex): boolean {
  if (sameHex(h, u.pos)) return false;
  const other = unitAt(s, h);
  if (other) return canCarry(other, u);
  const factory = factoryAt(s, h);
  return !factory || factory.owner === u.side || defOf(u).canCapture === true;
}

/**
 * 工場の中の u を配置できるヘックス。工場の隣で、u が入れる空いた地形か、u を積める輸送ユニットの上。
 * 設置兵器は、輸送ユニットから降ろせる地形にだけ置ける。
 */
function launchHexes(s: GameState, u: Unit): Hex[] {
  const { move, moveClass } = defOf(u);
  return neighbors(u.pos).filter((h) => {
    if (!inMap(s, h)) return false;
    const other = unitAt(s, h);
    if (other) return canCarry(other, u);
    if (factoryAt(s, h) || sameHex(h, s.camps[1 - u.side])) return false;
    const terrain = TERRAIN[terrainAt(s, h)];
    if (moveClass === 'fixed') return terrain.unload === true;
    const c = terrain.cost[moveClass];
    return c === ALL || (c !== null && c <= move);
  });
}

/**
 * 止まれるヘックスの一覧（今いる場所は含まない）。手番やユニットの行動済みは見ない。
 * 工場の中の部隊なら、配置できるヘックスの一覧になる。
 * 敵 ZOC に入ったらそこで停止する。味方は通り抜けられるが、重なって止まれない。
 */
export function reachable(s: GameState, u: Unit, budget = defOf(u).move - u.spent): Map<string, Reach> {
  if (factoryAt(s, u.pos)) {
    return new Map(launchHexes(s, u).map((hex) => [hexKey(hex), { hex, cost: 0, path: [u.pos, hex] }]));
  }
  const moveClass = defOf(u).moveClass;
  const best = new Map<string, Reach>([[hexKey(u.pos), { hex: u.pos, cost: 0, path: [u.pos] }]]);
  // 移動力は整数なので、使った量ごとの列に分けて、少ない順に調べる
  const open: Reach[][] = [[...best.values()]];
  for (let spent = 0; spent <= budget; spent++) for (const cur of open[spent] ?? []) {
    if (best.get(hexKey(cur.hex)) !== cur) continue;
    if (!sameHex(cur.hex, u.pos) && inEnemyZoc(s, cur.hex, u.side)) continue;
    for (const hex of neighbors(cur.hex)) {
      if (!inMap(s, hex)) continue;
      const other = unitAt(s, hex);
      if (other && other.side !== u.side) continue;
      const c = TERRAIN[terrainAt(s, hex)].cost[moveClass];
      if (c === null) continue;
      const cost = c === ALL ? Math.max(budget, cur.cost + 1) : cur.cost + c;
      if (cost > budget) continue;
      const known = best.get(hexKey(hex));
      if (known && known.cost <= cost) continue;
      const next = { hex, cost, path: [...cur.path, hex] };
      best.set(hexKey(hex), next);
      (open[cost] ??= []).push(next);
    }
  }
  for (const [key, r] of best) if (!canStop(s, u, r.hex)) best.delete(key);
  return best;
}

/**
 * 輸送ユニットの積荷を降ろせるヘックス。隣の空いた道路・橋・平地か、隣の自軍工場。
 * 降車は積荷の行動なので、積んだフェイズには降ろせない。輸送ユニットの行動済みは関係ない。
 */
export function unloadHexes(s: GameState, transport: Unit): Hex[] {
  const { cargo } = transport;
  if (s.result || transport.side !== s.side || !cargo || cargo.moved || cargo.finished) return [];
  return neighbors(transport.pos).filter((h) => inMap(s, h) && !unitAt(s, h)
    && (TERRAIN[terrainAt(s, h)].unload === true || factoryAt(s, h)?.owner === transport.side));
}
