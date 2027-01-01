import type { Side, UnitTypeId } from '../data/units';
import { drawIcon, drawUnit } from './art';
import { css, makeCanvas, type Color } from './gfx';
import { OUTLINE, paletteOf, type Pixels } from './painter';

/** 陣営を表す色の暗・中・明。建物や文字に使う。 */
export type SideColors = Record<'d' | 'm' | 'l', Color>;
export const SIDE_COLORS: readonly [SideColors, SideColors] = [
  { d: '520', m: '740', l: '762' },
  { d: '124', m: '357', l: '677' },
];

const darken = (c: Color): Color => [...c].map((d) => Math.floor(Number(d) / 2)).join('');
const whiten = (c: Color): Color => [...c].map((d) => Math.min(7, Number(d) + 4)).join('');

export type SpriteMode = 'normal' | 'done' | 'flash';

/** 月面解放軍は右向き、テラ社軍は左向き。 */
function toCanvas(p: Pixels, side: Side, mode: SpriteMode): HTMLCanvasElement {
  const ctx = makeCanvas(p.w, p.h);
  const colors = paletteOf(side).map((c) => c && css(mode === 'flash' ? whiten(c) : mode === 'done' ? darken(c) : c));
  p.data.forEach((v, i) => {
    if (!v) return;
    const x = i % p.w;
    ctx.fillStyle = colors[mode === 'flash' && v === OUTLINE ? OUTLINE + 1 : v]!;
    ctx.fillRect(side === 0 ? x : p.w - 1 - x, Math.floor(i / p.w), 1, 1);
  });
  return ctx.canvas;
}

const icons = new Map<string, HTMLCanvasElement>();

/** 地図とメニュー用の小さな絵。 */
export function sprite(type: UnitTypeId, side: Side, mode: SpriteMode = 'normal'): HTMLCanvasElement {
  const key = `${type}${side}${mode}`;
  let image = icons.get(key);
  if (!image) icons.set(key, image = toCanvas(drawIcon(type, side), side, mode));
  return image;
}

export interface BattleSprite {
  image: HTMLCanvasElement;
  /** 弾の出る位置。絵の左上から。 */
  muzzle: { x: number; y: number };
}

const battlers = new Map<string, BattleSprite>();

/** 戦闘画面用の大きな絵。f は動きのコマ、kick は反動で砲身が下がる量。 */
export function battleSprite(type: UnitTypeId, side: Side, f: number, kick = 0, mode: SpriteMode = 'normal'): BattleSprite {
  const key = `${type}${side}${f}${kick}${mode}`;
  let found = battlers.get(key);
  if (!found) {
    const p = drawUnit(type, side, f, kick);
    const { x, y } = p.muzzle;
    battlers.set(key, found = { image: toCanvas(p, side, mode), muzzle: { x: side === 0 ? x : p.w - x, y } });
  }
  return found;
}

/** 1桁の機数表示用の 3×5 数字。 */
const DIGIT_ROWS: Record<number, readonly number[]> = {
  1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1],
  5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
};

export function smallDigit(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, color: Color): void {
  ctx.fillStyle = css('000');
  ctx.fillRect(x - 1, y - 1, 5, 7);
  ctx.fillStyle = css(color);
  DIGIT_ROWS[n]?.forEach((row, j) => {
    for (let i = 0; i < 3; i++) if (row & (4 >> i)) ctx.fillRect(x + i, y + j, 1, 1);
  });
}
