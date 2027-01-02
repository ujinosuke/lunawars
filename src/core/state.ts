import type { MapDef } from '../data/maps';
import type { TerrainId } from '../data/terrain';
import { MAX_COUNT, UNITS, type Side, type UnitTypeId } from '../data/units';
import { sameHex, type Hex } from './hex';

export interface Unit {
  readonly id: number;
  readonly side: Side;
  readonly type: UnitTypeId;
  /** 工場の中なら工場、積まれていれば積まれたときの位置。 */
  readonly pos: Hex;
  /** 残り機数。1〜8。 */
  readonly count: number;
  /** 経験値。0〜8。 */
  readonly exp: number;
  /** このフェイズで使った移動力。 */
  readonly spent: number;
  readonly moved: boolean;
  readonly attacked: boolean;
  /** このフェイズではもう何もできない。 */
  readonly finished: boolean;
  /** 積んでいる部隊。 */
  readonly cargo: Unit | null;
}

export interface Factory {
  readonly pos: Hex;
  readonly owner: Side | null;
  /** 格納中の部隊。中立工場の部隊の side は意味を持たず、占領した側のものになる。 */
  readonly units: readonly Unit[];
}

export type Result = { winner: Side | null; reason: 'capture' | 'annihilation' | 'surrender' | 'timeout' };

export interface GameState {
  readonly cols: number;
  readonly rows: number;
  readonly terrain: readonly TerrainId[];
  readonly camps: readonly [Hex, Hex];
  readonly factories: readonly Factory[];
  /** 地図の上にいる部隊。工場や輸送ユニットの中の部隊は含まない。 */
  readonly units: readonly Unit[];
  readonly turn: number;
  readonly side: Side;
  readonly seed: number;
  readonly result: Result | null;
}

export const TURN_LIMIT = 50;

const TILES: Record<string, TerrainId> = {
  '.': 'plain', '=': 'road', '#': 'bridge', h: 'hill', w: 'waste',
  M: 'mountain', v: 'valley', A: 'camp', B: 'camp', F: 'factory', a: 'factory', b: 'factory',
};
const OWNERS: Record<string, Side | null> = { F: null, a: 0, b: 1 };

export function createGame(map: MapDef, seed: number): GameState {
  const cols = map.rows[0].length;
  const terrain: TerrainId[] = [];
  const camps: (Hex | undefined)[] = [undefined, undefined];
  let nextId = 0;
  const make = (side: Side, type: UnitTypeId, pos: Hex, cargo: UnitTypeId | null = null): Unit => ({
    id: nextId++, side, type, pos, count: MAX_COUNT, exp: 0,
    spent: 0, moved: false, attacked: false, finished: false,
    cargo: cargo && make(side, cargo, pos),
  });
  const units = map.units.map((u) => make(u.side, u.type, { c: u.c, r: u.r }, u.cargo));

  const factories: Factory[] = [];
  map.rows.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`マップ ${map.name} の ${r} 行目の長さが違う`);
    [...line].forEach((ch, c) => {
      const t = TILES[ch];
      if (!t) throw new Error(`マップ ${map.name} に不明な文字 ${ch}`);
      terrain.push(t);
      const pos = { c, r };
      if (ch === 'A') camps[0] = pos;
      if (ch === 'B') camps[1] = pos;
      if (t === 'factory') {
        const owner = OWNERS[ch];
        const stock = map.stock?.find((f) => sameHex(f, pos))?.units ?? [];
        factories.push({ pos, owner, units: stock.map((type) => make(owner ?? 0, type, pos)) });
      }
    });
  });
  if (!camps[0] || !camps[1]) throw new Error(`マップ ${map.name} に司令塔が足りない`);
  for (const f of map.stock ?? []) {
    if (!factories.some((x) => sameHex(x.pos, f))) throw new Error(`マップ ${map.name} の ${f.c},${f.r} に工場がない`);
  }
  return {
    cols, rows: map.rows.length, terrain, camps: [camps[0], camps[1]], factories, units,
    turn: 1, side: 0, seed, result: null,
  };
}

export const inMap = (s: GameState, h: Hex): boolean =>
  h.c >= 0 && h.r >= 0 && h.c < s.cols && h.r < s.rows;

export const terrainAt = (s: GameState, h: Hex): TerrainId => s.terrain[h.r * s.cols + h.c];

/** 位置から部隊を引く表。units は書き換えないので、同じ配列なら作り直さなくてよい。 */
const unitIndex = new WeakMap<readonly Unit[], Map<number, Unit>>();
const place = (h: Hex): number => h.r * 1024 + h.c;

export function unitAt(s: GameState, h: Hex): Unit | undefined {
  let index = unitIndex.get(s.units);
  if (!index) {
    index = new Map();
    for (const u of s.units) if (!index.has(place(u.pos))) index.set(place(u.pos), u);
    unitIndex.set(s.units, index);
  }
  return index.get(place(h));
}

export const factoryAt = (s: GameState, h: Hex): Factory | undefined =>
  s.factories.find((f) => sameHex(f.pos, h));

/** 地図の上か、どちらかの軍の工場の中にいる部隊。積まれている部隊は含まない。 */
export function getUnit(s: GameState, id: number): Unit {
  const u = s.units.find((x) => x.id === id)
    ?? s.factories.flatMap((f) => (f.owner === null ? [] : f.units)).find((x) => x.id === id);
  if (!u) throw new Error(`ユニット ${id} はいない`);
  return u;
}

export const defOf = (u: Unit) => UNITS[u.type];

/**
 * side の戦力。攻撃力のある部隊だけを、積荷と自軍工場の中も含めて数える。
 * 0になると、地雷や輸送機が残っていても全滅とみなす。
 */
export function forces(s: GameState, side: Side): Unit[] {
  const stored = s.factories.flatMap((f) => (f.owner === side ? f.units : []));
  return [...s.units.filter((u) => u.side === side), ...stored]
    .flatMap((u) => (u.cargo ? [u, u.cargo] : [u]))
    .filter((u) => defOf(u).ground !== null || defOf(u).air !== null);
}
