import type { MapDef } from './maps';
import type { TerrainId } from './terrain';
import type { Side, UnitTypeId } from './units';

/** 物語の話し手。絵は ui/story.ts にある。 */
export const CAST = {
  minato: { name: 'ミナト', role: '通信係' },
  gen: { name: 'ゲン', role: '整備長' },
  law: { name: 'ロウ', role: 'テラ社 占領司令' },
} as const;
export type CastId = keyof typeof CAST;

export interface StoryPage {
  /** 話し手。なければ地の文。 */
  who?: CastId;
  lines: readonly string[];
  /** 背景の地形。 */
  place: TerrainId;
  /** 背景に立つ部隊。 */
  show?: readonly (readonly [UnitTypeId, Side])[];
}

/** 1人用で順に進む面。プレイヤーは side 0、敵AIは side 1。 */
export interface Stage {
  map: MapDef;
  /** 戦う前の物語。 */
  before: readonly StoryPage[];
  /** 勝ったあとの物語。 */
  after: readonly StoryPage[];
  /** 「作戦」で読み返せる、面の要点。 */
  plan: readonly string[];
}

type Placement = readonly [type: UnitTypeId, c: number, r: number, cargo?: UnitTypeId];
const army = (side: Side, list: readonly Placement[]): MapDef['units'] =>
  list.map(([type, c, r, cargo]) => ({ side, type, c, r, cargo }));

const MINE_GATE: MapDef = {
  id: 'stage01',
  name: '三番坑道',
  rows: [
    'MMMwhw.hMMwMMMM',
    'MMw..h...wMhwMM',
    'Mh..h..wM..h..M',
    'w..====h.===.wM',
    'M.==.h===h.=.hM',
    'MA=.h..w.h.==BM',
    'Mh==..hw..==..M',
    'Mw.==.h..==.hwM',
    'MMw.=====h.hwMM',
    'MMMwhw.hwwMMMMM',
  ],
  units: [
    ...army(0, [['infantry', 2, 4], ['infantry', 2, 6], ['tank', 3, 4], ['tank', 4, 5], ['tank', 3, 7]]),
    ...army(1, [['infantry', 12, 5], ['infantry', 11, 6], ['tank', 11, 3], ['tank', 10, 7]]),
  ],
};

const ASH_RIDGE: MapDef = {
  id: 'stage02',
  name: '灰の尾根',
  rows: [
    'Mwh..h.MMMMw.h..wM',
    'h..w...hMMMh..h..w',
    '..h..===MMMh...h..',
    '.h.===.=========h.',
    'w..=.hwMMMwh...==.',
    '.A==.h.MhMM.h.h.=w',
    '.h.=.w.whwMh...=B.',
    'w..==.hMMMMw.h.==.',
    '.h..==.hMMh..===h.',
    '..w..=========.h..',
    'h..h.w..h..h..w..h',
    'Mwh..h.w..h.w.h.wM',
  ],
  units: [
    ...army(0, [
      ['infantry', 3, 6], ['infantry', 2, 7], ['heavyInfantry', 4, 6],
      ['tank', 4, 3], ['tank', 3, 4], ['tank', 4, 8], ['tank', 3, 7], ['lightTank', 2, 4], ['heavy', 3, 5],
    ]),
    ...army(1, [
      ['infantry', 14, 6], ['infantry', 15, 5], ['infantry', 15, 7],
      ['tank', 13, 3], ['tank', 14, 4], ['lightTank', 12, 2], ['lightTank', 14, 8], ['heavy', 14, 7],
    ]),
  ],
};

const GUN_VALLEY: MapDef = {
  id: 'stage03',
  name: '砲声の谷',
  rows: [
    'MMwh..h.wMvMw.h..hwMMM',
    'Mw..h....hvh...w...hwM',
    'h..h..w..vv..h..h.w..h',
    '..w.=====#v==b==.h..w.',
    '.h.==.h..v#===..=..h..',
    'w..=.w.h.vv.h.h.==w..M',
    '.A==..h.wvvw..w..==B..',
    '.h.=.h..hvv..h.w.==.h.',
    'w..==..w.##===h.==.h.w',
    '.h..======vv.=====.w..',
    'M.w..h..h.vvh..h..h..M',
    'Mw..h.w..Mv.w.h..w.hwM',
    'MMwh..h.wMvMw..h.wwMMM',
  ],
  units: [
    ...army(0, [
      ['infantry', 3, 6], ['infantry', 4, 5], ['infantry', 4, 8], ['bike', 2, 6],
      ['tank', 5, 3], ['tank', 4, 4], ['tank', 5, 9], ['tank', 4, 9], ['heavy', 3, 5],
      ['tank', 5, 8], ['buggy', 3, 7], ['artillery', 3, 8],
    ]),
    ...army(1, [
      ['infantry', 17, 6], ['infantry', 14, 4], ['infantry', 17, 8],
      ['tank', 15, 3], ['tank', 14, 9], ['tank', 16, 5], ['heavy', 15, 9],
      ['artillery', 14, 5], ['artillery', 15, 8],
    ]),
  ],
  stock: [{ c: 13, r: 3, units: ['tank', 'lightTank'] }],
};

const SLEEPING_YARD: MapDef = {
  id: 'stage04',
  name: '眠る操車場',
  rows: [
    'MMwh..h..wMMMw..h..hwMMMwh',
    'Mw..h...h..MMh.w..h..wMw.h',
    'h..h..===F==.=====.h..h...',
    '.w...==..h.===..w.==b.w.h.',
    '..h.==.w.h..h=.h...==.h..w',
    'h..==..hvv...==.h...==.w..',
    '..==.h..wvvh..==vv.h.===..',
    '.A=..w.h..v=F==.wvvh...=B.',
    '.==h...===#====..hvv.w.==.',
    '..=.==a=.vv..h=..h..v===.h',
    'w.===.=.h.vv...==.h.##=..w',
    '.h..h.==....w.h.==.==.h..h',
    '...w.h.====.h..===F==..h..',
    'h.w.h..w.h=====..h..h.w..M',
    'hwMMMwh..h..wMMMw..h..hwMM',
  ],
  units: [
    ...army(0, [
      ['infantry', 5, 4], ['infantry', 4, 6], ['infantry', 7, 10], ['bike', 3, 6], ['truck', 5, 9, 'heavyInfantry'],
      ['tank', 6, 4], ['tank', 5, 6], ['tank', 6, 8], ['tank', 7, 11], ['tank', 7, 5], ['heavy', 5, 8],
      ['buggy', 4, 4], ['artillery', 4, 8], ['antiAir', 4, 7], ['antiAir', 6, 10], ['interceptor', 2, 8],
    ]),
    ...army(1, [
      ['infantry', 20, 4], ['infantry', 21, 6], ['infantry', 19, 11], ['infantry', 22, 6], ['truck', 21, 10, 'heavyInfantry'],
      ['tank', 18, 3], ['tank', 19, 4], ['tank', 20, 7], ['tank', 20, 11], ['heavy', 20, 8],
      ['buggy', 21, 5], ['artillery', 21, 8], ['artillery', 21, 7], ['antiAir', 22, 8], ['attacker', 23, 9], ['attacker', 23, 5],
      ['mine', 22, 7], ['mine', 23, 8],
    ]),
  ],
  stock: [
    { c: 6, r: 9, units: ['lightTank'] },
    { c: 20, r: 3, units: ['lightTank', 'armored'] },
    { c: 9, r: 2, units: ['rocketBuggy', 'fastTank'] },
    { c: 12, r: 7, units: ['fortress', 'assault'] },
    { c: 18, r: 12, units: ['longArtillery', 'samCar', 'cannon'] },
  ],
};

export const STAGES: readonly Stage[] = [
  {
    map: MINE_GATE,
    before: [
      { place: 'plain', lines: ['西暦2189年。月の採掘都市ルナリアは、', '地球の燃料の半分を掘り出していた。'] },
      { place: 'factory', show: [['tank', 1], ['infantry', 1], ['tank', 1]], lines: ['ある朝、テラ社の軍が街に降りた。', '「事故の防止と、資産の保護のため」。', '作業員は、街から締め出された。'] },
      { place: 'mountain', who: 'minato', lines: ['こちら三番坑道、ミナトです。', '班長、聞こえますか。坑道にいた', '班だけが、まだ捕まっていません。'] },
      { place: 'mountain', who: 'gen', show: [['tank', 0], ['infantry', 0], ['tank', 0]], lines: ['ドーザーに発破用の砲を載せた。', '見てくれは悪いが、ちゃんと走る。', 'ゲンさんの仕事に外れはないぜ。'] },
      { place: 'mountain', who: 'minato', lines: ['出口の見張りは、まだ少数です。', '司令塔に歩兵を入れれば勝てます。', '班長、指揮をお願いします。'] },
    ],
    after: [
      { place: 'camp', who: 'minato', show: [['infantry', 0], ['tank', 0]], lines: ['見張りの司令塔、取り返しました！', '無線がつながります。ほかの坑道にも', '仲間が残っています！'] },
      { place: 'camp', who: 'law', lines: ['……坑道で作業員が暴れている？', '警備の者に片づけさせろ。', '私を起こすほどの話ではない。'] },
    ],
    plan: ['司令塔に歩兵を入れれば勝ち', '戦車を前に出し、歩兵は後ろから続ける', '1台ずつでなく、2台以上で同じ敵を狙う'],
  },
  {
    map: ASH_RIDGE,
    before: [
      { place: 'waste', who: 'minato', lines: ['街へ戻るには、灰の尾根を越えます。', '掘りかすを100年積み上げた山で、', '車両が通れる道は北と南だけです。'] },
      { place: 'mountain', who: 'gen', show: [['heavyInfantry', 0], ['heavy', 0]], lines: ['岩を砕くクラッシャーも連れていけ。', '足は遅いが、正面の殴り合いなら', 'テラ社の戦車にも負けん。'] },
      { place: 'mountain', who: 'minato', show: [['lightTank', 1], ['tank', 1], ['heavy', 1]], lines: ['数は向こうが上です。', '狭い道で待ち、挟みうちにしましょう。', '歩兵なら、真ん中の山も越えられます。'] },
    ],
    after: [
      { place: 'waste', who: 'gen', show: [['tank', 0], ['heavy', 0], ['infantry', 0]], lines: ['見ろ、街の灯だ。', 'ちゃんと、ついてるじゃないか。'] },
      { place: 'camp', who: 'law', lines: ['尾根の部隊が敗れただと？', '……相手は、ただの作業員ではないな。', '谷に砲を並べろ。一歩も通すな。'] },
    ],
    plan: ['車両が通れる道は北と南の2本', '歩兵は中央の山も越えられる', '敵を両側から挟む「包囲」が効く'],
  },
  {
    map: GUN_VALLEY,
    before: [
      { place: 'valley', who: 'minato', show: [['artillery', 1], ['artillery', 1]], lines: ['谷の向こうに、敵の自走砲がいます。', '4マス先まで撃ってきますが、', '隣に入れば、撃つことができません。'] },
      { place: 'factory', who: 'gen', lines: ['北の橋の先にあるのは、', '昔おれが働いていた工場だ。', '中の戦車ごと、返してもらおう。'] },
      { place: 'bridge', who: 'minato', show: [['bike', 0], ['buggy', 0], ['artillery', 0]], lines: ['こちらにも自走砲と、', '足の速いトロッコとハヤウマがいます。', '橋の上で止まらないでください。'] },
    ],
    after: [
      { place: 'factory', who: 'gen', show: [['artillery', 0], ['buggy', 0]], lines: ['ただいま、だ。', '機械は油をさせば、また動く。', '人間も似たようなもんさ。'] },
      { place: 'camp', who: 'law', lines: ['面白い。掘るだけの連中かと思えば。', '航空隊を出せ。操車場の工場は、', '先にこちらが押さえる。'] },
    ],
    plan: ['自走砲の射程は2から4。隣の敵は撃てない', '敵の工場を歩兵で占領すると、中の部隊も得る', '傷ついた部隊は、自軍の工場で回復する'],
  },
  {
    map: SLEEPING_YARD,
    before: [
      { place: 'factory', who: 'minato', lines: ['中央操車場です。占領の日から、', '工場が3つ、眠ったままです。', '中には、動かせる車両があります。'] },
      { place: 'factory', who: 'gen', show: [['fortress', 0]], lines: ['真ん中の工場にはマザーロードがいる。', '月でいちばんでかい採掘機だ。', 'あれを先に取られたら、手に負えんぞ。'] },
      { place: 'plain', who: 'minato', show: [['attacker', 1], ['antiAir', 0], ['interceptor', 0]], lines: ['敵は攻撃機を飛ばしてきます。', 'カザミドリを前の部隊に付けて、', 'ツバメで迎え撃ってください。'] },
    ],
    after: [
      { place: 'factory', who: 'minato', show: [['fortress', 0], ['tank', 0], ['truck', 0]], lines: ['操車場、取り返しました。', '列車が動きます。これで、', '月のどこへでも仲間を送れます！'] },
      { place: 'camp', who: 'law', lines: ['認めよう。これはもう事故ではない。', '戦争だ。', '……地球に、本隊を要請する。'] },
      { place: 'plain', show: [['infantry', 0]], lines: ['作業員たちは、自分たちを', '「月面解放軍」と呼びはじめた。', '街までは、まだ遠い。'] },
    ],
    plan: ['中立の工場は、先に歩兵を入れた側のもの', '中央の工場に、要塞戦車が眠っている', '敵の攻撃機には、対空戦車と制空機で備える'],
  },
];
