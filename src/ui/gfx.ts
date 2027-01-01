import font from '../assets/font.json';
import { MAX_EXP } from '../data/units';

export const SCREEN_W = 256;
export const SCREEN_H = 224;

/** PCエンジンと同じ 9bit 色。R・G・B を各 0〜7 の3桁で書く（例 '740'）。 */
export type Color = string;
export const css = (c: Color): string =>
  `rgb(${[...c].map((d) => Math.round((Number(d) * 255) / 7)).join(',')})`;

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): Ctx {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d')!;
}

export function rect(ctx: Ctx, c: Color, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = css(c);
  ctx.fillRect(x, y, w, h);
}

export function frame(ctx: Ctx, c: Color, x: number, y: number, w: number, h: number): void {
  rect(ctx, c, x, y, w, 1);
  rect(ctx, c, x, y + h - 1, w, 1);
  rect(ctx, c, x, y, 1, h);
  rect(ctx, c, x + w - 1, y, 1, h);
}

export function panel(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  rect(ctx, '001', x, y, w, h);
  frame(ctx, '245', x, y, w, h);
  frame(ctx, '123', x + 1, y + 1, w - 2, h - 2);
}

const bits = Uint8Array.from(atob(font.bits), (c) => c.charCodeAt(0));
const index = new Map([...font.chars].map((ch, i) => [ch, i]));
const GLYPH_BYTES = (font.w * font.h) / 8;
const glyphCache = new Map<string, HTMLCanvasElement>();

const glyphIndex = (ch: string): number => index.get(ch) ?? index.get('?')!;

/** 文字列にまぜて使う、赤い小さな「max」。色の指定にかかわらず赤で描く。 */
export const MAX_MARK = '\ue000';
const MAX_ART = ['####..##..#.#', '#.#.#...#.#.#', '#.#.#.###..#.', '#.#.#.#.#.#.#', '#.#.#.###.#.#'];
const MAX_RED: Color = '722';

/** 経験値の表示。0なら空、上限なら max を添える。 */
export const expText = (n: number): string => (n > 0 ? `★${n}${n >= MAX_EXP ? MAX_MARK : ''}` : '');

const glyphWidth = (ch: string): number => ch === MAX_MARK ? MAX_ART[0].length + 2 : parseInt(font.widths[glyphIndex(ch)], 16);

export const textWidth = (s: string): number => [...s].reduce((w, ch) => w + glyphWidth(ch), 0);

function glyph(ch: string, color: Color): HTMLCanvasElement {
  const key = color + ch;
  const cached = glyphCache.get(key);
  if (cached) return cached;
  const g = makeCanvas(Math.max(font.w, glyphWidth(ch)), font.h);
  if (ch === MAX_MARK) {
    MAX_ART.forEach((row, y) => [...row].forEach((dot, x) => { if (dot === '#') rect(g, MAX_RED, x + 1, y + 5, 1, 1); }));
    glyphCache.set(key, g.canvas);
    return g.canvas;
  }
  g.fillStyle = css(color);
  const base = glyphIndex(ch) * GLYPH_BYTES * 8;
  for (let i = 0; i < font.w * font.h; i++) {
    const bit = base + i;
    if (bits[bit >> 3] & (128 >> (bit & 7))) g.fillRect(i % font.w, Math.floor(i / font.w), 1, 1);
  }
  glyphCache.set(key, g.canvas);
  return g.canvas;
}

export type Align = 'left' | 'center' | 'right';

/** 12px 行の文字列を描く。y は行の上端。 */
export function text(ctx: Ctx, s: string, x: number, y: number, color: Color = '777', align: Align = 'left'): void {
  let cx = x;
  if (align !== 'left') cx -= align === 'center' ? Math.floor(textWidth(s) / 2) : textWidth(s);
  for (const ch of s) {
    ctx.drawImage(glyph(ch, color), cx, y);
    cx += glyphWidth(ch);
  }
}

/** 位置で決まる 0〜1 の値。模様用。 */
export function noise(x: number, y: number, salt = 0): number {
  let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(salt + 13, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
