import { neighbors, type Hex } from '../core/hex';
import { inMap, terrainAt, type GameState } from '../core/state';
import type { TerrainId } from '../data/terrain';
import type { Side } from '../data/units';
import { css, makeCanvas, noise, type Color, type Ctx } from './gfx';
import { SIDE_COLORS, type SideColors } from './sprites';

export const HEX_W = 24;
export const HEX_H = 20;
export const COL_STEP = 18;

/** ヘックスの y 行目の左右の欠け。隣とすき間なく並ぶ。 */
export function inset(y: number): number {
  return y < 10 ? 6 - Math.floor(0.6 * (y + 0.5) + 0.5) : 6 - inset(y - 10);
}

export const hexX = (h: Hex): number => h.c * COL_STEP;
export const hexY = (h: Hex): number => h.r * HEX_H + (h.c & 1 ? HEX_H / 2 : 0);

export const worldSize = (s: GameState) => ({
  w: s.cols * COL_STEP + HEX_W - COL_STEP,
  h: s.rows * HEX_H + HEX_H / 2,
});

export function hexFromWorld(s: GameState, x: number, y: number): Hex | null {
  const c0 = Math.floor(x / COL_STEP);
  for (const c of [c0, c0 - 1]) {
    const r = Math.floor((y - (c & 1 ? HEX_H / 2 : 0)) / HEX_H);
    const h = { c, r };
    const lx = x - hexX(h);
    const ly = Math.floor(y - hexY(h));
    if (lx >= inset(ly) && lx < HEX_W - inset(ly)) return inMap(s, h) ? h : null;
  }
  return null;
}

type Plot = (x: number, y: number, c: Color) => void;

function ground(plot: Plot, h: Hex, base: Color, dark: Color, light: Color): void {
  for (let y = 0; y < HEX_H; y++) {
    for (let x = 0; x < HEX_W; x++) {
      const n = noise(hexX(h) + x, hexY(h) + y);
      plot(x, y, n < 0.08 ? dark : n > 0.95 ? light : base);
    }
  }
}

function crater(plot: Plot, cx: number, cy: number, rad: number): void {
  for (let y = -rad; y <= rad; y++) {
    for (let x = -rad - 1; x <= rad + 1; x++) {
      const d = Math.hypot(x / 1.25, y) / rad;
      if (d > 1.05) continue;
      plot(cx + x, cy + y, d > 0.65 ? (x + y < 0 ? '555' : '444') : x + y < 0 ? '111' : '222');
    }
  }
}

function peak(plot: Plot, cx: number, top: number, height: number): void {
  for (let y = 0; y < height; y++) {
    const half = Math.round(y * 0.75);
    for (let x = -half; x <= half; x++) {
      const ridge = Math.round(Math.sin(y * 1.3) * 1.2);
      const lit = x < ridge;
      const edge = x === -half || x === half;
      plot(cx + x, top + y, edge ? '211' : lit ? (y < 4 ? '777' : noise(cx + x, top + y, 3) < 0.25 ? '554' : '665') : noise(cx + x, top + y, 4) < 0.25 ? '322' : '221');
    }
  }
}

function hill(plot: Plot): void {
  const d = (x: number, y: number) => Math.hypot((x - 11.5) / 10, (y - 9.5) / 7.5);
  for (let y = 0; y < HEX_H; y++) {
    for (let x = 0; x < HEX_W; x++) {
      if (d(x, y) <= 1) plot(x, y, d(x - 1, y - 1) > 1 ? '777' : d(x + 1.5, y + 1.5) > 1 ? '333' : noise(x, y, 7) < 0.12 ? '444' : '555');
      else if (d(x - 2, y - 2) <= 1) plot(x, y, '222');
    }
  }
}

function camp(plot: Plot, side: 0 | 1): void {
  const c = SIDE_COLORS[side];
  for (let y = 0; y < 13; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot((x - 7.5) / 8, (y - 9) / 9);
      if (y >= 9) plot(x + 4, y + 4, y === 12 ? '111' : x % 4 === 1 && y === 10 ? '771' : x < 8 ? '555' : '444');
      else if (d <= 1) plot(x + 4, y + 4, d > 0.86 ? '222' : x < 6 ? c.l : x < 11 ? c.m : c.d);
    }
  }
  for (let y = 0; y < 5; y++) plot(12, y + 1, '666');
  for (const [x, y] of [[13, 1], [14, 1], [15, 1], [13, 2], [14, 2], [13, 3]]) plot(x, y, c.m);
}

const NEUTRAL: SideColors = { d: '333', m: '555', l: '666' };

/** のこぎり屋根と煙突のある建物。屋根が持ち主の色になる。 */
function factory(plot: Plot, c: SideColors): void {
  for (let y = 0; y < 15; y++) {
    for (let x = 0; x < 16; x++) {
      const roof = 3 + (x % 5); // 屋根の上端。5px ごとに段ができる
      const chimney = x >= 12 && x <= 13;
      if (x === 15 && y >= 5) plot(x + 4, y + 3, '111');
      else if (chimney && y < 7) plot(x + 4, y + 3, y === 0 ? '720' : x === 12 ? '555' : '333');
      else if (x < 15 && y >= 8) {
        const door = x >= 5 && x <= 9 && y >= 10;
        plot(x + 4, y + 3, y === 14 ? '111' : door ? (y % 2 ? '222' : '001') : y === 8 ? '222' : x % 4 === 2 && y === 11 ? '771' : x < 8 ? '555' : '444');
      } else if (x < 15 && y >= roof) plot(x + 4, y + 3, y === roof ? c.l : x % 5 === 0 ? c.d : c.m);
    }
  }
}

const factoryCache = new Map<Side | null, HTMLCanvasElement>();

export function factoryImage(owner: Side | null): HTMLCanvasElement {
  const cached = factoryCache.get(owner);
  if (cached) return cached;
  const ctx = makeCanvas(HEX_W, HEX_H);
  factory(hexPlot(ctx, 0, 0), owner === null ? NEUTRAL : SIDE_COLORS[owner]);
  factoryCache.set(owner, ctx.canvas);
  return ctx.canvas;
}

const DIRS = [[0, -10], [9, -5], [9, 5], [0, 10], [-9, 5], [-9, -5]] as const;

/** 中心から dir 番目の隣へ向かう帯の中か。t は中心線からの距離。 */
function bandDistance(x: number, y: number, dir: number): number {
  const [dx, dy] = DIRS[dir];
  const px = x - 11.5;
  const py = y - 9.5;
  const len2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1.1, (px * dx + py * dy) / len2));
  return Math.hypot(px - dx * t, py - dy * t);
}

function road(plot: Plot, dirs: number[], bridge: boolean): void {
  const used = dirs.length > 0 ? dirs : [0, 3];
  for (let y = 0; y < HEX_H; y++) {
    for (let x = 0; x < HEX_W; x++) {
      const d = Math.min(...used.map((i) => bandDistance(x, y, i)));
      const width = bridge ? 4 : 3;
      if (d <= width) plot(x, y, bridge && x % 3 === 0 ? '333' : '566');
      else if (d <= width + 1) plot(x, y, bridge ? '777' : '122');
    }
  }
}

function valley(plot: Plot, h: Hex, open: boolean[]): void {
  for (let y = 0; y < HEX_H; y++) {
    for (let x = 0; x < HEX_W; x++) {
      // 谷が続いていない方向の縁だけを崖にする
      let wall = 99;
      DIRS.forEach(([dx, dy], i) => {
        if (open[i]) return;
        const len = Math.hypot(dx, dy);
        const reach = i % 3 === 0 ? 10 : 10.3;
        wall = Math.min(wall, reach - ((x - 11.5) * dx + (y - 9.5) * dy) / len);
      });
      wall += noise(hexX(h) + x, hexY(h) + y, 5) * 1.5;
      plot(x, y, wall < 2 ? '555' : wall < 4 ? '223' : wall < 6 ? '112' : noise(x + h.c, y + h.r, 6) < 0.05 ? '112' : '001');
    }
  }
}

const isRoadLike = (t: TerrainId): boolean => t === 'road' || t === 'bridge' || t === 'factory' || t === 'camp';
const isValleyLike = (t: TerrainId): boolean => t === 'valley' || t === 'bridge';

function paint(plot: Plot, s: GameState, h: Hex): void {
  const t = terrainAt(s, h);
  const around = neighbors(h).map((n) => (inMap(s, n) ? terrainAt(s, n) : null));
  const roadDirs = around.flatMap((n, i) => (n && isRoadLike(n) ? [i] : []));
  if (isValleyLike(t)) valley(plot, h, around.map((n) => n === null || isValleyLike(n)));
  else if (t === 'waste') ground(plot, h, '322', '211', '433');
  else ground(plot, h, '333', '222', '444');

  switch (t) {
    case 'hill': hill(plot); break;
    case 'waste': crater(plot, 8, 6, 3); crater(plot, 16, 11, 4); crater(plot, 7, 15, 2); break;
    case 'mountain': peak(plot, 15, 1, 12); peak(plot, 8, 4, 12); peak(plot, 16, 9, 9); break;
    case 'bridge': case 'road': road(plot, roadDirs, t === 'bridge'); break;
    case 'camp':
      road(plot, roadDirs, false);
      camp(plot, h.c === s.camps[0].c && h.r === s.camps[0].r ? 0 : 1);
      break;
    case 'factory': road(plot, roadDirs, false); break; // 建物は持ち主の色で factoryImage が重ねる
    case 'plain': {
      const n = noise(h.c, h.r, 9);
      if (n < 0.3) crater(plot, 6 + Math.floor(n * 40), 7 + Math.floor(n * 20), 1);
    }
  }
}

function hexPlot(ctx: Ctx, ox: number, oy: number): Plot {
  return (x, y, c) => {
    if (y < 0 || y >= HEX_H || x < inset(y) || x >= HEX_W - inset(y)) return;
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
}

export function renderTerrain(s: GameState): HTMLCanvasElement {
  const { w, h } = worldSize(s);
  const ctx = makeCanvas(w, h);
  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const hex = { c, r };
      const plot = hexPlot(ctx, hexX(hex), hexY(hex));
      paint(plot, s, hex);
      // 目立たない格子。下側の3辺だけに点を打つ
      for (let y = 0; y < HEX_H; y += 2) {
        if (y >= 10) { plot(inset(y), y, '222'); plot(HEX_W - 1 - inset(y), y, '222'); }
      }
      for (let x = 6; x < 18; x += 2) plot(x, HEX_H - 1, '222');
    }
  }
  return ctx.canvas;
}

const overlayCache = new Map<string, HTMLCanvasElement>();

/** ヘックスの枠。fill を付けると市松模様で塗る。 */
export function hexOverlay(color: Color, fill: boolean, thick = false): HTMLCanvasElement {
  const key = `${color}${fill}${thick}`;
  const cached = overlayCache.get(key);
  if (cached) return cached;
  const ctx = makeCanvas(HEX_W, HEX_H);
  const inside = (x: number, y: number) => y >= 0 && y < HEX_H && x >= inset(y) && x < HEX_W - inset(y);
  const border = (x: number, y: number) =>
    inside(x, y) && !(inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1));
  ctx.fillStyle = css(color);
  for (let y = 0; y < HEX_H; y++) {
    for (let x = 0; x < HEX_W; x++) {
      if (!inside(x, y)) continue;
      const edge = border(x, y) ||
        (thick && (border(x - 1, y) || border(x + 1, y) || border(x, y - 1) || border(x, y + 1)));
      if (edge || (fill && (x + y) % 2 === 0 && y % 2 === 0)) ctx.fillRect(x, y, 1, 1);
    }
  }
  overlayCache.set(key, ctx.canvas);
  return ctx.canvas;
}

/** 戦闘画面の背景。地形の色を奥から手前へ敷く。 */
export function battleGround(t: TerrainId, w: number, h: number): HTMLCanvasElement {
  const ctx = makeCanvas(w, h);
  const plot: Plot = (x, y, c) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    ctx.fillStyle = css(c);
    ctx.fillRect(x, y, 1, 1);
  };
  const sky = 34;
  const [base, dark, light]: [Color, Color, Color] =
    t === 'road' || t === 'bridge' ? ['455', '344', '566']
      : t === 'waste' ? ['322', '211', '433']
        : t === 'valley' ? ['112', '001', '223']
          : ['333', '222', '444'];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = noise(x, y, 21);
      if (y < sky) plot(x, y, n > 0.99 ? '777' : n > 0.98 ? '346' : '000');
      else plot(x, y, y === sky ? light : n < 0.06 ? dark : n > 0.96 ? light : base);
    }
  }
  if (t === 'mountain') for (let i = 0; i < 6; i++) peak(plot, 8 + i * 22, 8 + (i % 2) * 7, 27 - (i % 2) * 7);
  if (t === 'hill') for (let x = 0; x < w; x++) {
    const top = sky - Math.round(7 + 6 * Math.sin(x / 15));
    for (let y = top; y <= sky; y++) plot(x, y, y === top ? '777' : '444');
  }
  if (t === 'waste') for (let i = 0; i < 9; i++) crater(plot, 8 + ((i * 37) % w), sky + 10 + ((i * 29) % (h - sky - 12)), 2 + (i % 3));
  if (t === 'camp') for (let y = 0; y < 24; y++) for (let x = 0; x < 50; x++) {
    if (Math.hypot((x - 25) / 25, (y - 24) / 24) <= 1) plot(x + 35, y + sky - 23, x < 20 ? '555' : x < 36 ? '444' : '333');
  }
  return ctx.canvas;
}
