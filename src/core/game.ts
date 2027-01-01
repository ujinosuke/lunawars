import { MAX_COUNT, MAX_EXP } from '../data/units';
import { attackTargets, canAttack, expGain, luckFrom, matchup, resolve, type Matchup } from './combat';
import { sameHex, type Hex } from './hex';
import { canMove, hexKey, reachable, unloadHexes } from './movement';
import { nextRandom } from './rng';
import { defOf, factoryAt, forces, getUnit, TURN_LIMIT, unitAt, type Factory, type GameState, type Result, type Unit } from './state';

export type Action =
  /** 工場からの配置、輸送ユニットへの搭載、工場への格納と占領も、行き先で決まる移動として扱う。 */
  | { type: 'move'; unit: number; to: Hex }
  /** unit は輸送ユニット。積荷を隣へ降ろす。 */
  | { type: 'unload'; unit: number; to: Hex }
  | { type: 'attack'; unit: number; target: number }
  /** 移動した部隊が、攻撃せずに行動を終える。 */
  | { type: 'wait'; unit: number }
  | { type: 'endPhase' }
  | { type: 'surrender' };

export type GameEvent =
  | { type: 'moved'; unit: Unit; path: Hex[] }
  | { type: 'loaded'; unit: Unit; transport: Unit }
  | { type: 'unloaded'; unit: Unit; transport: Unit }
  | { type: 'stored'; unit: Unit }
  /** gained は工場の中にいて、占領した側のものになった部隊。 */
  | { type: 'factoryCaptured'; unit: Unit; gained: readonly Unit[] }
  | { type: 'battle'; attacker: Unit; defender: Unit; matchup: Matchup; left: [number, number] }
  | { type: 'captured'; unit: Unit }
  | { type: 'phase'; turn: number; side: number }
  | { type: 'over'; result: Result };

export interface Outcome {
  state: GameState;
  events: GameEvent[];
}

const replace = (s: GameState, u: Unit): GameState => ({
  ...s, units: s.units.map((x) => (x.id === u.id ? u : x)),
});

/** 地図からも工場からも取り除く。 */
const remove = (s: GameState, id: number): GameState => ({
  ...s,
  units: s.units.filter((x) => x.id !== id),
  factories: s.factories.map((f) => (f.units.some((x) => x.id === id) ? { ...f, units: f.units.filter((x) => x.id !== id) } : f)),
});

const addExp = (u: Unit, n: number): Unit => ({ ...u, exp: Math.min(MAX_EXP, u.exp + n) });

const rested = (u: Unit): Unit => ({
  ...u, spent: 0, moved: false, attacked: false, finished: false, cargo: u.cargo && rested(u.cargo),
});

/** 格納すると全回復し、次の自軍フェイズまで配置できない。積荷は別の部隊として並べる。 */
const stored = (u: Unit): Unit[] => [
  { ...u, count: MAX_COUNT, finished: true, cargo: null },
  ...(u.cargo ? stored({ ...u.cargo, pos: u.pos }) : []),
];

/** ルール上できない操作は例外にする。元の state は変更しない。 */
export function apply(s: GameState, action: Action): Outcome {
  if (s.result) throw new Error('決着がついている');
  const out = step('unit' in action ? settle(s, action.unit) : s, action);
  if (out.state.result) out.events.push({ type: 'over', result: out.state.result });
  return out;
}

/** 移動後の攻撃は続けて行う。別の部隊が動いたら、移動しただけの部隊は行動終了になる。 */
const settle = (s: GameState, acting: number): GameState => ({
  ...s, units: s.units.map((u) => (u.moved && !u.attacked && !u.finished && u.id !== acting ? { ...u, finished: true } : u)),
});

function step(s: GameState, action: Action): Outcome {
  switch (action.type) {
    case 'move': {
      const u = getUnit(s, action.unit);
      if (!canMove(s, u)) throw new Error('このユニットは移動できない');
      const r = reachable(s, u).get(hexKey(action.to));
      if (!r) throw new Error('そこへは移動できない');
      const launched = factoryAt(s, u.pos) !== undefined; // 工場から配置した部隊は、次の番まで何もできない
      const moved: Unit = { ...u, pos: r.hex, spent: u.spent + r.cost, moved: true, finished: u.attacked || launched };
      return arrive(remove(s, u.id), moved, [{ type: 'moved', unit: moved, path: r.path }]);
    }

    case 'unload': {
      const t = getUnit(s, action.unit);
      if (!t.cargo || !unloadHexes(s, t).some((h) => sameHex(h, action.to))) throw new Error('そこへは降ろせない');
      // 降ろした部隊は、このフェイズでは移動も攻撃もできない
      const unit: Unit = { ...t.cargo, pos: action.to, moved: true, finished: true };
      const transport: Unit = { ...t, cargo: null };
      return arrive(replace(s, transport), unit, [{ type: 'unloaded', unit, transport }]);
    }

    case 'attack': {
      const a = getUnit(s, action.unit);
      const d = getUnit(s, action.target);
      if (!canAttack(s, a, d)) throw new Error('その相手は攻撃できない');
      const m = matchup(s, a, d);
      const roll1 = nextRandom(s.seed);
      const roll2 = nextRandom(roll1.seed);
      const left = resolve(m, a, d, luckFrom(roll1.value), luckFrom(roll2.value));
      const gain = expGain(d, left);
      const after = (u: Unit, i: 0 | 1): Unit => addExp({ ...u, count: left[i], cargo: cargoAfter(u, left[i]) }, gain[i]);
      const units = s.units
        .map((u) => {
          if (u.id === a.id) return { ...after(u, 0), attacked: true, finished: !defOf(u).moveAfterAttack };
          return u.id === d.id ? after(u, 1) : u;
        })
        .filter((u) => u.count > 0);
      const state = { ...s, units, seed: roll2.seed };
      return {
        state: { ...state, result: annihilation(state) },
        events: [{ type: 'battle', attacker: a, defender: d, matchup: m, left }],
      };
    }

    case 'wait': {
      const u = getUnit(s, action.unit);
      if (u.side !== s.side || !(u.moved || u.attacked)) throw new Error('移動か攻撃をした部隊だけが待機できる');
      return { state: replace(s, { ...u, finished: true }), events: [] };
    }

    case 'endPhase': {
      const turn = s.side === 1 ? s.turn + 1 : s.turn;
      if (turn > TURN_LIMIT) {
        return { state: { ...s, result: { winner: null, reason: 'timeout' } }, events: [] };
      }
      const side = s.side === 0 ? 1 : 0;
      const units = s.units.map(rested);
      const factories = s.factories.map((f) => ({ ...f, units: f.units.map(rested) }));
      return { state: { ...s, units, factories, side, turn }, events: [{ type: 'phase', turn, side }] };
    }

    case 'surrender':
      return { state: { ...s, result: { winner: s.side === 0 ? 1 : 0, reason: 'surrender' } }, events: [] };
  }
}

/** 輸送ユニットの機数が減ると、積荷もその機数までしか残らない。 */
function cargoAfter(transport: Unit, left: number): Unit | null {
  const { cargo } = transport;
  return cargo && left < transport.count ? { ...cargo, count: Math.min(cargo.count, left) } : cargo;
}

/** s から取り除いておいた u を u.pos に着かせる。そこにあるものによって搭載・格納・占領になる。 */
function arrive(s: GameState, u: Unit, events: GameEvent[]): Outcome {
  const other = unitAt(s, u.pos);
  if (other) {
    const transport: Unit = { ...other, cargo: { ...u, finished: true } };
    return { state: replace(s, transport), events: [...events, { type: 'loaded', unit: u, transport }] };
  }

  const factory = factoryAt(s, u.pos);
  if (factory) {
    const put = (f: Factory): GameState => ({ ...s, factories: s.factories.map((x) => (sameHex(x.pos, f.pos) ? f : x)) });
    if (factory.owner === u.side) {
      return { state: put({ ...factory, units: [...factory.units, ...stored(u)] }), events: [...events, { type: 'stored', unit: u }] };
    }
    const unit = addExp(u, 4);
    // 中にいた部隊はこのフェイズからすぐ配置できる。占領した歩兵は格納されて行動を終える
    const gained = factory.units.map((x) => rested({ ...x, side: u.side }));
    const state = put({ ...factory, owner: u.side, units: [...gained, ...stored(unit)] });
    return { state: { ...state, result: annihilation(state) }, events: [...events, { type: 'factoryCaptured', unit, gained }] };
  }

  const placed = { ...s, units: [...s.units, u].sort((a, b) => a.id - b.id) };
  // 移動した先に撃てる相手がいなければ、そのまま行動終了
  const state = attackTargets(placed, u).length > 0 ? placed : replace(placed, { ...u, finished: true });
  if (defOf(u).canCapture && sameHex(u.pos, s.camps[1 - u.side])) {
    return { state: { ...state, result: { winner: u.side, reason: 'capture' } }, events: [...events, { type: 'captured', unit: u }] };
  }
  return { state, events };
}

function annihilation(s: GameState): Result | null {
  const alive = [forces(s, 0).length > 0, forces(s, 1).length > 0];
  if (alive[0] && alive[1]) return null;
  return { winner: alive[0] ? 0 : alive[1] ? 1 : null, reason: 'annihilation' };
}
