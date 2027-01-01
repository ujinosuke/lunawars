export type TerrainId =
  | 'road' | 'bridge' | 'plain' | 'hill' | 'waste' | 'mountain' | 'valley' | 'factory' | 'camp';
/** vehicle 重車両  light 軽車両（バイク・輸送車）  foot 徒歩  air 航空機  fixed 自力で動けない */
export type MoveClass = 'vehicle' | 'light' | 'foot' | 'air' | 'fixed';

/** 残り移動力をすべて使って入る地形（歩兵が谷に入るとき）。 */
export const ALL = 'all';
export type MoveCost = number | typeof ALL | null;

export interface TerrainDef {
  name: string;
  /** 地上ユニットの防御力に足す値。 */
  defense: number;
  /** 移動コスト。null は進入不可。 */
  cost: Record<MoveClass, MoveCost>;
  /** 輸送ユニットから部隊を降ろせる。 */
  unload?: boolean;
}

const cost = (vehicle: MoveCost, light: MoveCost, foot: MoveCost): TerrainDef['cost'] =>
  ({ vehicle, light, foot, air: 1, fixed: null });

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  road:     { name: '道路',   defense: 0,  cost: cost(1, 1, 1), unload: true },
  bridge:   { name: '橋',     defense: 0,  cost: cost(1, 1, 1), unload: true },
  plain:    { name: '平地',   defense: 5,  cost: cost(1, 2, 1), unload: true },
  hill:     { name: '丘',     defense: 20, cost: cost(2, 4, 1) },
  waste:    { name: '荒地',   defense: 30, cost: cost(3, null, 2) },
  mountain: { name: '山脈',   defense: 40, cost: cost(null, null, 2) },
  valley:   { name: '谷',     defense: 0,  cost: cost(null, null, ALL) },
  factory:  { name: '工場',   defense: 0,  cost: cost(1, 1, 1) },
  camp:     { name: '司令塔', defense: 35, cost: cost(1, 1, 1) },
};
