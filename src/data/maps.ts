import type { Side, UnitTypeId } from './units';

export interface MapDef {
  name: string;
  /** . 平地  = 道路  # 橋  h 丘  w 荒地  M 山脈  v 谷  A/B 両軍の司令塔 */
  rows: readonly string[];
  units: readonly { side: Side; type: UnitTypeId; c: number; r: number }[];
}

type Placement = readonly [UnitTypeId, number, number];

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
