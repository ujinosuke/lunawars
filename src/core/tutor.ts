import { LESSONS, type Tip } from '../data/lessons';
import type { Side } from '../data/units';
import { attackTargets, canAttack, matchup, resolve, type Matchup } from './combat';
import { apply, type GameEvent } from './game';
import type { Hex } from './hex';
import { canMove, reachable } from './movement';
import { defOf, type Factory, type GameState, type Unit } from './state';

/** 戦いごとの、説明の進み具合。途中の戦いと一緒に保存する。 */
export interface TutorState {
  readonly on: boolean;
  /** もう見せた説明の id。 */
  readonly seen: readonly string[];
}

/** 説明を選ぶために見る、今の画面のようす。 */
export interface Look {
  readonly state: GameState;
  /** 説明を受ける軍。 */
  readonly side: Side;
  /** 選んでいる部隊。移動後の「攻撃・待機」を尋ねている部隊も含む。 */
  readonly picked: Unit | null;
  /** 部隊の小窓（攻撃・待機など）を開いているか。 */
  readonly asking: boolean;
  /** 攻撃の予想を見ているとき。 */
  readonly forecast: { readonly target: Unit; readonly matchup: Matchup } | null;
  /** 中を見ている工場。 */
  readonly factory: Factory | null;
  /** まだ何かできる部隊の数。 */
  readonly ready: number;
}

export interface Shown {
  readonly tip: Tip;
  readonly lines: readonly string[];
  /** 地図の上で光らせる場所。 */
  readonly at: readonly Hex[];
  /** 手順どおりに選んでもらう説明なら、光っている場所だけを選べる。 */
  readonly strict: boolean;
}

export const hasLessons = (map: string): boolean => Object.hasOwn(LESSONS, map);

/** 今見せる説明。まだ見せていないもののうち、場面に合う最初の1つ。 */
export function currentTip(map: string, tutor: TutorState | null, look: Look): Shown | null {
  if (!tutor?.on || !hasLessons(map)) return null;
  for (const tip of LESSONS[map]) {
    if (tutor.seen.includes(tip.id)) continue;
    const page = tip.show(look);
    if (page) return { tip, lines: page.lines, at: page.at ?? [], strict: page.strict ?? false };
  }
  return null;
}

/**
 * 操作のあとの進み具合。done のある説明は、その操作をしたら見せたことにする。
 * ない説明は、見せている間に何か操作をしたら終わりにする。
 */
export function learn(map: string, tutor: TutorState, shown: Tip | null, events: readonly GameEvent[], before: GameState): TutorState {
  if (!tutor.on || !hasLessons(map)) return tutor;
  const fresh = LESSONS[map].filter((tip) => !tutor.seen.includes(tip.id)
    && (tip.done ? events.some((e) => tip.done!(e, before)) : tip.id === shown?.id));
  return fresh.length > 0 ? { ...tutor, seen: [...tutor.seen, ...fresh.map((t) => t.id)] } : tutor;
}

export interface Plan {
  readonly unit: Unit;
  /** 攻撃する場所。今いる場所からなら unit.pos。 */
  readonly from: Hex;
  readonly target: Unit;
}

/** 平均の損害で見て、いちばん得な攻撃。得なものがなければ null。移動しただけの部隊がいれば、その続きだけを考える。 */
export function bestAttack(s: GameState): Plan | null {
  const mine = s.units.filter((u) => u.side === s.side && !u.finished && !u.attacked);
  const midway = mine.filter((u) => u.moved && attackTargets(s, u).length > 0);
  let best: Plan | null = null;
  let top = 0;
  const weigh = (at: GameState, unit: Unit, from: Hex): void => {
    const u = at.units.find((x) => x.id === unit.id);
    if (!u) return;
    for (const target of at.units) {
      if (!canAttack(at, u, target)) continue;
      const [left, foe] = resolve(matchup(at, u, target), u, target, 10, 10);
      const gain = (target.count - foe) - (u.count - left);
      if (gain > top) { top = gain; best = { unit, from, target }; }
    }
  };
  for (const unit of midway.length > 0 ? midway : mine) {
    if (defOf(unit).canCapture) continue;
    weigh(s, unit, unit.pos);
    if (!canMove(s, unit)) continue;
    for (const { hex } of reachable(s, unit).values()) weigh(apply(s, { type: 'move', unit: unit.id, to: hex }).state, unit, hex);
  }
  return best;
}
