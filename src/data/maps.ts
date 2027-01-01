import type { Side, UnitTypeId } from './units';

export interface MapDef {
  /** 保存に使う名前。公開したあとは変えない。 */
  id: string;
  name: string;
  /** . 平地  = 道路  # 橋  h 丘  w 荒地  M 山脈  v 谷  A/B 両軍の司令塔  F 中立工場  a/b 両軍の工場 */
  rows: readonly string[];
  /** cargo は最初から積んでいる部隊。 */
  units: readonly { side: Side; type: UnitTypeId; c: number; r: number; cargo?: UnitTypeId }[];
  /** 工場に最初から格納されている部隊。中立工場なら、占領した側のものになる。 */
  stock?: readonly { c: number; r: number; units: readonly UnitTypeId[] }[];
}

type Placement = readonly [type: UnitTypeId, c: number, r: number, cargo?: UnitTypeId];

const LEFT: readonly Placement[] = [
  ['infantry', 3, 8], ['infantry', 2, 7],
  ['tank', 4, 7], ['tank', 4, 5], ['tank', 3, 9],
  ['heavy', 3, 7],
  ['buggy', 2, 5], ['buggy', 4, 9],
  ['artillery', 2, 8],
  ['fighter', 0, 8],
];

/** 点対称のマップ。両軍の条件が同じになる。 */
export const MAP_RILLE: MapDef = {
  id: 'rille',
  name: '静かの谷',
  rows: [
    'wh..wMwvw.w...hw',
    'h..MM..v.MM.w..h',
    '..wM..h#==M.h...',
    '.h..h==vh.==.=B.',
    '...==.hv...==...',
    'M..=..w=h==h=.MM',
    'MM.=h==h=w..=..M',
    '...==...vh.==...',
    '.A=.==.hv==h..h.',
    '...h.M==#h..Mw..',
    'h..w.MM.v..MM..h',
    'wh...w.wvwMw..hw',
  ],
  units: [
    ...LEFT.map(([type, c, r]) => ({ side: 0 as const, type, c, r })),
    ...LEFT.map(([type, c, r]) => ({ side: 1 as const, type, c: 15 - c, r: 11 - r })),
  ],
};

const FLIP: Record<string, string> = { A: 'B', B: 'A', a: 'b', b: 'a' };

/** 上半分から点対称の全体を作る。 */
const rotate = (top: readonly string[]): string[] =>
  [...top, ...top.map((row) => [...row].reverse().map((ch) => FLIP[ch] ?? ch).join('')).reverse()];

const FACTORY_LEFT: readonly Placement[] = [
  ['infantry', 4, 10], ['infantry', 5, 9], ['bike', 5, 10],
  ['tank', 7, 10], ['tank', 5, 11], ['lightTank', 6, 13],
  ['buggy', 7, 12], ['antiAir', 4, 12], ['artillery', 3, 11],
  ['truck', 4, 13, 'heavyInfantry'], ['airlifter', 1, 13], ['interceptor', 0, 12],
];

const FACTORY_STOCK: readonly { c: number; r: number; units: readonly UnitTypeId[] }[] = [
  { c: 5, r: 13, units: ['fortress', 'mine', 'mine', 'cannon'] },
  { c: 4, r: 2, units: ['heavy', 'assault', 'attacker'] },
  { c: 9, r: 6, units: ['fastTank', 'armored', 'rocketBuggy', 'longArtillery', 'samCar', 'fighter'] },
];

/** 全23種が登場する、工場を奪い合うマップ。点対称。 */
export const MAP_SMELTER: MapDef = {
  id: 'smelter',
  name: '熱の入江',
  rows: rotate([
    'hwMM.hh..wMMvMw..hh.MMwh',
    'h....=======v=.=.=..w..h',
    '..h.F.h.h..h#h=.=.b=..h.',
    'M...=..hw..Mv..h..=.=B..',
    'MM.==.wMM..hv.h..h===.h.',
    'wM.=....h..Mv=.=.===w..M',
    'h..=h=h=.F==#h=.=h.=MMw.',
    '..h==h=.=..hvhM.h..=.wM.',
  ]),
  units: [
    ...FACTORY_LEFT.map(([type, c, r, cargo]) => ({ side: 0 as const, type, c, r, cargo })),
    ...FACTORY_LEFT.map(([type, c, r, cargo]) => ({ side: 1 as const, type, c: 23 - c, r: 15 - r, cargo })),
  ],
  stock: [
    ...FACTORY_STOCK,
    ...FACTORY_STOCK.map(({ c, r, units }) => ({ c: 23 - c, r: 15 - r, units })),
  ],
};

export const MAPS: readonly MapDef[] = [MAP_SMELTER, MAP_RILLE];
