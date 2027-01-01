import type { MoveClass } from './terrain';

export type Side = 0 | 1;
export type UnitTypeId = 'infantry' | 'tank' | 'heavy' | 'buggy' | 'artillery' | 'fighter';

export interface Weapon {
  power: number;
  /** [最短, 最長]。最長が2以上なら間接攻撃。 */
  range: readonly [number, number];
}

export interface UnitDef {
  kind: string;
  /** 陣営ごとの愛称。性能は同じ。 */
  names: readonly [string, string];
  ground: Weapon | null;
  air: Weapon | null;
  defense: number;
  move: number;
  moveClass: MoveClass;
  canCapture?: boolean;
  /** 攻撃したあと、残りの移動力で動ける。 */
  moveAfterAttack?: boolean;
}

const melee = (power: number): Weapon => ({ power, range: [1, 1] });

export const UNITS: Record<UnitTypeId, UnitDef> = {
  infantry:  { kind: '歩兵',     names: ['ツルハシ', 'センチネル'],   ground: melee(10), air: melee(10), defense: 4,  move: 3,  moveClass: 'foot', canCapture: true },
  tank:      { kind: '主力戦車', names: ['ドーザー', 'ランサー'],     ground: melee(50), air: null,      defense: 40, move: 6,  moveClass: 'vehicle' },
  heavy:     { kind: '重戦車',   names: ['クラッシャー', 'バスチオン'], ground: melee(70), air: null,      defense: 50, move: 4,  moveClass: 'vehicle' },
  buggy:     { kind: 'バギー',   names: ['トロッコ', 'ホーネット'],   ground: melee(70), air: melee(10), defense: 20, move: 8,  moveClass: 'vehicle', moveAfterAttack: true },
  artillery: { kind: '自走砲',   names: ['ハッパ', 'メテオール'],     ground: { power: 60, range: [2, 4] }, air: null, defense: 30, move: 4, moveClass: 'vehicle' },
  fighter:   { kind: '戦闘機',   names: ['ハヤテ', 'ラプトル'],       ground: melee(70), air: melee(70), defense: 50, move: 11, moveClass: 'air' },
};

export const SIDE_NAMES = ['月面解放軍', 'テラ社軍'] as const;
export const MAX_COUNT = 8;
