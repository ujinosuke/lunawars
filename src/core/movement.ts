import { ALL, TERRAIN } from '../data/terrain';
import { neighbors, sameHex, type Hex } from './hex';
import { defOf, inMap, terrainAt, unitAt, type GameState, type Unit } from './state';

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

export function canMove(s: GameState, u: Unit): boolean {
  if (s.result || u.side !== s.side || u.finished) return false;
  if (u.attacked) return defOf(u).moveAfterAttack === true && u.spent < defOf(u).move;
  return !u.moved;
}

/**
 * 止まれるヘックスの一覧（今いる場所は含まない）。手番やユニットの行動済みは見ない。
 * 敵 ZOC に入ったらそこで停止する。味方は通り抜けられるが、重なって止まれない。
 */
export function reachable(s: GameState, u: Unit, budget = defOf(u).move - u.spent): Map<string, Reach> {
  const moveClass = defOf(u).moveClass;
  const best = new Map<string, Reach>([[hexKey(u.pos), { hex: u.pos, cost: 0, path: [u.pos] }]]);
  const open: Reach[] = [...best.values()];
  while (open.length > 0) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift()!;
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
      open.push(next);
    }
  }
  for (const [key, r] of best) if (unitAt(s, r.hex)) best.delete(key);
  return best;
}
