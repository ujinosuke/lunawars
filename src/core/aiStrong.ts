import { MAX_COUNT } from '../data/units';
import { canCapture, hexesInRange, isFixed, Planner, worth, type AiWeights } from './ai';
import { attackTargets, canMoveAndFire, isIndirect, LUCK, matchup, remaining, weaponAgainst } from './combat';
import type { Action } from './game';
import { distance, neighbors, sameHex, type Hex } from './hex';
import { hexKey, reachable } from './movement';
import { defOf, factoryAt, inMap, unitAt, type GameState, type Unit } from './state';

/**
 * 「強」の敵AI。普通のAIに、次の3つを加える。
 *   包囲の組み立て  1つの敵に向かう部隊の組み合わせと順番を先読みし、合計でいちばん得な攻め方を選ぶ
 *   ZOC の壁        敵の足を止めて、後ろの部隊が受ける損害を減らす場所に立つ
 *   包囲よけ        両側から挟まれそうな場所を避ける
 */
export interface StrongWeights extends AiWeights {
  /** 攻撃に部隊を1つ使うことの値段。小さいほど、大勢で1つの敵を攻める。 */
  effort: number;
  /** 攻撃せずに包囲の穴を埋めるだけの部隊を使うことの値段。 */
  setup: number;
  /** 味方が受ける損害を壁で減らすことを、どれだけ重んじるか。 */
  wall: number;
  /** 包囲されそうな場所の損害を、どれだけ割り増して見るか。 */
  encircled: number;
}

/** tools/tune.mjs で、普通のAIと戦わせて学習させた値。 */
export const STRONG_WEIGHTS: StrongWeights = {
  progress: 3.17, caution: 0.32, selfLoss: 0.91, attackBar: 1.07, effort: 0.3, setup: 0.5, wall: 0.94, encircled: 1.03,
};

export function strongActions(s: GameState, weights: StrongWeights = STRONG_WEIGHTS): Action[] {
  return new StrongPlanner(s, weights).next();
}

/** 読む手数と、各段で残す攻め方の数。 */
const DEPTH = 4;
const BEAM = 3;
/** 包囲の穴埋めを探す、有望な攻撃の数と、その1つごとに試す埋め方の数。 */
const SETUPS = 6;
const FILLS = 3;
/** 2部隊で穴を埋めるときに組み合わせる、損の少ない動かし方の数。 */
const PAIRS = 12;
/** 壁になるかを調べる、有望な行き先の数。 */
const WALL_SPOTS = 6;
const RING = 0b111111;

/** 1つの敵への攻め方の途中。 */
interface Plan {
  s: GameState;
  /** chance[n] は、敵が n 機残っている確率。 */
  chance: number[];
  score: number;
  used: readonly number[];
  /** 最初の攻撃までの操作。包囲の穴埋めも含む。結果を見てから考え直すので、2つ目の攻撃からは覚えない。 */
  first: Action[];
  struck: boolean;
}

class StrongPlanner extends Planner {
  private readonly pressed = new Map<string, number>();
  private readonly dangers = new Map<string, number>();

  constructor(s: GameState, private readonly x: StrongWeights) {
    super(s, x);
  }

  // ---- 危険 ----

  protected override danger(u: Unit, h: Hex): number {
    const key = `${u.id}@${hexKey(h)}`;
    let d = this.dangers.get(key);
    if (d === undefined) this.dangers.set(key, d = this.dangerFrom(u, h));
    return d;
  }

  /** weakened がいれば、その敵は left の割合まで減っているものとする。 */
  private dangerFrom(u: Unit, h: Hex, weakened?: Unit, left = 1): number {
    const kills = this.hitsOn(u, h).map(({ foe, kills }) => (foe.id === weakened?.id ? kills * left : kills));
    return this.expectedLoss(u, kills) * this.pressure(h);
  }

  /** h が、敵に両側から挟まれそうなら割り増す。 */
  private pressure(h: Hex): number {
    const key = hexKey(h);
    let p = this.pressed.get(key);
    if (p === undefined) {
      const ring = neighbors(h);
      const near = this.foes.filter((e) => distance(e.pos, h) <= defOf(e).move + 1);
      const at = ring.map((n) => near.filter((e) => sameHex(e.pos, n) || this.reach(e).has(hexKey(n))).map((e) => e.id));
      const pinched = ring.every((n) => inMap(this.s, n))
        && [0, 1, 2].some((i) => at[i].some((a) => at[i + 3].some((b) => a !== b)));
      this.pressed.set(key, p = pinched ? 1 + this.x.encircled : 1);
    }
    return p;
  }

  // ---- 攻撃 ----

  protected override bestAttack(): Action[] | null {
    const attackers = this.mine.filter((u) => !u.attacked && !u.finished);
    let best: { score: number; actions: Action[] } | null = null;
    const offer = (score: number, actions: Action[]): void => {
      if (score > (best?.score ?? this.x.attackBar)) best = { score, actions };
    };
    for (const d of this.foes) {
      const extra = this.priority(d);
      const close: Unit[] = [];
      for (const a of attackers) {
        const weapon = weaponAgainst(a, d);
        if (!weapon) continue;
        const attack: Action = { type: 'attack', unit: a.id, target: d.id };
        if (!isIndirect(weapon)) close.push(a);
        else if (!canMoveAndFire(a, weapon)) {
          // 反撃されないので、損をしない。近接部隊より先に撃たせる
          if (attackTargets(this.s, a).some((t) => t.id === d.id)) offer(this.exchange(a, a.pos, d, extra) + 3, [attack]);
        } else {
          for (const h of hexesInRange(d.pos, weapon)) {
            if (!this.canStand(a, h)) continue;
            const retreats = (this.reach(a).get(hexKey(h))?.cost ?? 0) + 2 <= defOf(a).move;
            const risk = this.danger(a, h) - Math.min(this.danger(a, a.pos), 4);
            offer(this.exchange(a, h, d, extra) + 3 - risk * this.x.caution * (retreats ? 0.2 : 0.6), this.going(a, h, attack));
          }
        }
      }
      const plan = this.assault(d, close, extra);
      if (plan) offer(plan.score, plan.first);
    }
    return (best as { actions: Action[] } | null)?.actions ?? null;
  }

  private going(u: Unit, h: Hex, ...then: Action[]): Action[] {
    return sameHex(u.pos, h) ? then : [{ type: 'move', unit: u.id, to: h }, ...then];
  }

  /** u が、いる場所か動いた先の h から攻撃できるか。 */
  private canStand(u: Unit, h: Hex): boolean {
    if (sameHex(h, u.pos)) return true;
    return inMap(this.s, h) && this.ready(u) && u.id !== this.pinned && !unitAt(this.s, h) && !factoryAt(this.s, h)
      && this.reach(u).has(hexKey(h)) && (canCapture(u) || !sameHex(h, this.enemyCamp));
  }

  /** d への攻め方を、部隊の組み合わせと順番を変えながら先読みする。 */
  private assault(d: Unit, fighters: readonly Unit[], extra: number): Plan | null {
    const ring = neighbors(d.pos);
    const spots = fighters.flatMap((u) => ring.filter((h) => this.canStand(u, h)).map((h) => ({ u, h })));
    if (spots.length === 0) return null;
    const start: Plan = { s: this.s, chance: Array.from({ length: MAX_COUNT + 1 }, (_, n) => (n === d.count ? 1 : 0)), score: 0, used: [], first: [], struck: false };
    let beam: Plan[] = [start];
    let best: Plan | null = null;
    for (let depth = 0; depth < DEPTH && beam.length > 0; depth++) {
      const next: Plan[] = [];
      for (const plan of beam) {
        const grown: { plan: Plan; u: Unit; h: Hex }[] = [];
        for (const { u, h } of spots) {
          // 動き終えて攻撃を待っている部隊は、ほかの部隊が先に動くと攻撃できなくなる
          const late = u.moved && plan.used.length > 0;
          const after = late || plan.used.includes(u.id) || (unitAt(plan.s, h)?.id ?? u.id) !== u.id ? null : this.strikeWith(plan, u, h, d, extra);
          if (after) grown.push({ plan: after, u, h });
        }
        next.push(...grown.map((g) => g.plan));
        for (const { u, h } of grown.sort((a, b) => b.plan.score - a.plan.score).slice(0, SETUPS)) {
          for (const ready of this.closeRing(plan, u, h, d)) next.push(this.strikeWith(ready, u, h, d, extra));
        }
      }
      next.sort((a, b) => b.score - a.score);
      if (next.length > 0 && next[0].score > (best?.score ?? -Infinity)) best = next[0];
      beam = next.filter((p) => p.chance[0] < 0.95).slice(0, BEAM);
    }
    return best;
  }

  private strikeWith(plan: Plan, u: Unit, h: Hex, d: Unit, extra: number): Plan {
    const placed = { ...u, pos: h };
    const s = sameHex(h, u.pos) ? plan.s : relocate(plan.s, placed);
    const m = matchup(s, placed, d);
    const alive = 1 - plan.chance[0];
    const chance = plan.chance.map((p, n) => (n === 0 ? p : 0));
    let gain = 0;
    let lost = 0;
    let left = 0;
    for (let n = 1; n <= d.count; n++) {
      const p = plan.chance[n];
      if (p < 0.001) { chance[0] += p; continue; }
      for (const [luck, percent] of LUCK) {
        const q = (p * percent) / 100;
        const dLeft = remaining(n, m.attacker.attack, m.defender.defense, u.count, luck, u.exp);
        const uLeft = remaining(u.count, m.defender.attack, m.attacker.defense, n, luck, d.exp);
        chance[dLeft] += q;
        gain += q * (worth(d.type, n) - worth(d.type, dLeft) + extra * (dLeft === 0 ? 1 : (0.4 * (n - dLeft)) / n));
        lost += q * (worth(u.type, u.count) - worth(u.type, uLeft));
        left += q * uLeft;
      }
    }
    const remains = chance.reduce((sum, p, n) => sum + p * n, 0) / d.count;
    const retreats = defOf(u).moveAfterAttack && (this.reach(u).get(hexKey(h))?.cost ?? 0) + 2 <= defOf(u).move;
    const risk = this.dangerFrom(u, h, d, remains) - Math.min(this.danger(u, u.pos), 4);
    // 前の攻撃で倒せていれば、この部隊は使わずにすむ
    const price = alive * (this.x.effort + risk * this.x.caution * (retreats ? 0.2 : 0.6) + (canCapture(u) ? 1 : 0));
    return {
      s: relocate(s, { ...placed, count: Math.max(1, Math.round(left / alive)) }),
      chance, score: plan.score + gain - lost * this.x.selfLoss - price, used: [...plan.used, u.id],
      first: plan.struck ? plan.first : [...plan.first, ...this.going(u, h, { type: 'attack', unit: u.id, target: d.id })], struck: true,
    };
  }

  /** u が h から攻める前に、ほかの部隊を1つか2つ動かせば包囲になるなら、損の少ない動かし方をいくつか返す。 */
  private closeRing(plan: Plan, u: Unit, h: Hex, d: Unit): Plan[] {
    const ring = neighbors(d.pos);
    if (u.moved || !ring.every((n) => inMap(this.s, n))) return [];
    const cover = (from: Hex): number => ring.reduce((bits, n, i) => (distance(from, n) <= 1 ? bits | (1 << i) : bits), 0);
    const near = plan.s.units.filter((x) => x.side === this.side && x.id !== u.id && distance(x.pos, d.pos) <= 2).map((x) => ({ id: x.id, bits: cover(x.pos) }));
    const held = (...skip: number[]): number => near.reduce((bits, x) => (skip.includes(x.id) ? bits : bits | x.bits), cover(h));
    if (held() === RING) return [];
    const fills: { price: number; unit: Unit; to: Hex; bits: number }[] = [];
    for (const x of this.mine) {
      if (x.id === u.id || plan.used.includes(x.id) || x.id === this.pinned || x.id === this.keeper || isFixed(x) || x.cargo || !this.ready(x)) continue;
      if (distance(x.pos, d.pos) > defOf(x).move + 2) continue;
      const now = held(x.id);
      for (const to of around(d.pos)) {
        const bits = cover(to);
        if (sameHex(to, h) || sameHex(to, x.pos) || (bits & ~now) === 0 || !this.canStand(x, to) || unitAt(plan.s, to)) continue;
        fills.push({ price: this.x.setup + Math.max(-1, this.standing(x, x.pos) - this.standing(x, to)), unit: x, to, bits });
      }
    }
    fills.sort((a, b) => a.price - b.price);
    let found = fills.filter((f) => (held(f.unit.id) | f.bits) === RING).slice(0, FILLS).map((f) => [f]);
    if (found.length === 0) {
      const cheap = fills.slice(0, PAIRS);
      found = cheap.flatMap((a, i) => cheap.slice(i + 1)
        .filter((b) => a.unit.id !== b.unit.id && !sameHex(a.to, b.to) && (held(a.unit.id, b.unit.id) | a.bits | b.bits) === RING)
        .map((b) => [a, b])).slice(0, 1);
    }
    return found.map((pair) => ({
      ...plan,
      s: pair.reduce((s, f) => relocate(s, { ...f.unit, pos: f.to }), plan.s),
      score: plan.score - pair.reduce((sum, f) => sum + f.price, 0),
      used: [...plan.used, ...pair.map((f) => f.unit.id)],
      first: plan.struck ? plan.first : [...plan.first, ...pair.map((f): Action => ({ type: 'move', unit: f.unit.id, to: f.to }))],
    }));
  }

  // ---- 移動 ----

  protected override walk(u: Unit): Action[] | null {
    const spots: { to: Hex | null; score: number }[] = [{ to: null, score: this.standing(u, u.pos) + 0.25 }];
    for (const { hex } of this.reach(u).values()) {
      const other = unitAt(this.s, hex);
      if (factoryAt(this.s, hex) && u.count > 6) continue;
      if (!canCapture(u) && sameHex(hex, this.enemyCamp)) continue;
      spots.push({ to: hex, score: other ? this.boarding(u, other) : this.standing(u, hex) });
    }
    spots.sort((a, b) => b.score - a.score);
    if (this.x.wall > 0) {
      for (const spot of spots.slice(0, WALL_SPOTS)) {
        const at = spot.to ?? u.pos;
        if (!factoryAt(this.s, at) && (spot.to === null || !unitAt(this.s, at))) spot.score += this.x.wall * this.shelter(u, at);
      }
      spots.sort((a, b) => b.score - a.score);
    }
    const { to } = spots[0];
    return to && [{ type: 'move', unit: u.id, to }];
  }

  /** u が h に立つと、もう動かない味方の受けそうな損害がどれだけ減るか。 */
  private shelter(u: Unit, h: Hex): number {
    const without = this.s.units.filter((x) => x.id !== u.id);
    const empty: GameState = { ...this.s, units: without };
    const walled: GameState = { ...this.s, units: [...without, { ...u, pos: h }] };
    let saved = 0;
    for (const v of this.mine) {
      if (v.id === u.id || !(v.finished || isFixed(v)) || distance(v.pos, h) > 5) continue;
      const hits = this.hitsOn(v, v.pos);
      if (hits.length === 0) continue;
      const before: number[] = [];
      const after: number[] = [];
      for (const { foe, kills } of hits) {
        const weapon = weaponAgainst(foe, v)!;
        before.push(kills);
        // すでに隣にいる敵と、動かずに撃つ敵は、壁では止まらない
        const blocked = canMoveAndFire(foe, weapon) && distance(foe.pos, v.pos) > weapon.range[1] && distance(foe.pos, h) <= defOf(foe).move + 1
          && this.canClose(empty, foe, v, weapon.range) && !this.canClose(walled, foe, v, weapon.range);
        after.push(blocked ? 0 : kills);
      }
      saved += this.expectedLoss(v, before) - this.expectedLoss(v, after);
    }
    return Math.min(6, saved);
  }

  private readonly closes = new Map<GameState, Map<number, Hex[]>>();

  private canClose(s: GameState, foe: Unit, v: Unit, [min, max]: readonly [number, number]): boolean {
    let known = this.closes.get(s);
    if (!known) this.closes.set(s, known = new Map());
    let spots = known.get(foe.id);
    if (!spots) known.set(foe.id, spots = [...reachable(s, foe).values()].map((r) => r.hex));
    return spots.some((x) => { const d = distance(x, v.pos); return d >= min && d <= max; });
  }
}

const relocate = (s: GameState, u: Unit): GameState => ({ ...s, units: s.units.map((x) => (x.id === u.id ? u : x)) });

/** center から2マス以内。 */
function around(center: Hex): Hex[] {
  const near = neighbors(center);
  return [...near, ...hexesInRange(center, { power: 0, range: [2, 2] })];
}
