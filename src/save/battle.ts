import type { Factory, GameState, Result, Unit } from '../core/state';
import { TURN_LIMIT } from '../core/state';
import type { Hex } from '../core/hex';
import type { TutorState } from '../core/tutor';
import { TERRAIN } from '../data/terrain';
import { MAX_COUNT, MAX_EXP, UNITS, type Side } from '../data/units';

/** 戦いの途中。地形も state に入っているので、あとでマップを直しても続きは遊べる。 */
export interface Battle {
  /** MapDef の id。 */
  readonly map: string;
  /** AIが動かす軍。2人対戦なら null。 */
  readonly ai: Side | null;
  readonly state: GameState;
  /** 説明の進み具合。付けるかをまだ選んでいないか、説明のない戦いならない。 */
  readonly tutor?: TutorState;
}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null;
const isInt = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const isSide = (x: unknown): x is Side => x === 0 || x === 1;
const REASONS: readonly Result['reason'][] = ['capture', 'annihilation', 'surrender', 'timeout'];

const isTutor = (t: unknown): t is TutorState =>
  isObject(t) && typeof t.on === 'boolean' && Array.isArray(t.seen) && t.seen.every((id) => typeof id === 'string');

/** 保存された値を確かめる。壊れていたり、今のルールにない部隊や地形があれば null。 */
export function decodeBattle(x: unknown): Battle | null {
  if (!isObject(x) || typeof x.map !== 'string' || !(x.ai === null || isSide(x.ai)) || !isObject(x.state)) return null;
  if (x.tutor !== undefined && !isTutor(x.tutor)) return null;
  const s = x.state;
  if (!isInt(s.cols, 1, 999) || !isInt(s.rows, 1, 999)) return null;
  const { cols, rows } = s;
  const ids = new Set<unknown>();
  const isHex = (h: unknown): h is Hex => isObject(h) && isInt(h.c, 0, cols - 1) && isInt(h.r, 0, rows - 1);
  const isUnit = (u: unknown): u is Unit => {
    if (!isObject(u) || !isInt(u.id, 0, Infinity) || ids.has(u.id)) return false;
    ids.add(u.id);
    return isSide(u.side) && typeof u.type === 'string' && Object.hasOwn(UNITS, u.type) && isHex(u.pos)
      && isInt(u.count, 1, MAX_COUNT) && isInt(u.exp, 0, MAX_EXP) && Number.isFinite(u.spent)
      && [u.moved, u.attacked, u.finished].every((b) => typeof b === 'boolean')
      && (u.cargo === null || isUnit(u.cargo));
  };
  const isFactory = (f: unknown): f is Factory =>
    isObject(f) && isHex(f.pos) && (f.owner === null || isSide(f.owner)) && Array.isArray(f.units) && f.units.every(isUnit);
  const isResult = (r: unknown): r is Result =>
    isObject(r) && (r.winner === null || isSide(r.winner)) && REASONS.includes(r.reason as Result['reason']);
  const ok = Array.isArray(s.terrain) && s.terrain.length === cols * rows
    && s.terrain.every((t) => typeof t === 'string' && Object.hasOwn(TERRAIN, t))
    && Array.isArray(s.camps) && s.camps.length === 2 && s.camps.every(isHex)
    && Array.isArray(s.factories) && s.factories.every(isFactory)
    && Array.isArray(s.units) && s.units.every(isUnit)
    && isInt(s.turn, 1, TURN_LIMIT) && isSide(s.side) && Number.isInteger(s.seed)
    && (s.result === null || isResult(s.result));
  return ok ? (x as unknown as Battle) : null;
}
