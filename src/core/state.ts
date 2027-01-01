import type { MapDef } from '../data/maps';
import type { TerrainId } from '../data/terrain';
import { MAX_COUNT, UNITS, type Side, type UnitTypeId } from '../data/units';
import { sameHex, type Hex } from './hex';

export interface Unit {
  readonly id: number;
  readonly side: Side;
  readonly type: UnitTypeId;
  readonly pos: Hex;
  /** 残り機数。1〜8。 */
  readonly count: number;
  /** このフェイズで使った移動力。 */
  readonly spent: number;
  readonly moved: boolean;
  readonly attacked: boolean;
  /** 攻撃後の再移動を終えた。 */
  readonly finished: boolean;
}

export type Result = { winner: Side | null; reason: 'capture' | 'annihilation' | 'surrender' | 'timeout' };

export interface GameState {
  readonly cols: number;
  readonly rows: number;
  readonly terrain: readonly TerrainId[];
  readonly camps: readonly [Hex, Hex];
  readonly units: readonly Unit[];
  readonly turn: number;
  readonly side: Side;
  readonly seed: number;
  readonly result: Result | null;
}

export const TURN_LIMIT = 50;

const TILES: Record<string, TerrainId> = {
  '.': 'plain', '=': 'road', '#': 'bridge', h: 'hill', w: 'waste',
  M: 'mountain', v: 'valley', A: 'camp', B: 'camp',
};

export function createGame(map: MapDef, seed: number): GameState {
  const cols = map.rows[0].length;
  const terrain: TerrainId[] = [];
  const camps: (Hex | undefined)[] = [undefined, undefined];
  map.rows.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`マップ ${map.name} の ${r} 行目の長さが違う`);
    [...line].forEach((ch, c) => {
      const t = TILES[ch];
      if (!t) throw new Error(`マップ ${map.name} に不明な文字 ${ch}`);
      terrain.push(t);
      if (ch === 'A') camps[0] = { c, r };
      if (ch === 'B') camps[1] = { c, r };
    });
  });
  if (!camps[0] || !camps[1]) throw new Error(`マップ ${map.name} に司令塔が足りない`);
  return {
    cols, rows: map.rows.length, terrain, camps: [camps[0], camps[1]],
    units: map.units.map((u, id) => ({
      id, side: u.side, type: u.type, pos: { c: u.c, r: u.r }, count: MAX_COUNT,
      spent: 0, moved: false, attacked: false, finished: false,
    })),
    turn: 1, side: 0, seed, result: null,
  };
}

export const inMap = (s: GameState, h: Hex): boolean =>
  h.c >= 0 && h.r >= 0 && h.c < s.cols && h.r < s.rows;

export const terrainAt = (s: GameState, h: Hex): TerrainId => s.terrain[h.r * s.cols + h.c];

export const unitAt = (s: GameState, h: Hex): Unit | undefined =>
  s.units.find((u) => sameHex(u.pos, h));

export function getUnit(s: GameState, id: number): Unit {
  const u = s.units.find((x) => x.id === id);
  if (!u) throw new Error(`ユニット ${id} はいない`);
  return u;
}

export const defOf = (u: Unit) => UNITS[u.type];
