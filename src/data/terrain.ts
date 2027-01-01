export type TerrainId =
  | 'road' | 'bridge' | 'plain' | 'hill' | 'waste' | 'mountain' | 'valley' | 'camp';
export type MoveClass = 'vehicle' | 'foot' | 'air';

/** 残り移動力をすべて使って入る地形（歩兵が谷に入るとき）。 */
export const ALL = 'all';
export type MoveCost = number | typeof ALL | null;

export interface TerrainDef {
  name: string;
  /** 地上ユニットの防御力に足す値。 */
  defense: number;
  /** 移動コスト。null は進入不可。 */
  cost: Record<MoveClass, MoveCost>;
}

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  road:     { name: '道路',   defense: 0,  cost: { vehicle: 1,    foot: 1,   air: 1 } },
  bridge:   { name: '橋',     defense: 0,  cost: { vehicle: 1,    foot: 1,   air: 1 } },
  plain:    { name: '平地',   defense: 5,  cost: { vehicle: 1,    foot: 1,   air: 1 } },
  hill:     { name: '丘',     defense: 20, cost: { vehicle: 2,    foot: 1,   air: 1 } },
  waste:    { name: '荒地',   defense: 30, cost: { vehicle: 3,    foot: 2,   air: 1 } },
  mountain: { name: '山脈',   defense: 40, cost: { vehicle: null, foot: 2,   air: 1 } },
  valley:   { name: '谷',     defense: 0,  cost: { vehicle: null, foot: ALL, air: 1 } },
  camp:     { name: '司令塔', defense: 35, cost: { vehicle: 1,    foot: 1,   air: 1 } },
};
