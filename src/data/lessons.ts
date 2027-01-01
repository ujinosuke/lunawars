import type { GameEvent } from '../core/game';
import { distance, sameHex, type Hex } from '../core/hex';
import { inEnemyZoc, reachable } from '../core/movement';
import { defOf, type GameState, type Unit } from '../core/state';
import { bestAttack, type Look } from '../core/tutor';
import type { UnitTypeId } from './units';

export interface Page {
  /** 2行まで。 */
  readonly lines: readonly string[];
  readonly at?: readonly Hex[];
  readonly strict?: boolean;
}

/** 場面に合わせて出す短い説明。 */
export interface Tip {
  /** 保存に使うので、公開したあとは変えない。 */
  readonly id: string;
  /** 今の場面に合えば中身を、合わなければ null を返す。 */
  readonly show: (look: Look) => Page | null;
  /** この操作をしたら、見せたことにする。なければ、見せている間の次の操作で終わる。 */
  readonly done?: (e: GameEvent, before: GameState) => boolean;
}

const idle = (l: Look): boolean => !l.picked && !l.forecast && !l.factory;
const holds = (l: Look, ...types: UnitTypeId[]): boolean => l.picked !== null && !l.forecast && types.includes(l.picked.type);
/** 自軍か中立の工場の中を見ているときも含む。 */
const meets = (l: Look, ...types: UnitTypeId[]): boolean =>
  holds(l, ...types) || (l.factory !== null && (l.factory.owner ?? l.side) === l.side && l.factory.units.some((u) => types.includes(u.type)));
const isVehicle = (u: Unit | null): boolean => u !== null && defOf(u).moveClass === 'vehicle';
const canTake = (l: Look): boolean => l.picked !== null && !l.forecast && defOf(l.picked).canCapture === true;
const foes = (l: Look): readonly Unit[] => l.state.units.filter((u) => u.side !== l.side);
/** 選んでいる部隊が、移動して敵の隣に行けるか。 */
const nearsFoe = (l: Look): boolean => l.picked !== null && !l.asking && !l.forecast && !l.picked.attacked
  && [...reachable(l.state, l.picked).values()].some((r) => inEnemyZoc(l.state, r.hex, l.side));
const battle = (e: GameEvent): boolean => e.type === 'battle';

/** 選んだ部隊を見せているときだけ出す、決まった文の説明。 */
const about = (id: string, when: (l: Look) => boolean, lines: readonly string[], at?: (l: Look) => readonly Hex[]): Tip =>
  ({ id, show: (l) => (when(l) ? { lines, at: at?.(l) } : null) });

const FIRST_MOVE = { from: { c: 4, r: 5 }, to: { c: 5, r: 4 } } as const;

/** 面（MapDef の id）ごとの説明。上にあるものほど先に出す。 */
export const LESSONS: Readonly<Record<string, readonly Tip[]>> = {
  stage01: [
    {
      id: 'first-move',
      show: (l) => {
        const u = l.state.units.find((x) => sameHex(x.pos, FIRST_MOVE.from));
        if (l.state.turn > 1 || !u || u.side !== l.side || u.finished || l.factory) return null;
        return l.picked?.id === u.id
          ? { lines: ['青い所が、この部隊の行ける範囲。', '光っている丘を選んで、動かしてみよう'], at: [FIRST_MOVE.to], strict: true }
          : { lines: ['部隊を1つずつ動かして戦う。', 'まず、光っている戦車を選ぼう'], at: [FIRST_MOVE.from], strict: true };
      },
      done: (e) => e.type === 'moved',
    },
    {
      id: 'end-turn',
      show: (l) => (idle(l) && l.ready === 0 ? { lines: ['全部隊の行動が終わった。右上の', '「メニュー」から「ターン終了」を選ぼう'] } : null),
      done: (e) => e.type === 'phase',
    },
    about('others', (l) => l.state.turn === 1 && idle(l), ['ほかの部隊も動かそう。戦車を前、歩兵を', '後ろに。「戻す」で動かす前に戻せる']),
    {
      id: 'forecast',
      show: (l) => (l.forecast ? { lines: ['両軍が、およそ何機残るかの予想。', '敵を多く減らせるなら「攻撃する」'] } : null),
      done: battle,
    },
    {
      id: 'first-attack',
      show: (l) => {
        const plan = l.factory || l.forecast ? null : bestAttack(l.state);
        if (!plan) return null;
        const { unit, from, target } = plan;
        if (l.asking) return l.picked?.id === unit.id ? { lines: ['敵の隣に着いた。「攻撃」を選ぼう'], at: [target.pos] } : null;
        if (l.picked?.id !== unit.id) return { lines: ['敵に手が届く。光っている戦車を選ぼう'], at: [unit.pos], strict: true };
        return sameHex(from, unit.pos)
          ? { lines: ['赤い印の敵は、ここから攻撃できる。', '光っている敵を選ぼう'], at: [target.pos], strict: true }
          : { lines: ['敵の隣まで動けば攻撃できる。', '光っている場所へ動かそう'], at: [from], strict: true };
      },
      done: battle,
    },
    about('camp', (l) => canTake(l) || (l.state.turn >= 3 && idle(l)),
      ['歩兵が敵の司令塔に入れば勝ち。', '東にある、緑の旗の建物を目指そう'], (l) => [l.state.camps[1 - l.side]]),
    about('zoc', nearsFoe, ['敵の隣に入ると、そこで必ず止まる。', '敵も同じ。戦車を並べると歩兵を守れる']),
  ],
  stage02: [
    {
      id: 'support',
      show: (l) => (!l.forecast ? null : {
        lines: l.forecast.matchup.surrounded ? ['「包囲」できている。', '敵の攻撃と防御は、半分になる']
          : l.forecast.matchup.attacker.support > 0 ? ['敵の隣に味方がいるので「攻撃支援」が', '付き、攻撃力が上がっている']
            : ['先に別の味方を敵の隣へ置くと、', '「攻撃支援」が付いて攻撃力が上がる'],
      }),
    },
    about('surround', nearsFoe, ['敵を両側から挟むと「包囲」になる。', '敵の攻撃と防御が半分になる']),
    about('heavy-infantry', (l) => holds(l, 'heavyInfantry'), ['重歩兵は歩兵より強いが、足が遅い。', '司令塔や工場の占領もできる']),
    about('climb', canTake, ['歩兵は山脈も越えられる。', '車両は、山脈には入れない']),
    about('terrain', (l) => isVehicle(l.picked) && !l.forecast, ['丘や荒地にいると、防御が上がる。', 'その場所の防御は、画面の右下に出る']),
  ],
  stage03: [
    {
      id: 'deploy',
      show: (l) => {
        const own = l.state.factories.filter((f) => f.owner === l.side && f.units.some((u) => !u.finished));
        return own.length > 0 && !l.forecast && !l.picked
          ? { lines: ['占領した工場の部隊は、すぐに出せる。', '工場を選び、部隊と、隣の場所を選ぼう'], at: own.map((f) => f.pos) } : null;
      },
      done: (e, before) => e.type === 'moved' && before.factories.some((f) => sameHex(f.pos, e.path[0])),
    },
    about('hit-and-run', (l) => holds(l, 'buggy') && l.picked!.attacked, ['攻撃したあとも、残りの移動力で動ける。', '敵から離しておこう']),
    about('buggy', (l) => holds(l, 'buggy'), ['バギーは、攻撃したあとも動ける。', '近づいて撃ち、そのまま下がろう']),
    about('artillery', (l) => holds(l, 'artillery'), ['自走砲は、動かずに2〜4マス先を撃つ。', '反撃されないが、隣の敵は撃てない']),
    about('capture', canTake, ['工場に歩兵が入ると、占領できる。', '中にいる部隊も、味方になる'],
      (l) => l.state.factories.filter((f) => f.owner !== l.side).map((f) => f.pos)),
    about('bridge', (l) => isVehicle(l.picked) && !l.forecast, ['車両が谷を渡れるのは、橋だけ。', '自走砲で敵を減らしてから渡ろう']),
  ],
  stage04: [
    about('mine', (l) => l.forecast?.target.type === 'mine' || (nearsFoe(l) && foes(l).some((m) => m.type === 'mine' && distance(m.pos, l.picked!.pos) <= defOf(l.picked!).move + 1)),
      ['地雷は攻撃してこないが、とても硬い。', '隣に入ると止まる。包囲して壊そう'], (l) => foes(l).filter((u) => u.type === 'mine').map((u) => u.pos)),
    about('truck', (l) => holds(l, 'truck') && l.picked!.cargo !== null, ['輸送車に、重歩兵が乗っている。前へ', '運び、隣の道路か平地に降ろそう']),
    about('anti-air', (l) => holds(l, 'antiAir'), ['対空戦車は、航空機に強い。攻撃機に', '備えて、味方のそばに置こう']),
    about('interceptor', (l) => holds(l, 'interceptor'), ['制空機は、航空機だけを攻撃できる。', '谷や山の上も、自由に飛べる']),
    about('repair', (l) => l.picked !== null && !l.forecast && l.picked.count <= 5 && l.state.factories.some((f) => f.owner === l.side),
      ['傷ついた部隊は、自軍の工場に入れると', '全回復する。出せるのは次の番から'], (l) => l.state.factories.filter((f) => f.owner === l.side).map((f) => f.pos)),
    about('neutral', (l) => canTake(l) || (l.state.turn === 1 && idle(l)),
      ['灰色の工場は、先に占領した側のもの。', '黄色い数字は、中にいる部隊の数'], (l) => l.state.factories.filter((f) => f.owner === null).map((f) => f.pos)),
    about('air-raid', (l) => isVehicle(l.picked) && !l.forecast && defOf(l.picked!).air === null, ['戦車は、航空機を攻撃できない。', '対空戦車と制空機で守ろう']),
  ],
  stage05: [
    about('fighter', (l) => meets(l, 'fighter'), ['戦闘機は、空も地上も攻撃できる。', '敵の対空の部隊には気をつけよう']),
    about('fortress', (l) => meets(l, 'fortress'), ['要塞戦車は最も硬いが、移動は2だけ。', '敵が来る道をふさぐのに向く']),
    about('sam', (l) => meets(l, 'samCar'), ['対空ミサイル車は、2〜5マス先の航空機を', '動かずに撃つ。地上の敵は撃てない']),
    about('split', (l) => canTake(l) || (l.state.turn === 1 && idle(l)),
      ['工場は4つ。歩兵とバイク兵を手分けして', '西と南へ送り、敵より先に占領しよう'], (l) => l.state.factories.filter((f) => f.owner === null).map((f) => f.pos)),
    about('exp', (l) => l.picked !== null && !l.forecast && l.picked.exp > 0, ['戦うと★が増え、敵に与える損害が', '大きくなる。工場で回復しても残る']),
  ],
  stage07: [
    about('fixed-load', (l) => holds(l, 'mine', 'cannon'), ['隣に輸送車がいれば、直接積める。', '置くときは慎重に。置くと動かせない']),
    about('fixed', (l) => meets(l, 'mine', 'cannon'), ['地雷と固定砲は、自分では動けない。', '工場の隣に置くか、輸送車で運ぼう']),
  ],
  stage08: [
    about('airlifter', (l) => meets(l, 'airlifter'), ['輸送機は谷や山を越え、戦車も運べる。', '降ろせるのは、隣の道路・橋・平地']),
  ],
};
