import { canAttack, luckFrom, matchup, resolve, type Matchup } from './combat';
import { sameHex, type Hex } from './hex';
import { canMove, hexKey, reachable } from './movement';
import { nextRandom } from './rng';
import { defOf, getUnit, TURN_LIMIT, type GameState, type Result, type Unit } from './state';

export type Action =
  | { type: 'move'; unit: number; to: Hex }
  | { type: 'attack'; unit: number; target: number }
  | { type: 'endPhase' }
  | { type: 'surrender' };

export type GameEvent =
  | { type: 'moved'; unit: Unit; path: Hex[] }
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

/** ルール上できない操作は例外にする。元の state は変更しない。 */
export function apply(s: GameState, action: Action): Outcome {
  if (s.result) throw new Error('決着がついている');
  const out = step(s, action);
  if (out.state.result) out.events.push({ type: 'over', result: out.state.result });
  return out;
}

function step(s: GameState, action: Action): Outcome {
  switch (action.type) {
    case 'move': {
      const u = getUnit(s, action.unit);
      if (!canMove(s, u)) throw new Error('このユニットは移動できない');
      const r = reachable(s, u).get(hexKey(action.to));
      if (!r) throw new Error('そこへは移動できない');
      const moved: Unit = { ...u, pos: r.hex, spent: u.spent + r.cost, moved: true, finished: u.attacked };
      const state = replace(s, moved);
      const events: GameEvent[] = [{ type: 'moved', unit: moved, path: r.path }];
      if (defOf(moved).canCapture && sameHex(moved.pos, s.camps[1 - moved.side])) {
        events.push({ type: 'captured', unit: moved });
        return { state: { ...state, result: { winner: moved.side, reason: 'capture' } }, events };
      }
      return { state, events };
    }

    case 'attack': {
      const a = getUnit(s, action.unit);
      const d = getUnit(s, action.target);
      if (!canAttack(s, a, d)) throw new Error('その相手は攻撃できない');
      const m = matchup(s, a, d);
      const roll1 = nextRandom(s.seed);
      const roll2 = nextRandom(roll1.seed);
      const left = resolve(m, a, d, luckFrom(roll1.value), luckFrom(roll2.value));
      const units = s.units
        .map((u) => {
          if (u.id === a.id) return { ...u, count: left[0], attacked: true, finished: !defOf(u).moveAfterAttack };
          return u.id === d.id ? { ...u, count: left[1] } : u;
        })
        .filter((u) => u.count > 0);
      const state = { ...s, units, seed: roll2.seed, result: annihilation(units) };
      return { state, events: [{ type: 'battle', attacker: a, defender: d, matchup: m, left }] };
    }

    case 'endPhase': {
      const turn = s.side === 1 ? s.turn + 1 : s.turn;
      if (turn > TURN_LIMIT) {
        return { state: { ...s, result: { winner: null, reason: 'timeout' } }, events: [] };
      }
      const side = s.side === 0 ? 1 : 0;
      const units = s.units.map((u) => ({ ...u, spent: 0, moved: false, attacked: false, finished: false }));
      return { state: { ...s, units, side, turn }, events: [{ type: 'phase', turn, side }] };
    }

    case 'surrender':
      return { state: { ...s, result: { winner: s.side === 0 ? 1 : 0, reason: 'surrender' } }, events: [] };
  }
}

function annihilation(units: readonly Unit[]): Result | null {
  const alive = [0, 1].map((side) => units.some((u) => u.side === side));
  if (alive[0] && alive[1]) return null;
  return { winner: alive[0] ? 0 : alive[1] ? 1 : null, reason: 'annihilation' };
}
