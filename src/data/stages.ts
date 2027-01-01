import type { MapDef } from './maps';
import type { TerrainId } from './terrain';
import type { Side, UnitTypeId } from './units';

/** 物語の話し手。絵は ui/story.ts にある。 */
export const CAST = {
  minato: { name: 'ミナト', role: '通信係' },
  gen: { name: 'ゲン', role: '整備長' },
  sena: { name: 'セナ', role: '輸送機乗り' },
  law: { name: 'ロウ', role: 'テラ社 占領司令' },
  vega: { name: 'ヴェガ', role: 'テラ社 本隊司令' },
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
  /** 月の裏側。背景に地球を描かない。 */
  farSide?: boolean;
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
      ['buggy', 21, 5], ['artillery', 21, 8], ['antiAir', 22, 8], ['attacker', 23, 9], ['attacker', 23, 5],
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

const ICE_PIT: MapDef = {
  id: 'stage05',
  name: '氷の採掘場',
  rows: [
    '..M.wMM.MM.wwwhM..M.w.',
    '.w.M..hww...hF==.....w',
    '...ww.....w==..h==...M',
    'h..www...==..h...w==..',
    '.......==.Mw..w....hB.',
    'M.h.hF=..wMww..w...==M',
    'M..==...MMMM...h.==w.h',
    'M.h=....Mww.w..h=.hhh.',
    'Mw=w......Mwh===Fh.h..',
    'hA====.h...==...h....w',
    'hhh..w==.==hh.......ww',
    'M.......Fwh..hwwwMM..M',
    'M.........w..h....Mhh.',
    'MhMMwhMw......MhM.w.MM',
  ],
  units: [
    ...army(0, [
      ['infantry', 3, 8], ['infantry', 3, 10], ['heavyInfantry', 2, 9], ['bike', 2, 8], ['tank', 4, 8],
      ['tank', 4, 10], ['tank', 5, 8], ['heavy', 3, 9], ['buggy', 5, 9], ['buggy', 4, 7],
      ['antiAir', 2, 10],
    ]),
    ...army(1, [
      ['infantry', 18, 3], ['infantry', 18, 6], ['heavyInfantry', 19, 4], ['tank', 17, 4], ['tank', 17, 5],
      ['tank', 18, 5], ['assault', 19, 5], ['buggy', 17, 6], ['artillery', 18, 7], ['antiAir', 19, 3],
      ['heavy', 18, 4], ['artillery', 20, 5],
    ]),
  ],
  stock: [
    { c: 5, r: 5, units: ['lightTank', 'samCar'] },
    { c: 8, r: 11, units: ['heavy', 'antiAir'] },
    { c: 13, r: 1, units: ['fighter', 'armored'] },
    { c: 16, r: 8, units: ['fortress'] },
  ],
};

const MIRROR_PLAIN: MapDef = {
  id: 'stage06',
  name: '鏡の平原',
  rows: [
    '.M........M.M....MM.w....w',
    '..h.hw.h...........h.hw..M',
    '.....w.=Fw..hM...h.h.hh...',
    '...h.==.==...M........h..M',
    'h..==..h..==..h...........',
    'w.=.h....==v==.h.....=..h.',
    'Mh=hh=w==..v..==..h==.==..',
    'MA===.=h....v..h=F=.hh.hBM',
    '.=.....h..h.vv.==....h.w.w',
    'hh==.........v=..........w',
    'M...==w......==.h..h..h..M',
    '....w.==...==...h..h......',
    'M.....h.=F=w.hh.h.....h...',
    '......h..w.hw.w.h........M',
    'M.MwM..w.M.MM...h...ww.M.w',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 6], ['infantry', 4, 8], ['truck', 3, 5, 'infantry'], ['truck', 3, 9, 'heavyInfantry'], ['tank', 5, 6],
      ['tank', 5, 8], ['tank', 5, 7], ['heavy', 4, 7], ['artillery', 3, 7], ['antiAir', 3, 8],
      ['antiAir', 3, 6], ['buggy', 5, 5], ['interceptor', 1, 5], ['interceptor', 1, 9], ['attacker', 0, 8],
    ]),
    ...army(1, [
      ['infantry', 21, 6], ['infantry', 21, 8], ['truck', 22, 9, 'heavyInfantry'], ['tank', 20, 5], ['tank', 20, 9],
      ['tank', 20, 7], ['armored', 21, 7], ['lightTank', 20, 6], ['samCar', 22, 8], ['antiAir', 22, 6],
      ['artillery', 22, 7], ['buggy', 20, 8], ['fighter', 24, 5], ['attacker', 24, 9], ['mine', 23, 6],
      ['mine', 23, 5], ['heavy', 21, 9],
    ]),
  ],
  stock: [
    { c: 8, r: 2, units: ['attacker', 'heavy', 'antiAir'] },
    { c: 9, r: 12, units: ['fastTank', 'rocketBuggy'] },
    { c: 17, r: 7, units: ['longArtillery', 'samCar', 'fortress'] },
  ],
};

const SEALED_VEIN: MapDef = {
  id: 'stage07',
  name: '閉ざされた鉱脈',
  rows: [
    'w..MwwMMwMMwMMwMMMMMMMMw',
    'M.h.w.MMM..wwh...w.w.hwM',
    'ww......M.MMwMww.h.w..wM',
    'Mh.ww...wFMwMMww...w.BhM',
    'M......===hMM.whw=h==.ww',
    'Mhww.==w..==ww.==M=bw..w',
    'Mww.h=wM.wwv===M.MMM=.ww',
    'M...h=wMww..v.w.MwMM=..M',
    'Mw.w=MMMww..vv.MMMMw=hhw',
    'w.hwa=..Mw.M.M.wwwM==w.M',
    'M.h==.==w..MMMMh.==w.whw',
    'MhA....w==MMMww==..hhh.M',
    'M...w.h.w=M=M=F.w.w....w',
    'Mhh.hw.hh.=.=.wh.MM..wwM',
    'MwwMwMMMMMMMMMMwMMMMwMww',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 8], ['infantry', 5, 10], ['bike', 3, 10], ['tank', 5, 9], ['tank', 6, 10],
      ['tank', 5, 7], ['heavy', 6, 9], ['artillery', 4, 10], ['antiAir', 2, 9], ['truck', 2, 8],
      ['truck', 4, 11],
    ]),
    ...army(1, [
      ['infantry', 18, 4], ['heavyInfantry', 18, 5], ['heavyInfantry', 17, 4], ['tank', 16, 5], ['tank', 15, 4],
      ['tank', 16, 6], ['tank', 20, 6], ['lightTank', 15, 5], ['assault', 19, 4], ['heavy', 15, 7],
      ['longArtillery', 20, 4], ['rocketBuggy', 18, 3], ['artillery', 20, 7], ['attacker', 21, 1], ['armored', 14, 6],
      ['tank', 17, 3], ['tank', 18, 10],
    ]),
  ],
  stock: [
    { c: 4, r: 9, units: ['fortress', 'mine', 'mine', 'cannon'] },
    { c: 19, r: 5, units: ['infantry', 'samCar', 'buggy'] },
    { c: 9, r: 3, units: ['attacker', 'fastTank'] },
    { c: 14, r: 12, units: ['armored', 'antiAir'] },
  ],
};

const SPACEPORT: MapDef = {
  id: 'stage08',
  name: '宇宙港ルナリア',
  rows: [
    '.wwMMw..M.vvww.h.Mw..Mwwww..M.',
    'h........w.vhwMww.hhw...hh...M',
    'w..w..h.MM.v..M......w.w.....M',
    'w........wwvh=.=h===.h.....h..',
    '....h......#=w=h=w..====....wM',
    'M....hh..==v..=.hw.h....b=....',
    'M.w....==.wvwh=...w=h=..h=wh.M',
    '.wh..==...v...=h.==v=.==h===.M',
    '.A.==.==..v.h==F=.vhhh.w===.B.',
    '.h=.....==v==..=..v..====.....',
    'h.==hhw=w==.w..=..v==........w',
    '...h=a=.=.==w..=.=#h..w.....hh',
    'M..h........==w==.vw.ww.....hM',
    '..h.....h..h..=...vvMhh.h.....',
    '........w.h...M....vMw..w..h..',
    'Mw...hhw......MM..wvw..hh..h.M',
    'wwh.MM...w.Mh.M..h.v....M.MMh.',
  ],
  units: [
    ...army(0, [
      ['infantry', 5, 7], ['infantry', 6, 9], ['bike', 4, 8], ['airlifter', 2, 7, 'heavyInfantry'], ['tank', 7, 7],
      ['tank', 7, 8], ['tank', 5, 9], ['tank', 6, 6], ['heavy', 6, 8], ['artillery', 5, 8],
      ['antiAir', 4, 9], ['antiAir', 5, 6], ['samCar', 4, 7], ['rocketBuggy', 7, 10], ['interceptor', 2, 10],
      ['attacker', 1, 6],
    ]),
    ...army(1, [
      ['infantry', 24, 8], ['infantry', 23, 10], ['airlifter', 27, 9, 'heavyInfantry'], ['tank', 22, 7], ['tank', 22, 8],
      ['tank', 23, 9], ['tank', 21, 8], ['assault', 22, 6], ['assault', 22, 9], ['lightTank', 22, 10],
      ['heavy', 23, 7], ['artillery', 24, 7], ['longArtillery', 24, 9], ['antiAir', 25, 8], ['samCar', 25, 7],
      ['buggy', 23, 6], ['fighter', 27, 6], ['fighter', 27, 10], ['mine', 27, 8], ['mine', 27, 7],
      ['armored', 21, 9], ['bike', 24, 10],
    ]),
  ],
  stock: [
    { c: 5, r: 11, units: ['interceptor', 'airlifter', 'heavy', 'cannon', 'infantry'] },
    { c: 24, r: 5, units: ['tank', 'attacker', 'cannon', 'infantry'] },
    { c: 15, r: 8, units: ['armored', 'buggy', 'samCar', 'fastTank', 'airlifter'] },
  ],
};

const FAR_SIDE: MapDef = {
  id: 'stage09',
  name: '月の裏側',
  rows: [
    'MMMwMwM.hhhMMvMhwMw.M.ww.hMh',
    'w......w......vw...w..w.w...',
    '.h..wwMh....w.vw.F==h.wh.=hh',
    'wwh.whM..w..h.v===..==h===BM',
    '..........h.whv=h=..h.===h.h',
    'h.h.hww=F=h====hh=h....bhw..',
    'M....hh=h.=......h=.ww=w.w.M',
    'wh..h==...=MMMMw.w=h.==h..w.',
    '..hh=hhw.h=MwMM.w.=h=......w',
    'hw..=.....=wMMw...===...w.w.',
    '...=a.....=wMMM..==F..h.w..w',
    'M==w......====w==h.w...w.w.M',
    'MAwww=.hh==wvv=..w...MMwh..w',
    '.h===h===hF..v..h..whwMw....',
    'M....ww..w..hv..w.hh..M....w',
    'w.h.w..w.MMMwv.M.w.MMMwwwM..',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 8], ['infantry', 5, 12], ['bike', 3, 9], ['tank', 6, 9], ['tank', 6, 11],
      ['tank', 5, 9], ['fastTank', 6, 12], ['heavy', 5, 10], ['assault', 6, 10], ['artillery', 4, 11],
      ['antiAir', 2, 11], ['samCar', 2, 13], ['buggy', 5, 7], ['mine', 1, 10], ['interceptor', 2, 8],
      ['tank', 5, 8],
    ]),
    ...army(1, [
      ['infantry', 22, 7], ['infantry', 23, 3], ['heavyInfantry', 22, 4], ['tank', 21, 5], ['tank', 19, 5],
      ['tank', 21, 7], ['lightTank', 21, 3], ['assault', 20, 7], ['armored', 22, 5], ['longArtillery', 24, 6],
      ['artillery', 24, 4], ['antiAir', 22, 6], ['samCar', 24, 3], ['fighter', 25, 1], ['buggy', 20, 4],
      ['mine', 25, 3],
    ]),
  ],
  stock: [
    { c: 4, r: 10, units: ['truck', 'heavyInfantry', 'interceptor', 'attacker'] },
    { c: 23, r: 5, units: ['truck', 'rocketBuggy', 'interceptor', 'lightTank'] },
    { c: 8, r: 5, units: ['antiAir', 'fastTank', 'samCar'] },
    { c: 10, r: 13, units: ['tank', 'tank', 'lightTank'] },
    { c: 17, r: 2, units: ['artillery', 'buggy', 'samCar'] },
    { c: 19, r: 10, units: ['fighter', 'airlifter'] },
  ],
};

const FIVE_FURNACES: MapDef = {
  id: 'stage10',
  name: '五つの炉',
  rows: [
    '..wM.h.w.Mw.wh.MM..w....M..h',
    'wh.......h.ww===.w..hh.....M',
    'M....w..h====...==......h..M',
    'M.w...w=F..hw...h.=F..hh....',
    'h....==.==...MM..==.==...hwM',
    'w.h.w=.h..==..w==hhwh.==....',
    'w..h=..wh...===.h.....h.b..M',
    'Mhh==hw.Mw..h==.h.....w.==..',
    'MA=...hwww...=F=h.w.M.h..=B.',
    '.=......Mh.==.w=h...M..==.wM',
    'M.=a.h.h.==..h.w==.hw==..w.M',
    'M..w==h.=hh..h....===..h..hM',
    '.w.hhw===h...Mw...h=h.......',
    'wh.w....F=.w.Mhh...=.....w.M',
    '...h.w...w======h==F.....h..',
    'wh.......wh....w=....w.h..ww',
    '...MwwM.w....whww.wMMMMM.MMw',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 6], ['infantry', 4, 11], ['infantry', 5, 8], ['bike', 3, 7], ['heavyInfantry', 5, 9],
      ['tank', 5, 6], ['tank', 6, 9], ['tank', 5, 11], ['tank', 4, 7], ['assault', 6, 8],
      ['artillery', 4, 8], ['antiAir', 4, 9], ['antiAir', 3, 6], ['samCar', 3, 8], ['interceptor', 1, 5],
      ['interceptor', 1, 11],
    ]),
    ...army(1, [
      ['infantry', 23, 5], ['infantry', 23, 11], ['infantry', 22, 8], ['heavyInfantry', 23, 9], ['tank', 21, 7],
      ['tank', 21, 9], ['tank', 22, 11], ['assault', 21, 8], ['assault', 22, 6], ['heavy', 22, 9],
      ['artillery', 23, 8], ['longArtillery', 24, 9], ['antiAir', 24, 7], ['samCar', 24, 10], ['fighter', 26, 5],
      ['attacker', 26, 11], ['mine', 25, 8], ['mine', 25, 7],
    ]),
  ],
  stock: [
    { c: 3, r: 10, units: ['interceptor', 'attacker', 'heavy', 'truck'] },
    { c: 24, r: 6, units: ['fighter', 'samCar', 'truck'] },
    { c: 8, r: 3, units: ['tank', 'antiAir'] },
    { c: 8, r: 13, units: ['assault', 'samCar'] },
    { c: 14, r: 8, units: ['fortress', 'longArtillery', 'armored'] },
    { c: 19, r: 3, units: ['fastTank', 'buggy'] },
    { c: 19, r: 14, units: ['fighter', 'rocketBuggy'] },
  ],
};

const SUNKEN_LINE: MapDef = {
  id: 'stage11',
  name: '沈んだ線路',
  rows: [
    'M.MMMwwwv..Mh.M.hwM..v...MM.hM',
    'Mw......vv...M.w.h...vw.....hM',
    '...h....wv.===wh...w.v.hhwh..h',
    'h..h...h.#=.w=.h...hv..F..h...',
    'Mw...====v...=.v..w.v..===..h.',
    'M.wa=..=.vw..==#..h.vwh=.h==..',
    'ww=wh==w==#=.==v==.hvw.=hhh=.M',
    'hA===..w.vvwFwv..=F=v#====h=B.',
    'M.==..h.wvw..wvv=w..=v..===..M',
    'M...==..hv...hwv=.hh.v.h.wbh.w',
    'w...w=h=vvhh.hw#=...v..w.h.h..',
    'M...hwF.=#..w==M....v.....h...',
    'M....w...v==w=w.Mw.wv..w.w....',
    'h......whv..=......hv..w.h....',
    'w.M.w..wMv..wwh.wwMMv..w.hM.ww',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 7], ['infantry', 5, 9], ['truck', 3, 8, 'infantry'], ['truck', 2, 6, 'heavyInfantry'], ['tank', 6, 7],
      ['tank', 6, 6], ['tank', 5, 7], ['tank', 6, 8], ['buggy', 5, 5], ['heavy', 5, 6],
      ['artillery', 4, 6], ['longArtillery', 4, 8], ['antiAir', 4, 5], ['samCar', 3, 7], ['interceptor', 1, 5],
      ['fighter', 1, 9], ['interceptor', 1, 10],
    ]),
    ...army(1, [
      ['infantry', 25, 7], ['infantry', 24, 9], ['heavyInfantry', 24, 5], ['truck', 26, 5, 'heavyInfantry'], ['tank', 23, 7],
      ['tank', 23, 8], ['tank', 23, 6], ['assault', 24, 7], ['armored', 24, 6], ['fastTank', 24, 4],
      ['artillery', 25, 6], ['longArtillery', 25, 8], ['antiAir', 26, 7], ['samCar', 25, 4], ['rocketBuggy', 24, 10],
      ['fighter', 28, 10], ['mine', 27, 7], ['mine', 27, 6], ['tank', 23, 9],
    ]),
  ],
  stock: [
    { c: 3, r: 5, units: ['airlifter', 'heavy', 'cannon', 'mine', 'attacker'] },
    { c: 26, r: 9, units: ['airlifter', 'cannon', 'tank', 'attacker'] },
    { c: 6, r: 11, units: ['antiAir', 'rocketBuggy'] },
    { c: 12, r: 7, units: ['fastTank', 'armored', 'infantry'] },
    { c: 18, r: 7, units: ['samCar', 'assault', 'artillery'] },
    { c: 23, r: 3, units: ['interceptor', 'lightTank'] },
  ],
};

const THUNDER_SKY: MapDef = {
  id: 'stage12',
  name: '雷鳴の空',
  rows: [
    '..MwM.MwMwMw.===Mww.M..w.h..',
    'M....h...====M.M==..h..w.h..',
    'w...h.h==whh.www.h==hh.w.hB.',
    'w.....w=h.h.wwMw.h.h==whw==.',
    'w.h..==w..w..wM....==.=b=.w.',
    'whwh.Fwh.w....M..==h.h=.....',
    'M...h===w=....ww=wh..h=h...w',
    '....=hhh=M==.v.==hwhw.=hw..M',
    'M...=hhhMwww==F=.hMM..=.h.hh',
    'w...=.hhwhh==hvv==ww.w=w....',
    'M...=..hw==...wv.w=====.w..h',
    '..h.=====.h.hMMwh....=F...hh',
    'M..wa=...h.h.MMMMww==hh.h.ww',
    '.w.==.==..whwMMMw==.h.hhw.h.',
    'hA=h..h.==hhw.M==.w..w.hh.hw',
    '....h..wh.==w==..h.h....w..M',
    '..MMM..w..Mw==MMMwM.wMhMMM.M',
  ],
  units: [
    ...army(0, [
      ['infantry', 5, 10], ['infantry', 6, 13], ['bike', 4, 10], ['tank', 7, 11], ['tank', 7, 12],
      ['tank', 6, 10], ['heavy', 6, 11], ['artillery', 5, 12], ['buggy', 7, 13], ['antiAir', 5, 11],
      ['antiAir', 6, 12], ['samCar', 4, 11], ['samCar', 4, 13], ['interceptor', 2, 12], ['interceptor', 3, 14],
      ['attacker', 1, 12],
    ]),
    ...army(1, [
      ['infantry', 22, 6], ['infantry', 21, 3], ['tank', 20, 5], ['tank', 20, 6], ['tank', 21, 7],
      ['assault', 21, 5], ['armored', 21, 4], ['artillery', 23, 6], ['buggy', 20, 3], ['buggy', 21, 8],
      ['antiAir', 22, 5], ['antiAir', 21, 2], ['samCar', 24, 4], ['fighter', 25, 4], ['fighter', 24, 1],
      ['attacker', 26, 5], ['mine', 24, 2], ['mine', 25, 3], ['tank', 19, 6], ['heavy', 20, 4],
    ]),
  ],
  stock: [
    { c: 4, r: 12, units: ['interceptor', 'attacker', 'samCar', 'heavyInfantry'] },
    { c: 23, r: 4, units: ['fighter', 'heavyInfantry', 'airlifter'] },
    { c: 5, r: 5, units: ['interceptor', 'attacker', 'tank', 'samCar'] },
    { c: 14, r: 8, units: ['fighter', 'fighter', 'fortress', 'antiAir'] },
    { c: 22, r: 11, units: ['attacker', 'heavy', 'samCar'] },
  ],
};

const QUIET_MORNING: MapDef = {
  id: 'stage13',
  name: '静かな朝',
  rows: [
    'w.MMMM.w.M.M..v.ww....M.MM.M',
    '...hh..Mw.wh.vv..hw.ww...h.M',
    'M......wMMwhwv.hh..w....h.hM',
    'ww.h....wh.whv.......w......',
    'Mw...===.....F==.hh..h.....M',
    'w.w=a.wh==.==.w.==w=h==b...M',
    'M.=...h...=F..whww=.=..h=.h.',
    'wh=hw......=.MwM.....h..==..',
    '.A=...w..=h=.www.www..h.hhBw',
    'M.==...==w=.==M=.===.hw.h==M',
    '.h.w===w......=hF..w==.h=..h',
    '...wa.w......w...h.h.h=b=..M',
    '.whww........vv..w.wM......h',
    'ww.h.hh......v.....wMw....wM',
    '..h.h.hw.hhh.v.w.h..w..hh.h.',
    'ww.wwwhwM..M.v.MM..wMM..MwMM',
  ],
  units: [
    ...army(0, [

    ]),
    ...army(1, [

    ]),
  ],
  stock: [
    { c: 4, r: 5, units: ['tank', 'tank', 'assault', 'infantry', 'infantry', 'bike', 'antiAir', 'interceptor', 'attacker'] },
    { c: 4, r: 11, units: ['heavy', 'tank', 'buggy', 'infantry', 'heavyInfantry', 'truck', 'artillery', 'samCar', 'rocketBuggy'] },
    { c: 23, r: 5, units: ['tank', 'tank', 'assault', 'infantry', 'infantry', 'antiAir', 'fighter', 'artillery', 'buggy', 'assault'] },
    { c: 23, r: 11, units: ['armored', 'tank', 'lightTank', 'infantry', 'heavyInfantry', 'samCar', 'attacker', 'rocketBuggy', 'heavy', 'fighter'] },
    { c: 11, r: 6, units: ['fastTank', 'longArtillery'] },
    { c: 16, r: 10, units: ['fastTank', 'longArtillery'] },
    { c: 13, r: 4, units: ['fighter', 'fortress'] },
  ],
};

const IRON_GATE: MapDef = {
  id: 'stage14',
  name: '鉄の門',
  rows: [
    'MMMwhMMMMMMMwwMMMwMwwwwMwMMw.',
    'ww....wwhh.hwwMM.w.wM.......w',
    'M.....hh....wMMMhh.ww...h.h.M',
    'w.h....F==h.MwMM..hh......w.h',
    'M...h==wwh==.h...h.w..h.wb..w',
    'whhh=.w...w.==.w.w...=w===.h.',
    'w.h==h..h.wh..==hwh==w=...==w',
    'wA=..w...MMwh.=w==F=h===whwBM',
    'M=h...whw......==..w=h.h===.M',
    'M.==.w.w.w...==..hww.hwh..w.M',
    'Mh..a=...h.==.Mw..hh.w...h..h',
    '...w..==.==..wMM....hww..hhwM',
    'h.......F..wMMMw..w.ww......M',
    'M..w.hw.....MMMMM...www....hM',
    'MwMwMwwwMM.wMM.MhwMhMwMMM.wwM',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 6], ['infantry', 5, 10], ['heavyInfantry', 4, 8], ['bike', 3, 4], ['fortress', 6, 7],
      ['tank', 6, 6], ['tank', 5, 8], ['tank', 4, 9], ['tank', 5, 5], ['assault', 4, 7],
      ['artillery', 3, 6], ['longArtillery', 3, 8], ['antiAir', 2, 8], ['samCar', 2, 6], ['rocketBuggy', 5, 6],
      ['interceptor', 1, 5], ['attacker', 1, 9], ['tank', 6, 9],
    ]),
    ...army(1, [
      ['infantry', 23, 6], ['infantry', 23, 9], ['heavyInfantry', 22, 8], ['tank', 20, 7], ['tank', 20, 8],
      ['tank', 20, 6], ['assault', 21, 7], ['armored', 21, 5], ['fortress', 23, 7], ['artillery', 22, 6],
      ['antiAir', 23, 8], ['samCar', 24, 6], ['attacker', 26, 5], ['cannon', 21, 4], ['cannon', 21, 8],
      ['mine', 18, 5], ['mine', 17, 8], ['mine', 26, 6], ['mine', 25, 6], ['antiAir', 24, 8],
    ]),
  ],
  stock: [
    { c: 4, r: 10, units: ['interceptor', 'airlifter', 'heavy', 'longArtillery'] },
    { c: 25, r: 4, units: ['tank', 'cannon', 'truck', 'antiAir'] },
    { c: 7, r: 3, units: ['attacker', 'tank', 'antiAir'] },
    { c: 8, r: 12, units: ['rocketBuggy', 'fastTank', 'samCar'] },
    { c: 18, r: 7, units: ['armored', 'buggy', 'artillery'] },
  ],
};

const DAWN_LINE: MapDef = {
  id: 'stage15',
  name: '夜明けの境界',
  rows: [
    '.M..wMhMMhvMM..M..Mv.M...Mh.wM',
    'h.h.h..Mh.v....w.h.v.....h....',
    '..w...wM..v..wh===.v.......wBM',
    'M.....MwM.v...=.w.=#h=.w..w==M',
    '..........vv..=h..v.=w==.b=.ww',
    '.....hw....v.h=whwvvh..h=.....',
    '....h.....wv.w=hh..v..hh=....M',
    'hh.....=F=hv.==hh==#.wh==w....',
    'h.w..==...#==.F==h.v=F=....w.w',
    '.w..=.h=..v...=....v..........',
    'M...===h=#v...=..h.v.w.h.w.w.w',
    'w..=a.hwwv==..=ww.wv..h.....wM',
    'h==.......vv===..w.v.h.......w',
    'hAh..whw..v..w=M...v.h.wM...w.',
    'w.......w.v.whhMh..vh.w.wh.hhM',
    'M.wM..h...vMM.M.w.vwwM.whMwh.M',
  ],
  units: [
    ...army(0, [
      ['infantry', 4, 9], ['infantry', 6, 12], ['bike', 5, 8], ['airlifter', 2, 12, 'heavyInfantry'], ['tank', 6, 10],
      ['tank', 6, 11], ['tank', 7, 10], ['fastTank', 5, 10], ['assault', 7, 9], ['artillery', 5, 11],
      ['antiAir', 4, 10], ['samCar', 3, 11], ['buggy', 6, 9], ['interceptor', 3, 13], ['attacker', 1, 11],
    ]),
    ...army(1, [
      ['infantry', 24, 6], ['infantry', 22, 4], ['heavyInfantry', 23, 5], ['airlifter', 27, 4, 'heavyInfantry'], ['tank', 22, 6],
      ['tank', 22, 5], ['tank', 20, 4], ['assault', 23, 6], ['assault', 22, 7], ['fastTank', 23, 4],
      ['artillery', 24, 5], ['longArtillery', 25, 5], ['antiAir', 24, 4], ['samCar', 26, 4], ['fighter', 27, 5],
      ['fighter', 26, 1], ['mine', 26, 2], ['mine', 27, 3], ['heavy', 23, 7], ['infantry', 25, 6],
      ['fighter', 28, 6],
    ]),
  ],
  stock: [
    { c: 4, r: 11, units: ['airlifter', 'airlifter', 'fortress', 'heavyInfantry', 'cannon', 'rocketBuggy'] },
    { c: 25, r: 4, units: ['airlifter', 'heavy', 'heavyInfantry', 'cannon', 'attacker'] },
    { c: 8, r: 7, units: ['interceptor', 'antiAir', 'tank'] },
    { c: 14, r: 8, units: ['fighter', 'armored', 'samCar', 'longArtillery'] },
    { c: 21, r: 8, units: ['attacker', 'assault', 'antiAir'] },
  ],
};

const LAST_GUN: MapDef = {
  id: 'stage16',
  name: '最後の砲台',
  rows: [
    'MwM..ww.MwMMMwwww..wv...MwM.MMMM',
    'ww......w......hwh.hv....ww.w.ww',
    'M...w....wh....wwwh.v...MM......',
    'h.....h..h..w.wMwMMhv..h..M....w',
    'M...hw.ww=.h.ww.wM..vv...h.....w',
    'M....====.=Fhh.....whv...h..h...',
    'M..hahw.....==......v....=b=.h..',
    'M..==w....w..w==..w..=.==..h=h.h',
    'M.h=.h..ww.w..hh==.==.==...h=...',
    'wA=.......M..hwh.=F=..hw==.w=B.w',
    '..==....w...w..==h..==....===...',
    '...w==.wh.w..==.....v.==.==...hM',
    'M..haw==w=.==.w.....v...==..w...',
    'M.w.....=.=F...hM.hhvv.h...h.h.w',
    'M.hw......h....MMw...v.h.Mh....M',
    'Mh...h.wh....wMMMM..v..w.M.....M',
    '...............wM.w.v...wMM..hhM',
    'wMwwMwM.wMMMMMMww.hMv.wwhw.whMMM',
  ],
  units: [
    ...army(0, [
      ['infantry', 5, 7], ['infantry', 5, 11], ['infantry', 5, 9], ['heavyInfantry', 6, 10], ['bike', 3, 7],
      ['fortress', 7, 9], ['tank', 7, 10], ['tank', 6, 7], ['tank', 6, 12], ['fastTank', 7, 7],
      ['heavy', 6, 9], ['artillery', 5, 8], ['artillery', 5, 10], ['longArtillery', 4, 9], ['antiAir', 4, 8],
      ['antiAir', 4, 10], ['samCar', 3, 9], ['buggy', 5, 5], ['rocketBuggy', 6, 13], ['fighter', 2, 7],
      ['interceptor', 2, 11], ['attacker', 1, 7],
    ]),
    ...army(1, [
      ['infantry', 26, 8], ['infantry', 26, 11], ['infantry', 24, 7], ['heavyInfantry', 25, 9], ['tank', 23, 8],
      ['tank', 23, 10], ['tank', 22, 9], ['tank', 24, 11], ['assault', 24, 9], ['assault', 23, 7],
      ['armored', 24, 8], ['armored', 24, 10], ['heavy', 25, 10], ['artillery', 26, 9], ['longArtillery', 27, 10],
      ['antiAir', 26, 7], ['antiAir', 26, 10], ['samCar', 27, 8], ['buggy', 23, 11], ['fighter', 29, 6],
      ['fighter', 29, 12], ['attacker', 30, 8], ['cannon', 25, 7], ['cannon', 25, 11], ['cannon', 28, 7],
      ['mine', 28, 8], ['mine', 28, 9], ['mine', 28, 10], ['fighter', 30, 7], ['fighter', 30, 11],
      ['heavy', 24, 6], ['attacker', 30, 10],
    ]),
  ],
  stock: [
    { c: 4, r: 6, units: ['interceptor', 'attacker', 'airlifter', 'heavy', 'infantry'] },
    { c: 4, r: 12, units: ['fighter', 'samCar', 'truck', 'heavyInfantry', 'cannon'] },
    { c: 26, r: 6, units: ['fighter', 'attacker', 'fortress', 'armored', 'heavyInfantry'] },
    { c: 11, r: 5, units: ['tank', 'assault', 'antiAir'] },
    { c: 11, r: 13, units: ['fastTank', 'rocketBuggy', 'samCar'] },
    { c: 18, r: 9, units: ['fortress', 'fighter', 'longArtillery'] },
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
  {
    map: ICE_PIT,
    before: [
      { place: 'mountain', who: 'minato', lines: ['列車は南極の氷の採掘場へ着きました。', '月の水は、ほとんどがここの氷です。', 'テラ社も、ここを狙っています。'] },
      { place: 'factory', who: 'gen', show: [['lightTank', 0], ['heavy', 0]], lines: ['岩山のまわりに工場が4つある。', '西と南の2つは、こっちが近い。', '歩兵を手分けして走らせるんだ。'] },
      { place: 'plain', who: 'minato', show: [['fighter', 1], ['fortress', 1]], lines: ['北には戦闘機、東には要塞戦車が', '眠っています。先に取られたときの', '備えも、忘れないでください。'] },
    ],
    after: [
      { place: 'mountain', who: 'gen', show: [['buggy', 0], ['infantry', 0]], lines: ['水があれば、人は粘れる。', '……冷たくて、うまいな。'] },
      { place: 'camp', who: 'law', lines: ['水を取られたか。', 'だが、空はまだ私のものだ。', '鏡の平原で、まとめて焼き払え。'] },
    ],
    plan: ['工場は4つ。近い西と南から、手分けして取る', '北の工場に戦闘機、東の工場に要塞戦車', '対空の部隊は南の工場と西の工場にもいる'],
  },
  {
    map: MIRROR_PLAIN,
    before: [
      { place: 'plain', who: 'minato', lines: ['鏡の平原です。街に電気を送る、', '太陽の鏡が並んでいた場所です。', '身を隠せる所は、ほとんどありません。'] },
      { place: 'plain', who: 'sena', show: [['interceptor', 0], ['attacker', 0], ['interceptor', 0]], lines: ['空のことなら任せて。セナだ。', '荷運びの機体に銃を付けてきた。', 'もう、ただの運び屋じゃないよ。'] },
      { place: 'plain', who: 'sena', show: [['fighter', 1]], lines: ['敵の戦闘機には、ツバメ2機を当てて。', 'クマバチは空中戦が苦手だ。', '戦闘機が落ちるまで下げておいて。'] },
      { place: 'factory', who: 'gen', show: [['truck', 0], ['truck', 0]], lines: ['歩兵はダンプに積んで運べ。', '工場の手前で降ろせば、', '次の番には中へ入れる。'] },
    ],
    after: [
      { place: 'plain', who: 'sena', show: [['interceptor', 0], ['attacker', 0]], lines: ['見た？ 空が、静かになった。', '月の空は、もともとこうなんだ。'] },
      { place: 'camp', who: 'law', lines: ['……地球からの本隊は、まだか。', '時間を稼げ。やつらを鉱脈に誘い込み、', '入口を閉じてしまえ。'] },
    ],
    plan: ['輸送車で歩兵を運ぶ。降ろせるのは次の番から', '制空機2機で挟み、先に敵の戦闘機を落とす', '敵の司令塔は地雷に守られている'],
  },
  {
    map: SEALED_VEIN,
    before: [
      { place: 'mountain', who: 'minato', lines: ['入口が崩されました！', '後ろには戻れません。', '敵は、山の向こうから来ます。'] },
      { place: 'factory', who: 'gen', show: [['fortress', 0]], lines: ['あわてるな。ここは鉱山だぞ。', '工場に、操車場から運んだ', 'マザーロードを入れてある。'] },
      { place: 'mountain', who: 'gen', show: [['mine', 0], ['cannon', 0], ['mine', 0]], lines: ['地雷のフハツと、固定砲のハシラもだ。', '一度置いたら動かせんから、', 'ダンプで運んで、場所を選んで置け。'] },
      { place: 'mountain', who: 'minato', lines: ['道は北と南の2本です。', '狭い所で食い止めてから、', '押し返しましょう。'] },
    ],
    after: [
      { place: 'mountain', who: 'minato', show: [['fortress', 0], ['tank', 0]], lines: ['抜けました！ 班長、見てください。', 'ルナリアの灯です。', '街が、すぐそこに見えます。'] },
      { place: 'camp', who: 'law', lines: ['もういい。私が出る。', '宇宙港を固めろ。あそこさえ残れば、', '地球の本隊が降りられる。'] },
    ],
    plan: ['工場の要塞戦車は、早めに外へ出す', '地雷と固定砲は輸送車で運び、狭い道に置く', '守りで敵を減らしてから、北か南へ押し出す'],
  },
  {
    map: SPACEPORT,
    before: [
      { place: 'plain', who: 'minato', lines: ['ルナリアの宇宙港です。', 'ここを取り返せば、地球の本隊は', '街のそばに降りられなくなります。'] },
      { place: 'bridge', who: 'sena', show: [['airlifter', 0], ['heavy', 0]], lines: ['谷を越えるなら、クジラに乗せな。', '戦車でも歩兵でも、ひと飛びさ。', '守りは薄いから、前に出しすぎないで。'] },
      { place: 'factory', who: 'gen', show: [['samCar', 0], ['antiAir', 0]], lines: ['真ん中の工場には5部隊いる。', 'ここを取ったほうが勝つ。', 'ホシヨミで、空もにらんでおけ。'] },
      { place: 'camp', who: 'law', show: [['fighter', 1], ['assault', 1], ['fighter', 1]], lines: ['よく来たな、班長とやら。', '君たちの街は、我が社の資産だ。', '返してほしければ、力で示せ。'] },
    ],
    after: [
      { place: 'camp', who: 'minato', show: [['infantry', 0], ['heavyInfantry', 0], ['infantry', 0]], lines: ['宇宙港、取り返しました！', '街の人たちが、手を振っています。', '……ただいま、ルナリア。'] },
      { place: 'camp', who: 'law', lines: ['見事だ。だが、遅かったな。', '空を見ろ。本隊の船は、もう', '月の裏側に降りている。'] },
      { place: 'plain', lines: ['街に灯が戻った夜、', '月の裏側に、いくつもの光が落ちた。', '戦いは、まだ終わらない。'] },
    ],
    plan: ['中央の工場に5部隊。先に取ると有利', '輸送機なら、重い戦車も谷を越えて運べる', '敵の戦闘機は2機。対空の部隊を離さない'],
  },
  {
    map: FAR_SIDE,
    farSide: true,
    before: [
      { place: 'waste', who: 'minato', lines: ['月の裏側に入りました。', 'ここからは、空に地球が見えません。', '街との無線も、もうすぐ切れます。'] },
      { place: 'camp', who: 'vega', show: [['armored', 1], ['fighter', 1], ['armored', 1]], lines: ['テラ社本隊司令、ヴェガである。', 'ロウは解任した。今後は私が指揮する。', '月の掃除は、手早く済ませよう。'] },
      { place: 'factory', who: 'gen', show: [['tank', 0], ['samCar', 0]], lines: ['本隊は装備が違う。正面から当たるな。', '手前の工場が2つ、まだ空いてる。', 'まずは、そこで頭数をそろえるぞ。'] },
    ],
    after: [
      { place: 'plain', who: 'sena', show: [['airlifter', 0], ['infantry', 0]], lines: ['本隊も、落ちるときは落ちるんだね。', '……地球が見えない夜も、悪くない。', '星が、うんと近い。'] },
      { place: 'camp', who: 'vega', lines: ['先遣隊が敗れたか。まあよい。', '燃料炉を押さえろ。火を握る者が、', '月を握るのだ。'] },
    ],
    plan: ['敵は本隊。手前の2つの工場で戦力を増やす', '遠い東の工場に、戦闘機と輸送機がいる', '敵の戦闘機には、制空機と対空の部隊を'],
  },
  {
    map: FIVE_FURNACES,
    farSide: true,
    before: [
      { place: 'factory', who: 'gen', lines: ['見えるか、五つの炉だ。', 'ここで作った燃料が、街の灯も', '地球の灯も、ともしてきた。'] },
      { place: 'factory', who: 'minato', show: [['fortress', 1], ['fighter', 1]], lines: ['炉は全部、工場につながっています。', '中央に要塞戦車、南東に戦闘機。', '全部は守れません。狙いを絞って。'] },
      { place: 'plain', who: 'sena', show: [['interceptor', 0], ['interceptor', 0]], lines: ['敵の歩兵を先に止めるのも手だよ。', '歩兵がいなけりゃ、工場は取れない。', 'ツバメで、敵の空を押さえておく。'] },
    ],
    after: [
      { place: 'factory', who: 'gen', show: [['infantry', 0], ['tank', 0]], lines: ['火は消えてないな。よし。', '炉ってのは、一度消すと', '起こすのに3年かかるんだ。'] },
      { place: 'camp', who: 'vega', lines: ['炉ごと吹き飛ばせばよかったのだ。', '街がどうなろうと、知ったことか。', '……ロウ、何か言いたそうだな。'] },
    ],
    plan: ['工場は5つ。狙いを決めて歩兵を送る', '中央の工場に要塞戦車。敵も狙ってくる', '敵の歩兵を先に倒すと、工場を取られにくい'],
  },
  {
    map: SUNKEN_LINE,
    farSide: true,
    before: [
      { place: 'valley', who: 'minato', lines: ['線路が、谷に落ちています。', '本隊が橋をいくつも壊したんです。', '残った橋を渡るしかありません。'] },
      { place: 'bridge', who: 'gen', show: [['tank', 0], ['artillery', 0]], lines: ['橋の上じゃ、身を隠せんし横にも', '広がれん。先にハッパとオオヅツで', '向こう岸をたたいてから渡れ。'] },
      { place: 'bridge', who: 'sena', show: [['truck', 0], ['airlifter', 0]], lines: ['工場にクジラを1機入れてある。', '谷の向こうへ誰かを降ろせば、', '橋を守る敵を、後ろから挟めるよ。'] },
    ],
    after: [
      { place: 'bridge', who: 'minato', show: [['infantry', 0], ['truck', 0]], lines: ['橋、かけ直せそうです。', 'それと、妙な通信が入りました。', '差出人は……ロウ、とあります。'] },
      { place: 'valley', who: 'law', lines: ['勘違いするな。手を組む気はない。', 'だが、街を焼くという命令には従えん。', '本隊の対空陣地の場所を送る。'] },
    ],
    plan: ['橋の上では広がれない。先に砲で敵を減らす', '輸送機で谷を越え、後ろから挟む', '谷と谷の間の工場が、橋を渡る足がかり'],
  },
  {
    map: THUNDER_SKY,
    farSide: true,
    before: [
      { place: 'mountain', who: 'minato', lines: ['ロウの情報は、本当でした。', 'この山を越えた先が、本隊の', '航空基地です。'] },
      { place: 'mountain', who: 'sena', show: [['fighter', 1], ['samCar', 1], ['fighter', 1]], lines: ['音のない月で、雷が鳴るみたいに', '光るんだってさ、あそこの空は。', '対空ミサイルの射程は2から5だよ。'] },
      { place: 'factory', who: 'gen', show: [['fighter', 0], ['fighter', 0]], lines: ['真ん中の工場に、戦闘機が2機ある。', 'セナ、乗ってみたいって', '顔に書いてあるぞ。'] },
      { place: 'mountain', who: 'sena', lines: ['……ばれた？', '取ってくれたら、あとは任せて。', '山のこっち側は、地上のみんなに頼む。'] },
    ],
    after: [
      { place: 'mountain', who: 'sena', show: [['fighter', 0], ['interceptor', 0], ['fighter', 0]], lines: ['基地の空、もらったよ。', 'これで本隊は、上から撃てない。', 'あとは、地面の上だけだ。'] },
      { place: 'camp', who: 'vega', lines: ['よろしい。遊びは終わりだ。', '地球へ帰る船を、砲台に変えろ。', '狙いは、ルナリアの街だ。'] },
      { place: 'plain', lines: ['月の裏側の山の向こうで、', '大きな砲が、ゆっくりと', '街のほうへ向きはじめた。'] },
    ],
    plan: ['中央の工場に戦闘機が2機。早く取る', '対空ミサイルは隣の敵を撃てない', '山の間は車両が通りにくい。道を選ぶ'],
  },
  {
    map: QUIET_MORNING,
    farSide: true,
    before: [
      { place: 'plain', who: 'minato', lines: ['おはようございます、班長。', '月の長い夜が明けます。', '……敵も味方も、まだ眠っています。'] },
      { place: 'factory', who: 'gen', show: [['tank', 0], ['bike', 0]], lines: ['部隊は全部、2つの工場の中だ。', '1回の番に出せるのは、工場のまわりの', '空いたマスの数まで。順番が大事だぞ。'] },
      { place: 'factory', who: 'sena', show: [['fighter', 0], ['fortress', 0]], lines: ['真ん中の北の工場に、戦闘機と', 'マザーロードがいる。早い者勝ちさ。', '朝いちばんの競走だね。'] },
    ],
    after: [
      { place: 'plain', who: 'minato', show: [['infantry', 0], ['tank', 0]], lines: ['砲台までの道が開けました。', '街に狙いが定まるまで、', 'あと少ししか時間がありません。'] },
      { place: 'camp', who: 'vega', lines: ['鉄の門を閉じろ。', '固定砲を並べ、地雷をまけ。', '作業員ごときに、破れるものか。'] },
    ],
    plan: ['部隊はすべて工場の中。足の速い部隊から出す', '工場から出した部隊は、次の番から動ける', '中央北の工場に、戦闘機と要塞戦車'],
  },
  {
    map: IRON_GATE,
    farSide: true,
    before: [
      { place: 'mountain', who: 'minato', show: [['cannon', 1], ['mine', 1], ['cannon', 1]], lines: ['鉄の門です。固定砲が2門、', '射程は2から6。山にはさまれて、', '回り道はほとんどありません。'] },
      { place: 'mountain', who: 'law', lines: ['聞こえるか、作業員。ロウだ。', '固定砲は、隣に入られると撃てん。', '動くこともできない。そこが弱みだ。'] },
      { place: 'mountain', who: 'gen', show: [['fortress', 0], ['longArtillery', 0]], lines: ['敵に教わるとは、世も末だな。', '……マザーロードを先頭に立てろ。', 'あれなら、砲を浴びても進める。'] },
    ],
    after: [
      { place: 'mountain', who: 'gen', show: [['fortress', 0]], lines: ['門ってのはな、開けるために', 'あるんだ。', '……よくやった、マザーロード。'] },
      { place: 'camp', who: 'vega', lines: ['ロウめ、情報を売ったか。', '構わん。砲はもう組み上がる。', '夜明けの境界で、足を止めろ。'] },
    ],
    plan: ['固定砲の射程は2から6。隣に入れば撃てない', '防御の高い要塞戦車を前に立てる', '手前の2つの工場で、先に数をそろえる'],
  },
  {
    map: DAWN_LINE,
    before: [
      { place: 'valley', who: 'minato', lines: ['夜明けの境界、昼と夜の間です。', '見てください、地平線の上。', '……地球が、また見えました。'] },
      { place: 'bridge', who: 'sena', show: [['airlifter', 0], ['airlifter', 0]], lines: ['谷が2本。工場にクジラが2機、', 'ここにも1機。全部飛ばそう。', '今日がいちばん忙しい日だ。'] },
      { place: 'camp', who: 'law', show: [['fighter', 1], ['airlifter', 1]], lines: ['本隊も輸送機を使ってくる。', '司令塔を空けるな。', '私なら、そこに歩兵を降ろす。'] },
    ],
    after: [
      { place: 'plain', who: 'sena', show: [['airlifter', 0], ['interceptor', 0]], lines: ['みんな、渡れたね。', '誰も置いてこなかった。', '輸送機乗りの、いちばんの自慢だよ。'] },
      { place: 'plain', who: 'minato', lines: ['砲台が見えます。', '班長……坑道で無線をつないだ日から、', 'ずいぶん遠くまで来ましたね。'] },
    ],
    plan: ['輸送機で谷を2本越え、中央の工場を取る', '敵も空から歩兵を運ぶ。司令塔を空けない', '中央の工場に戦闘機と重装戦車'],
  },
  {
    map: LAST_GUN,
    before: [
      { place: 'camp', who: 'vega', show: [['fortress', 1], ['cannon', 1], ['fighter', 1]], lines: ['よくここまで来た。だが終わりだ。', '船も空気も、すべてテラ社の金だ。', '月は、我々のものだ。'] },
      { place: 'factory', who: 'gen', show: [['tank', 0], ['fortress', 0], ['heavy', 0]], lines: ['掘ったのは、おれたちだ。', '直したのも、暮らしたのもな。', '……ドーザー、最後のひと仕事だ。'] },
      { place: 'plain', who: 'sena', show: [['interceptor', 0], ['fighter', 0], ['attacker', 0]], lines: ['空は引き受けた。', '終わったら、地球が見える所まで', '全員乗せて飛んであげる。'] },
      { place: 'plain', who: 'minato', lines: ['街のみんなが、無線を聞いています。', '最後の砲台を、止めましょう。', '班長、指揮をお願いします！'] },
    ],
    after: [
      { place: 'camp', who: 'minato', show: [['infantry', 0], ['infantry', 0], ['infantry', 0]], lines: ['砲台、止まりました！', '街は無事です。……無事です！', '班長、勝ちました！'] },
      { place: 'camp', who: 'vega', lines: ['……なぜだ。数でも装備でも、', '我々が上だった。お前たちは、', 'ただの作業員ではないか。'] },
      { place: 'camp', who: 'law', lines: ['だから負けたのだ、ヴェガ。', '彼らは、自分の家を守っていた。', '……撤退命令は、私が出そう。'] },
      { place: 'plain', who: 'sena', show: [['airlifter', 0]], lines: ['約束だ、全員乗りな！', 'ほら、窓の外。', '地球って、あんなに小さいんだね。'] },
      { place: 'factory', who: 'gen', show: [['tank', 0], ['tank', 0]], lines: ['ドーザーから砲を降ろしたよ。', 'もう撃つ相手はいないからな。', 'あしたからは、また掘る仕事だ。'] },
      { place: 'plain', show: [['infantry', 0], ['heavyInfantry', 0], ['infantry', 0]], lines: ['翌年、ルナリアは自分たちの', '議会を開いた。最初の議題は、', '操車場の名前だったという。'] },
      { place: 'plain', lines: ['月は、だれのものか。', 'その問いに、街の子どもは', 'こう答える。「ここに住む、みんなの」'] },
    ],
    plan: ['固定砲は3門。輸送機や山ぎわから隣へ入る', '中央の工場に、要塞戦車と戦闘機', '敵の工場からも増援が来る。長引かせない'],
  },
];
