import type { MoveClass } from './terrain';

export type Side = 0 | 1;
export type UnitTypeId =
  | 'infantry' | 'heavyInfantry' | 'bike'
  | 'tank' | 'fastTank' | 'lightTank' | 'heavy' | 'armored' | 'assault' | 'fortress'
  | 'buggy' | 'rocketBuggy'
  | 'artillery' | 'longArtillery' | 'antiAir' | 'samCar'
  | 'interceptor' | 'attacker' | 'fighter'
  | 'mine' | 'cannon' | 'truck' | 'airlifter';

export interface Weapon {
  power: number;
  /** [最短, 最長]。最長が2以上なら間接攻撃。 */
  range: readonly [number, number];
}

export interface UnitDef {
  kind: string;
  /** 愛称。両軍で同じ。 */
  name: string;
  ground: Weapon | null;
  air: Weapon | null;
  defense: number;
  move: number;
  moveClass: MoveClass;
  canCapture?: boolean;
  /** 攻撃したあと、残りの移動力で動ける。 */
  moveAfterAttack?: boolean;
  /** 移動した番でも間接攻撃ができる。 */
  shootAfterMove?: boolean;
  /** 1部隊を運べる。light は歩兵系と設置兵器だけ、any は地上部隊すべて。 */
  carries?: 'light' | 'any';
}

const melee = (power: number): Weapon => ({ power, range: [1, 1] });
const shell = (power: number, max: number): Weapon => ({ power, range: [2, max] });

export const UNITS: Record<UnitTypeId, UnitDef> = {
  infantry:      { kind: '歩兵',         name: 'ツルハシ',       ground: melee(10),    air: melee(10),   defense: 4,  move: 3,  moveClass: 'foot', canCapture: true },
  heavyInfantry: { kind: '重歩兵',       name: 'ドリル',       ground: melee(40),    air: melee(10),   defense: 10, move: 2,  moveClass: 'foot', canCapture: true },
  bike:          { kind: 'バイク兵',     name: 'ハヤウマ',         ground: melee(10),    air: melee(10),   defense: 8,  move: 9,  moveClass: 'light', canCapture: true },
  tank:          { kind: '主力戦車',     name: 'ドーザー',         ground: melee(50),    air: null,        defense: 40, move: 6,  moveClass: 'vehicle' },
  fastTank:      { kind: '快速戦車',     name: 'スキッダー',       ground: melee(50),    air: null,        defense: 50, move: 7,  moveClass: 'vehicle' },
  lightTank:     { kind: '軽戦車',       name: 'ネコグルマ',       ground: melee(45),    air: null,        defense: 30, move: 5,  moveClass: 'vehicle' },
  heavy:         { kind: '重戦車',       name: 'クラッシャー',   ground: melee(70),    air: null,        defense: 50, move: 4,  moveClass: 'vehicle' },
  armored:       { kind: '重装戦車',     name: 'ガンバン',       ground: melee(60),    air: null,        defense: 60, move: 4,  moveClass: 'vehicle' },
  assault:       { kind: '突撃戦車',     name: 'ブレーカー',     ground: melee(60),    air: null,        defense: 50, move: 5,  moveClass: 'vehicle' },
  fortress:      { kind: '要塞戦車',     name: 'マザーロード',   ground: melee(90),    air: melee(40),   defense: 80, move: 2,  moveClass: 'vehicle' },
  buggy:         { kind: 'バギー',       name: 'トロッコ',       ground: melee(70),    air: melee(10),   defense: 20, move: 8,  moveClass: 'vehicle', moveAfterAttack: true },
  rocketBuggy:   { kind: '砲撃バギー',   name: 'ハネイシ',       ground: shell(40, 2), air: melee(10),   defense: 20, move: 6,  moveClass: 'vehicle', moveAfterAttack: true, shootAfterMove: true },
  artillery:     { kind: '自走砲',       name: 'ハッパ',         ground: shell(60, 4), air: null,        defense: 30, move: 4,  moveClass: 'vehicle' },
  longArtillery: { kind: '長射程砲',     name: 'オオヅツ',     ground: shell(45, 5), air: null,        defense: 30, move: 4,  moveClass: 'vehicle' },
  antiAir:       { kind: '対空戦車',     name: 'カザミドリ',   ground: melee(30),    air: melee(65),   defense: 30, move: 6,  moveClass: 'vehicle' },
  samCar:        { kind: '対空ミサイル車', name: 'ホシヨミ',       ground: null,         air: shell(85, 5), defense: 30, move: 5, moveClass: 'vehicle' },
  interceptor:   { kind: '制空機',       name: 'ツバメ',       ground: null,         air: melee(90),   defense: 30, move: 12, moveClass: 'air' },
  attacker:      { kind: '攻撃機',       name: 'クマバチ',     ground: melee(70),    air: melee(20),   defense: 30, move: 10, moveClass: 'air' },
  fighter:       { kind: '戦闘機',       name: 'ハヤテ',           ground: melee(70),    air: melee(70),   defense: 50, move: 11, moveClass: 'air' },
  mine:          { kind: '地雷',         name: 'フハツ',       ground: null,         air: null,        defense: 80, move: 0,  moveClass: 'fixed' },
  cannon:        { kind: '固定砲',       name: 'ハシラ',           ground: shell(90, 6), air: null,        defense: 20, move: 0,  moveClass: 'fixed' },
  truck:         { kind: '輸送車',       name: 'ダンプ',         ground: melee(10),    air: melee(10),   defense: 10, move: 6,  moveClass: 'light', carries: 'light' },
  airlifter:     { kind: '輸送機',       name: 'クジラ',       ground: null,         air: null,        defense: 10, move: 9,  moveClass: 'air', carries: 'any' },
};

export const SIDE_NAMES = ['月面解放軍', 'テラ社軍'] as const;
export const MAX_COUNT = 8;
export const MAX_EXP = 8;
/** 経験値（★の数）ごとの、与えるダメージの倍率（%）。 */
export const EXP_PERCENT = [100, 105, 110, 120, 130, 140, 160, 180, 200] as const;
