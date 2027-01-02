import { TERRAIN } from '../data/terrain';
import type { MoveClass } from '../data/terrain';
import { MAX_COUNT, type Side, type UnitTypeId, type Weapon } from '../data/units';
import { attackTargets, canMoveAndFire, inRange, isIndirect, LUCK, matchup, remaining, weaponAgainst } from './combat';
import type { Action } from './game';
import { distance, neighbors, sameHex, type Hex } from './hex';
import { canMove, hexKey, reachable, unloadHexes, type Reach } from './movement';
import { defOf, factoryAt, inMap, terrainAt, unitAt, type GameState, type Unit } from './state';

/**
 * 敵AI。人間と同じ操作（Action）だけを使い、乱数の結果は先に見ない。
 *
 * 1手ごとに盤面を見直し、次の順に考える。
 *   司令塔の占領 → 司令塔の守り → 工場の占領 → 得な攻撃 → 移動・輸送 → 工場からの配置 → 番を終える
 * 点数はすべて「部隊の値打ち」を単位にする（主力戦車が満員で10）。
 */
export interface AiWeights {
  /** 目的地に1ターン近づくことの値打ち。 */
  progress: number;
  /** 次の敵の番に受けそうな損害を、どれだけ嫌うか。 */
  caution: number;
  /** 攻撃で自分が受ける損害を、どれだけ嫌うか。 */
  selfLoss: number;
  /** 攻撃に踏み切る最低点。 */
  attackBar: number;
}

export const AI_WEIGHTS: AiWeights = { progress: 2.5, caution: 0.4, selfLoss: 0.8, attackBar: 0.3 };

export const WORTH: Record<UnitTypeId, number> = {
  infantry: 7, heavyInfantry: 8, bike: 9,
  tank: 10, fastTank: 12, lightTank: 8, heavy: 13, armored: 13, assault: 13, fortress: 18,
  buggy: 11, rocketBuggy: 10, artillery: 13, longArtillery: 13, antiAir: 10, samCar: 12,
  interceptor: 12, attacker: 13, fighter: 16,
  mine: 3, cannon: 10, truck: 5, airlifter: 8,
};

/** count 機の部隊の値打ち。1機でも残れば工場で全回復できるので、全滅だけは大きく損をする。 */
export const worth = (type: UnitTypeId, count: number): number =>
  (count <= 0 ? 0 : WORTH[type] * (0.3 + (0.7 * Math.min(count, MAX_COUNT)) / MAX_COUNT));

export const canCapture = (u: Unit): boolean => defOf(u).canCapture === true;
export const isFixed = (u: Unit): boolean => defOf(u).moveClass === 'fixed';

/** 目的地。offset はターン数で、小さいほど優先する。 */
export interface Goal {
  hex: Hex;
  offset: number;
}

/** 次の行動。続けて行う操作（移動して攻撃、移動して降車）はまとめて返す。最後は必ず endPhase を返す。 */
export function nextActions(s: GameState, weights: AiWeights = AI_WEIGHTS): Action[] {
  return new Planner(s, weights).next();
}

/** 目的地までのターン数の表。地形と目的地だけで決まるので、同じ戦いの間は次の手でも使い回す。 */
const fieldCache = new WeakMap<GameState['terrain'], Map<string, Float64Array>>();
const FIELD_LIMIT = 600;

export class Planner {
  protected readonly side: Side;
  protected readonly mine: Unit[];
  protected readonly foes: Unit[];
  protected readonly home: Hex;
  protected readonly enemyCamp: Hex;
  /** 工場の中にいる、今すぐ配置できるかもしれない部隊。 */
  protected readonly garrison: Unit[];
  protected readonly reaches = new Map<number, Map<string, Reach>>();
  protected readonly strikes = new Map<string, Set<string>>();
  protected readonly fields: Map<string, Float64Array>;
  protected readonly goalCache = new Map<number, Goal[]>();
  /** 司令塔を守るために戻る部隊。 */
  protected readonly keeper: number;
  /** 司令塔から離れると占領されてしまう部隊。 */
  protected readonly pinned: number;

  constructor(protected readonly s: GameState, protected readonly w: AiWeights) {
    this.side = s.side;
    let fields = fieldCache.get(s.terrain);
    if (!fields) fieldCache.set(s.terrain, fields = new Map());
    if (fields.size > FIELD_LIMIT) fields.clear();
    this.fields = fields;
    this.mine = s.units.filter((u) => u.side === s.side);
    this.foes = s.units.filter((u) => u.side !== s.side);
    this.home = s.camps[s.side];
    this.enemyCamp = s.camps[1 - s.side];
    this.garrison = s.factories.flatMap((f) => (f.owner === s.side ? f.units : []));
    const onCamp = unitAt(s, this.home);
    this.pinned = onCamp && this.campOpen(without(s, onCamp.id)) ? onCamp.id : -1;
    this.keeper = this.pickKeeper();
  }

  next(): Action[] {
    return this.winNow()
      ?? this.guardCamp(false)
      ?? this.captureFactory()
      ?? this.bestAttack()
      ?? this.guardCamp(true)
      ?? this.bestMove()
      ?? this.bestLaunch()
      ?? [{ type: 'endPhase' }];
  }

  // ---- 下ごしらえ ----

  protected reach(u: Unit): Map<string, Reach> {
    let r = this.reaches.get(u.id);
    if (!r) this.reaches.set(u.id, r = reachable(this.s, u));
    return r;
  }

  protected ready(u: Unit): boolean {
    return canMove(this.s, u);
  }

  protected index(h: Hex): number {
    return h.r * this.s.cols + h.c;
  }

  /** 各ヘックスから、いちばん都合のよい目的地までのターン数。地形だけで見積もり、部隊やZOCは無視する。 */
  protected field(goals: readonly Goal[], moveClass: MoveClass, move: number): Float64Array {
    const key = `${moveClass}${move}|${goals.map((g) => `${hexKey(g.hex)}:${g.offset.toFixed(2)}`).join(' ')}`;
    const known = this.fields.get(key);
    if (known) return known;
    const { s } = this;
    const out = new Float64Array(s.terrain.length).fill(Infinity);
    const enter = (h: Hex): number => {
      const c = TERRAIN[terrainAt(s, h)].cost[moveClass];
      return c === 'all' ? 1 : c === null ? Infinity : c / move;
    };
    // 近い順に取り出す二分ヒープ
    const open: { h: Hex; d: number }[] = [];
    const push = (h: Hex, d: number): void => {
      if (d >= out[this.index(h)]) return;
      out[this.index(h)] = d;
      let i = open.length;
      for (let up = (i - 1) >> 1; i > 0 && open[up].d > d; up = (i - 1) >> 1) { open[i] = open[up]; i = up; }
      open[i] = { h, d };
    };
    const pop = (): { h: Hex; d: number } => {
      const top = open[0];
      const last = open.pop()!;
      if (open.length > 0) {
        let i = 0;
        for (let down = 1; down < open.length; down = i * 2 + 1) {
          if (down + 1 < open.length && open[down + 1].d < open[down].d) down++;
          if (open[down].d >= last.d) break;
          open[i] = open[down];
          i = down;
        }
        open[i] = last;
      }
      return top;
    };
    for (const g of goals) push(g.hex, g.offset);
    while (open.length > 0) {
      const { h, d } = pop();
      if (d > out[this.index(h)]) continue;
      // 目的地に直接入れないとき（山の上の敵など）も、隣までは行く
      const c = enter(h);
      const step = Number.isFinite(c) ? c : goals.some((g) => sameHex(g.hex, h)) ? 1 / move : Infinity;
      if (!Number.isFinite(step)) continue;
      for (const n of neighbors(h)) if (inMap(s, n)) push(n, d + step);
    }
    this.fields.set(key, out);
    return out;
  }

  protected turnsTo(u: Unit, from: Hex, to: Hex): number {
    const d = defOf(u);
    return this.field([{ hex: to, offset: 0 }], d.moveClass, Math.max(1, d.move))[this.index(from)];
  }

  /** 次の敵の番に、e が移動してから w で撃てるヘックス。 */
  protected strike(e: Unit, w: Weapon): Set<string> {
    const key = `${e.id}:${w.range.join('-')}`;
    let set = this.strikes.get(key);
    if (set) return set;
    set = new Set<string>();
    this.strikes.set(key, set);
    for (const h of [e.pos, ...[...this.reach(e).values()].map((r) => r.hex)]) {
      for (const n of hexesInRange(h, w)) set.add(hexKey(n));
    }
    return set;
  }

  /** 次の敵の番に、h にいる u を撃てる敵と、その敵が倒しそうな機数。 */
  protected hitsOn(u: Unit, h: Hex): { foe: Unit; kills: number }[] {
    const def = defOf(u);
    const cover = def.moveClass === 'air' ? 0 : TERRAIN[terrainAt(this.s, h)].defense;
    const open = 100 - Math.min(100, def.defense + cover);
    const hits: { foe: Unit; kills: number }[] = [];
    for (const e of this.foes) {
      const weapon = weaponAgainst(e, u);
      if (!weapon) continue;
      if (canMoveAndFire(e, weapon) ? !this.strike(e, weapon).has(hexKey(h)) : !inRange(e, { ...u, pos: h })) continue;
      hits.push({ foe: e, kills: (weapon.power * open * e.count) / 10000 });
    }
    return hits;
  }

  /** kills の攻撃を受けたときに失いそうな値打ち。全員がこの部隊だけを狙うとは限らないので、強い順に割り引いて足す。 */
  protected expectedLoss(u: Unit, kills: number[]): number {
    const loss = kills.sort((a, b) => b - a).slice(0, 4).reduce((sum, x, i) => sum + x / (i + 1), 0);
    return worth(u.type, u.count) - worth(u.type, u.count - loss);
  }

  /** u が h で敵の番を迎えたときに失いそうな値打ち。 */
  protected danger(u: Unit, h: Hex): number {
    return this.expectedLoss(u, this.hitsOn(u, h).map((x) => x.kills));
  }

  // ---- 司令塔 ----

  protected winNow(): Action[] | null {
    const key = hexKey(this.enemyCamp);
    const u = this.mine.find((x) => canCapture(x) && this.ready(x) && this.reach(x).has(key));
    return u ? [{ type: 'move', unit: u.id, to: this.enemyCamp }] : null;
  }

  /** 次の敵の番に、司令塔を占領されてしまうか。 */
  protected campOpen(s: GameState): boolean {
    const key = hexKey(this.home);
    return s.units.some((e) => e.side !== this.side && canCapture(e)
      && distance(e.pos, this.home) <= defOf(e).move && reachable(s, e).has(key));
  }

  /** 司令塔を占領されそうなら、部隊を1つ乗せてふさぐ。まず攻撃で防ぐことを考え、ふさげる部隊が残り1つなら先に動かす。 */
  protected guardCamp(afterAttacks: boolean): Action[] | null {
    if (!this.campOpen(this.s)) return null;
    const key = hexKey(this.home);
    const blockers = this.mine.filter((u) => this.ready(u) && this.reach(u).has(key));
    if (blockers.length === 0 || (blockers.length > 1 && !afterAttacks)) return null;
    const cost = (u: Unit): number => this.danger(u, this.home) + WORTH[u.type] / 10;
    const u = blockers.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return [{ type: 'move', unit: u.id, to: this.home }];
  }

  /** 敵の歩兵が近づいているとき、いちばん早く戻れる部隊を1つ司令塔に向かわせる。 */
  protected pickKeeper(): number {
    const near = this.foes.some((e) => [e, e.cargo].some((x) => x && canCapture(x))
      && this.turnsTo(e, e.pos, this.home) <= 2.5);
    if (!near) return -1;
    let best = -1;
    let bestScore = Infinity;
    for (const u of this.mine) {
      if (isFixed(u) || u.cargo) continue;
      const score = this.turnsTo(u, u.pos, this.home) + WORTH[u.type] / 20;
      if (score < bestScore) { best = u.id; bestScore = score; }
    }
    return best;
  }

  // ---- 工場の占領 ----

  protected captureFactory(): Action[] | null {
    let best: { score: number; unit: number; to: Hex } | null = null;
    for (const f of this.s.factories) {
      if (f.owner === this.side) continue;
      for (const u of this.mine) {
        if (!canCapture(u) || u.id === this.pinned || !this.ready(u) || !this.reach(u).has(hexKey(f.pos))) continue;
        // 司令塔に近い歩兵は残し、傷ついた歩兵は全回復もかねて優先する
        const score = f.units.length * 3 + (MAX_COUNT - u.count) - WORTH[u.type] / 2;
        if (!best || score > best.score) best = { score, unit: u.id, to: f.pos };
      }
    }
    return best && [{ type: 'move', unit: best.unit, to: best.to }];
  }

  // ---- 攻撃 ----

  /** 倒す値打ち。司令塔や工場を狙う歩兵と、自分の司令塔に居座る敵は高くつける。 */
  protected priority(e: Unit): number {
    let extra = e.cargo ? worth(e.cargo.type, e.cargo.count) * 0.7 : 0;
    if (sameHex(e.pos, this.enemyCamp) && this.mine.some((u) => canCapture(u) && this.turnsTo(u, u.pos, e.pos) <= 2)) extra += 8;
    if (canCapture(e)) {
      if (this.turnsTo(e, e.pos, this.home) <= 1.5) extra += 12;
      for (const f of this.s.factories) {
        if (f.owner !== 1 - this.side && this.turnsTo(e, e.pos, f.pos) <= 1.5) { extra += 2 + f.units.length * 1.5; break; }
      }
    }
    return extra;
  }

  /** a を at に置いて d を攻撃したときの、得た値打ち − 失った値打ち。乱数は出現率で平均する。 */
  protected exchange(a: Unit, at: Hex, d: Unit, extra: number): number {
    const placed = { ...a, pos: at };
    const s = sameHex(at, a.pos) ? this.s : { ...this.s, units: this.s.units.map((u) => (u.id === a.id ? placed : u)) };
    const m = matchup(s, placed, d);
    let gain = 0;
    let loss = 0;
    for (const [luck, percent] of LUCK) {
      const dLeft = remaining(d.count, m.attacker.attack, m.defender.defense, a.count, luck, a.exp);
      const aLeft = remaining(a.count, m.defender.attack, m.attacker.defense, d.count, luck, d.exp);
      const hit = worth(d.type, d.count) - worth(d.type, dLeft) + extra * (dLeft === 0 ? 1 : (0.4 * (d.count - dLeft)) / d.count);
      gain += (hit * percent) / 100;
      loss += ((worth(a.type, a.count) - worth(a.type, aLeft)) * percent) / 100;
    }
    return gain - loss * this.w.selfLoss;
  }

  protected bestAttack(): Action[] | null {
    const attackers = this.mine.filter((u) => !u.attacked && !u.finished);
    const canJoin = (u: Unit, h: Hex): boolean => sameHex(u.pos, h) || (this.ready(u) && this.reach(u).has(hexKey(h)));
    let best: { score: number; actions: Action[] } | null = null;
    const offer = (score: number, actions: Action[]): void => {
      if (score > (best?.score ?? this.w.attackBar)) best = { score, actions };
    };
    for (const d of this.foes) {
      const fighters = attackers.filter((u) => weaponAgainst(u, d));
      if (fighters.length === 0) continue;
      const extra = this.priority(d);
      const ring = neighbors(d.pos);
      for (const a of fighters) {
        const weapon = weaponAgainst(a, d)!;
        const indirect = isIndirect(weapon);
        const attack: Action = { type: 'attack', unit: a.id, target: d.id };
        if (!canMoveAndFire(a, weapon)) {
          // 反撃されないので、損をしない。近接部隊より先に撃たせる
          if (attackTargets(this.s, a).some((t) => t.id === d.id)) offer(this.exchange(a, a.pos, d, extra) + 3, [attack]);
          continue;
        }
        (indirect ? hexesInRange(d.pos, weapon) : ring).forEach((h, i) => {
          const stay = sameHex(h, a.pos);
          if (!stay && (!inMap(this.s, h) || !this.ready(a) || a.id === this.pinned || unitAt(this.s, h)
            || factoryAt(this.s, h) || !this.reach(a).has(hexKey(h)))) return;
          if (!canCapture(a) && sameHex(h, this.enemyCamp)) return;
          // 反対側から続けて攻撃できる味方がいれば、包囲を狙える
          const pincer = !indirect && fighters.some((u) => u.id !== a.id && canJoin(u, ring[(i + 3) % 6])) ? 0.8 : 0;
          const retreats = defOf(a).moveAfterAttack && (this.reach(a).get(hexKey(h))?.cost ?? 0) + 2 <= defOf(a).move;
          const risk = this.danger(a, h) - Math.min(this.danger(a, a.pos), 4);
          const score = this.exchange(a, h, d, extra) + (indirect ? 3 : pincer) - risk * this.w.caution * (retreats ? 0.2 : 0.6)
            - (canCapture(a) ? 1 : 0);
          offer(score, stay ? [attack] : [{ type: 'move', unit: a.id, to: h }, attack]);
        });
      }
    }
    return (best as { actions: Action[] } | null)?.actions ?? null;
  }

  // ---- 目的地 ----

  /** u が向かう場所。積まれている部隊にも使う。 */
  protected goals(u: Unit): Goal[] {
    let g = this.goalCache.get(u.id);
    if (!g) this.goalCache.set(u.id, g = this.findGoals(u));
    return g;
  }

  protected findGoals(u: Unit): Goal[] {
    const { s, side } = this;
    if (u.id === this.keeper) return [{ hex: this.home, offset: 0 }];
    const goals: Goal[] = [];
    const own = s.factories.filter((f) => f.owner === side);

    // 傷ついた部隊は工場へ戻って全回復する
    if (u.count <= 4 && !isFixed(u)) {
      const healed = (worth(u.type, MAX_COUNT) - worth(u.type, u.count)) / this.w.progress;
      for (const f of own) goals.push({ hex: f.pos, offset: -healed });
    }

    if (defOf(u).carries) {
      if (u.cargo) return this.goals(u.cargo);
      const rivals = this.mine.filter((x) => defOf(x).carries && !x.cargo && x.id !== u.id);
      for (const f of own) {
        const riders = f.units.filter((x) => this.wantsRide(x) && (defOf(u).carries === 'any' || isFixed(x) || canCapture(x)));
        const ahead = rivals.filter((x) => this.turnsTo(x, x.pos, f.pos) < this.turnsTo(u, u.pos, f.pos)).length;
        if (riders.length > ahead) goals.push({ hex: f.pos, offset: -3 - (riders.some(isFixed) ? 1 : 0) });
        else goals.push({ hex: f.pos, offset: 2 });
      }
      goals.push({ hex: this.home, offset: 3 });
      return goals;
    }

    if (canCapture(u)) {
      const rivals = [...this.mine, ...this.garrison].flatMap((x) => (x.cargo ? [x, x.cargo] : [x])).filter((x) => canCapture(x) && x.id !== u.id);
      // 近い歩兵に任せて、手分けして別の工場へ向かう
      const ahead = (to: Hex): number => {
        const own = this.turnsTo(u, u.pos, to);
        return rivals.filter((x) => { const t = this.turnsTo(x, x.pos, to); return t < own || (t === own && x.id < u.id); }).length;
      };
      for (const f of s.factories) {
        if (f.owner !== side) goals.push({ hex: f.pos, offset: -2 - f.units.length / 2 + ahead(f.pos) * 2 });
      }
      goals.push({ hex: this.enemyCamp, offset: unitAt(s, this.enemyCamp) ? 1 : 0 });
      return goals;
    }

    for (const e of this.foes) {
      const mine = weaponAgainst(u, e);
      if (!mine) { goals.push({ hex: e.pos, offset: 5 }); continue; }
      const theirs = weaponAgainst(e, u);
      const gain = (mine.power * (100 - defOf(e).defense) * WORTH[e.type]) / 1000;
      const loss = isIndirect(mine) || !theirs || isIndirect(theirs) ? 0 : (theirs.power * (100 - defOf(u).defense) * WORTH[u.type]) / 1000;
      const near = distance(e.pos, this.home) <= 4 ? 1.5 : 0;
      goals.push({ hex: e.pos, offset: Math.max(0, Math.min(4, (40 - gain + 0.6 * loss) / 15)) - near });
    }
    for (const f of s.factories) {
      if (f.owner === 1 - side && f.units.length > 0) goals.push({ hex: f.pos, offset: 3 });
    }
    // 占領できる歩兵がもういなければ、司令塔を囲んでも勝てない
    const canWin = [...this.mine, ...this.garrison].some((x) => canCapture(x) || (x.cargo && canCapture(x.cargo)));
    goals.push({ hex: this.enemyCamp, offset: canWin ? 1.5 : 8 });
    return goals;
  }

  /** 自力では遠い部隊か、動けない部隊。 */
  protected wantsRide(u: Unit): boolean {
    return isFixed(u) || (defOf(u).move <= 4 && this.turnsLeft(u, u.pos) + this.urgency(u) > 3);
  }

  protected urgency(u: Unit): number {
    return -Math.min(0, ...this.goals(u).map((g) => g.offset));
  }

  protected turnsLeft(u: Unit, at: Hex, by: Unit = u): number {
    const d = defOf(by);
    return Math.min(99, this.field(this.goals(u), d.moveClass, Math.max(1, d.move))[this.index(at)]);
  }

  // ---- 移動と輸送 ----

  /** u が h で番を終えることの点数。 */
  protected standing(u: Unit, h: Hex): number {
    const { s } = this;
    const def = defOf(u);
    let score = -this.w.progress * this.turnsLeft(u, h);
    if (factoryAt(s, h)) return score; // 工場の中は安全
    score -= this.w.caution * this.danger(u, h);
    const weapons = [def.ground, def.air].filter((w) => w && !canMoveAndFire(u, w));
    if (weapons.length > 0) {
      // 次の番に動かず撃てる場所がよい。敵の隣では撃てない
      const inSight = this.foes.filter((e) => { const w = weaponAgainst(u, e); return w && isIndirect(w) && inRange(u, e, h); }).length;
      score += Math.min(3, inSight) * 1.5;
      if (this.foes.some((e) => distance(e.pos, h) === 1)) score -= 3;
    }
    if (def.moveClass !== 'air') {
      score += Math.min(2, neighbors(h).filter((n) => { const x = unitAt(s, n); return x && x.side === this.side && x.id !== u.id; }).length) * 0.2;
      // 工場の出口をふさがない
      if (!def.carries && s.factories.some((f) => f.owner === this.side && f.units.length > 0 && distance(f.pos, h) === 1)) score -= 0.6;
    }
    return score;
  }

  /** 設置兵器を n に置くことの点数。0以下なら、まだ運ぶ。 */
  protected deployment(u: Unit, n: Hex): number {
    const ground = this.foes.filter((e) => defOf(e).moveClass !== 'air');
    const gap = Math.min(99, ...this.foes.map((e) => distance(e.pos, n)));
    const allies = neighbors(n).filter((h) => unitAt(this.s, h)?.side === this.side).length;
    if (u.type === 'mine') {
      // 前線の味方の隣に置くと、ZOC の壁と防御支援になる
      const guard = distance(n, this.home) <= 1 && gap <= 6 ? 2 : 0;
      return (gap >= 1 && gap <= 3 ? 2 : 0) + guard + allies * 0.5 - 1.5;
    }
    const inSight = ground.filter((e) => inRange(u, e, n)).length;
    return inSight === 0 ? 0 : Math.min(4, inSight) * 2 + (gap >= 3 ? 1 : -2) - this.danger(u, n) * this.w.caution - Math.min(3, ground.length);
  }

  /** 積荷を運ぶ部隊を h に置いたときの、いちばんよい使い方。 */
  protected delivery(t: Unit, cargo: Unit, h: Hex): { score: number; drop: Hex | null } {
    const { s } = this;
    const risk = this.w.caution * (this.danger(t, h) * 1.5);
    let best: { score: number; drop: Hex | null } = {
      score: -this.w.progress * (this.turnsLeft(cargo, h, t) + 1) - risk, drop: null,
    };
    if (factoryAt(s, h)) return best;
    const empty = without(s, t.id);
    for (const n of unloadHexes(empty, { ...t, pos: h })) {
      let score: number;
      if (isFixed(cargo)) {
        if (factoryAt(s, n)) continue;
        const value = this.deployment(cargo, n);
        if (value <= 0) continue;
        score = value + 5;
      } else {
        score = this.standing(cargo, n) + 0.5;
      }
      if (score - risk > best.score) best = { score: score - risk, drop: n };
    }
    return best;
  }

  /** u が h にいる味方の輸送部隊に乗ることの点数。 */
  protected boarding(u: Unit, transport: Unit): number {
    if (isFixed(u)) return 0;
    return -this.w.progress * (this.turnsLeft(u, transport.pos, transport) + 1.2) - this.w.caution * this.danger(transport, transport.pos);
  }

  protected bestMove(): Action[] | null {
    // 目的地に近い部隊から動かし、後ろの部隊に場所を空ける
    const queue = this.mine
      .filter((u) => !isFixed(u) && u.id !== this.pinned && (this.ready(u) || unloadHexes(this.s, u).length > 0))
      .map((u) => ({ u, left: this.turnsLeft(u, u.pos) + (defOf(u).carries ? 50 : 0) }))
      .sort((a, b) => a.left - b.left || a.u.id - b.u.id);
    for (const { u } of queue) {
      const actions = u.cargo ? this.carry(u, u.cargo) : this.walk(u);
      if (actions) return actions;
    }
    return null;
  }

  protected walk(u: Unit): Action[] | null {
    let best = this.standing(u, u.pos) + 0.25;
    let to: Hex | null = null;
    for (const { hex } of this.reach(u).values()) {
      const other = unitAt(this.s, hex);
      if (factoryAt(this.s, hex) && u.count > 6) continue;
      if (!canCapture(u) && sameHex(hex, this.enemyCamp)) continue;
      const score = other ? this.boarding(u, other) : this.standing(u, hex);
      if (score > best) { best = score; to = hex; }
    }
    return to && [{ type: 'move', unit: u.id, to }];
  }

  protected carry(t: Unit, cargo: Unit): Action[] | null {
    const stay = this.delivery(t, cargo, t.pos);
    let best = { score: stay.score + 0.25, actions: stay.drop ? [{ type: 'unload', unit: t.id, to: stay.drop } as Action] : null };
    if (!this.ready(t)) return best.actions;
    for (const { hex } of this.reach(t).values()) {
      if (factoryAt(this.s, hex) || sameHex(hex, this.enemyCamp) || unitAt(this.s, hex)) continue;
      const d = this.delivery(t, cargo, hex);
      if (d.score <= best.score) continue;
      const move: Action = { type: 'move', unit: t.id, to: hex };
      best = { score: d.score, actions: d.drop ? [move, { type: 'unload', unit: t.id, to: d.drop }] : [move] };
    }
    return best.actions;
  }

  // ---- 工場 ----

  protected bestLaunch(): Action[] | null {
    const queue = this.garrison.filter((u) => this.ready(u)).sort((a, b) => WORTH[b.type] - WORTH[a.type] || a.id - b.id);
    for (const u of queue) {
      // 工場にこもっていても勝てないので、多少危なくても外へ出す
      let best = isFixed(u) ? 0 : this.standing(u, u.pos) - 6;
      let to: Hex | null = null;
      for (const { hex } of this.reach(u).values()) {
        const transport = unitAt(this.s, hex);
        let score: number;
        if (transport) {
          score = isFixed(u) ? 20 : this.boarding(u, transport);
        } else if (isFixed(u)) {
          // 基本は輸送部隊で運ぶ。運び手がいないか、敵が目の前なら工場の隣に直接置く
          const close = this.foes.some((e) => distance(e.pos, u.pos) <= (u.type === 'mine' ? 3 : 5));
          const carrier = this.mine.some((x) => defOf(x).carries) || this.garrison.some((x) => defOf(x).carries);
          score = close || !carrier ? this.deployment(u, hex) : 0;
        } else {
          score = this.standing(u, hex);
        }
        if (score > best) { best = score; to = hex; }
      }
      if (to) return [{ type: 'move', unit: u.id, to }];
    }
    return null;
  }
}

/** center から w の射程に入るヘックス。マップ外も含む。 */
export function hexesInRange(center: Hex, w: Weapon): Hex[] {
  const [min, max] = w.range;
  if (max === 1) return neighbors(center);
  const out: Hex[] = [];
  for (let c = center.c - max; c <= center.c + max; c++) {
    for (let r = center.r - max; r <= center.r + max; r++) {
      const d = distance(center, { c, r });
      if (d >= min && d <= max) out.push({ c, r });
    }
  }
  return out;
}

export const without = (s: GameState, id: number): GameState => ({ ...s, units: s.units.filter((u) => u.id !== id) });
