import { makeCanvas, noise, rect, SCREEN_H, SCREEN_W, type Color, type Ctx } from './gfx';

/** 景色の上端。これより上は空のまま残す。 */
const TOP = 124;
const HORIZON = 158;
/** 建物の足元。 */
const BASE = 172;

/** 4×4 の網目。少ない灰色で、なめらかな明暗に見せる。 */
export const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const gray = (v: number, x: number, y: number): Color => {
  const n = Math.max(0, Math.min(7, Math.floor(v + DITHER[(y & 3) * 4 + (x & 3)] / 16)));
  return `${n}${n}${n}`;
};

/** 奥ほど平たく見えるクレーター [中央x, 中央y, 横の半径, 縦の半径]。 */
const CRATERS: readonly (readonly [number, number, number, number])[] = [
  [62, 200, 46, 13], [196, 204, 50, 15], [126, 186, 17, 4.5], [238, 181, 13, 3.5], [15, 182, 12, 3.5],
  [122, 214, 15, 5], [70, 179, 9, 2.5], [160, 181, 7, 2], [6, 215, 16, 6], [90, 219, 8, 3], [250, 219, 14, 5], [52, 203, 9, 3], [212, 208, 8, 3],
];

/** 地平線の高さ。中央がわずかに盛り上がる。 */
const ground = (x: number): number => HORIZON + Math.round(((x - 128) / 128) ** 2 * 5);

/** 光は左から差す。左の内壁は影、右の内壁は日なたになる。 */
function groundLight(x: number, y: number): number {
  let v = 4.1 - ((y - HORIZON) / (SCREEN_H - HORIZON)) * 1.7 + (noise(x, y, 120) - 0.5) * 0.7;
  if (y - ground(x) < 2) v += 1.6;
  for (const [cx, cy, rx, ry] of CRATERS) {
    const nx = (x - cx) / rx;
    const ny = (y - cy) / ry;
    const d = Math.hypot(nx, ny);
    if (d > 1.25) continue;
    const side = (nx * 0.9 + ny * 0.45) / Math.max(d, 0.01);
    if (d < 0.62) v -= 1.1 - side * 0.3;
    else if (d < 0.92) v += side * 2.4 - 0.5;
    else if (d < 1.06) v += 1.5 - side * 0.6;
    else v -= side * 0.9;
  }
  return v;
}

/** 遠くの山なみ。 */
function mountains(ctx: Ctx): void {
  const peaks = [[18, 15, 30], [58, 9, 26], [104, 12, 34], [140, 7, 22], [206, 13, 40], [248, 18, 30]] as const;
  for (let x = 0; x < SCREEN_W; x++) {
    const at = (px: number): number => Math.max(...peaks.map(([c, h, w]) => h * (1 - Math.abs(px - c) / w)));
    const sunny = at(x + 1) > at(x);
    const h = at(x) + noise(x >> 1, 0, 121) * 2;
    for (let y = Math.round(HORIZON + 5 - Math.max(3, h + 5)); y < ground(x); y++) rect(ctx, gray(sunny ? 2.9 : 1.1, x, y), x, y, 1, 1);
  }
}

/** 左から光を受ける円筒。 */
function tank(ctx: Ctx, x: number, w: number, h: number): void {
  const shades: Color[] = ['345', '567', '677', '456', '345', '234', '123'];
  for (let i = 0; i < w; i++) rect(ctx, shades[Math.floor((i * shades.length) / w)], x + i, BASE - h, 1, h);
  rect(ctx, '677', x + 1, BASE - h - 1, w - 2, 1);
  rect(ctx, '456', x + 2, BASE - h - 2, w - 4, 1);
  for (let y = BASE - h + 6; y < BASE - 2; y += 7) rect(ctx, '123', x, y, w, 1);
  rect(ctx, '740', x, BASE - h + 3, w, 2);
}

/** 人の住む、半球の建物。 */
function dome(ctx: Ctx, cx: number, r: number): void {
  for (let y = 0; y < r; y++) {
    const half = Math.round(Math.sqrt(r * r - (y + 0.5) ** 2));
    for (let x = -half; x < half; x++) {
      const light = 4.6 - (x / r) * 2.6 + (y / r) * 1.2;
      const n = Math.max(1, Math.min(7, Math.floor(light + DITHER[(y & 3) * 4 + (x & 3)] / 20)));
      rect(ctx, `${Math.max(0, n - 2)}${Math.max(0, n - 1)}${n}`, cx + x, BASE - 3 - y, 1, 1);
    }
  }
  for (const k of [-0.5, 0, 0.5]) for (let y = 0; y < r; y++) rect(ctx, '235', cx + Math.round(k * Math.sqrt(r * r - y * y)), BASE - 3 - y, 1, 1);
  rect(ctx, '456', cx - r - 1, BASE - 3, r * 2 + 2, 1);
  rect(ctx, '234', cx - r - 1, BASE - 2, r * 2 + 2, 2);
  for (let x = cx - r + 3; x < cx + r - 3; x += 5) rect(ctx, '772', x, BASE - 7, 3, 2);
}

function block(ctx: Ctx, x: number, w: number, h: number): void {
  const y = BASE - h;
  rect(ctx, '345', x, y, w, h);
  rect(ctx, '677', x, y, w, 1);
  rect(ctx, '567', x, y, 1, h);
  rect(ctx, '123', x + w - 3, y + 1, 3, h - 1);
  for (let i = x + 6; i < x + w - 4; i += 8) rect(ctx, '234', i, y + 1, 1, h - 1);
}

function line(ctx: Ctx, c: Color, x0: number, y0: number, x1: number, y1: number, thick = 1): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) rect(ctx, c, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), thick, thick);
}

/** 掘った鉱石を巻き上げるやぐら。滑車は drawMoonscape が回す。 */
const WHEEL = { x: 142, y: 134 };
/** やぐらから鉱石の山へ下るベルトコンベヤー。 */
const BELT = { x0: 134, y0: 147, x1: 104, y1: 160 };

function headframe(ctx: Ctx): void {
  const { x, y } = WHEEL;
  line(ctx, '356', x + 2, y + 2, x + 24, BASE - 1, 2); // 支えの柱
  for (let i = 0; i < 4; i++) {
    const a = y + 4 + i * 7;
    line(ctx, '345', x - 5, a, x + 4, a + 7);
    line(ctx, '234', x + 4, a, x - 5, a + 7);
    rect(ctx, '456', x - 6, a, 12, 1);
  }
  rect(ctx, '677', x - 7, y + 2, 2, BASE - y - 2);
  rect(ctx, '345', x + 5, y + 2, 2, BASE - y - 2);
  rect(ctx, '740', x - 8, y + 9, 16, 2);
  block(ctx, x - 11, 21, 9);
  rect(ctx, '001', x - 3, BASE - 6, 7, 6);
}

function orePile(ctx: Ctx, cx: number, h: number): void {
  for (let y = 0; y < h; y++) for (let x = -Math.floor(y * 1.7) - 1; x <= y * 1.7 + 1; x++) {
    const n = noise(cx + x, y, 122);
    rect(ctx, x < 0 ? (n < 0.25 ? '257' : n < 0.7 ? '456' : '345') : n < 0.12 ? '257' : n < 0.6 ? '223' : '112', cx + x, BASE - h + y, 1, 1);
  }
}

function draw(): HTMLCanvasElement {
  const ctx = makeCanvas(SCREEN_W, SCREEN_H);
  mountains(ctx);
  for (let y = HORIZON; y < SCREEN_H; y++) for (let x = 0; x < SCREEN_W; x++) {
    if (y >= ground(x)) rect(ctx, gray(groundLight(x, y), x, y), x, y, 1, 1);
  }
  // 建物の影は右へ落ちる
  for (let x = 22; x < 250; x++) rect(ctx, '111', x, BASE, 1, x > 96 && x < 124 ? 1 : 2);

  rect(ctx, '456', 20, 138, 1, BASE - 138); // 通信塔
  for (let y = 144; y < BASE; y += 6) rect(ctx, '345', 18, y, 5, 1);
  line(ctx, '677', 12, 143, 17, 149);
  line(ctx, '456', 13, 143, 18, 148);
  rect(ctx, '345', 50, BASE - 6, 24, 5); // ドームをつなぐ通路
  rect(ctx, '567', 50, BASE - 6, 24, 1);
  dome(ctx, 42, 17);
  dome(ctx, 76, 11);

  orePile(ctx, 101, 11);
  headframe(ctx);
  const { x0, y0, x1, y1 } = BELT;
  line(ctx, '234', x0, y0 + 2, x1, y1 + 2);
  line(ctx, '567', x0, y0, x1, y1, 2);
  rect(ctx, '345', 120, 154, 1, BASE - 154);

  block(ctx, 172, 44, 17);
  block(ctx, 178, 18, 26);
  rect(ctx, '345', 203, BASE - 33, 4, 17); // 煙突
  rect(ctx, '567', 203, BASE - 33, 1, 17);
  rect(ctx, '730', 203, BASE - 31, 4, 2);
  for (let x = 175; x < 211; x += 6) rect(ctx, '772', x, BASE - 12, 3, 3);
  for (let x = 181; x < 192; x += 5) rect(ctx, '772', x, BASE - 22, 3, 2);
  for (let x = 172; x < 213; x++) rect(ctx, (x >> 1) % 2 ? '750' : '111', x, BASE - 3, 1, 2);
  tank(ctx, 220, 12, 24);
  tank(ctx, 234, 12, 19);
  rect(ctx, '456', 214, BASE - 15, 8, 2); // 送り管
  return ctx.canvas;
}

let image: HTMLCanvasElement | null = null;

/** クレーターの広がる月面と、資源の採掘場。動くのは滑車、ベルトの鉱石、警告灯。 */
export function drawMoonscape(ctx: Ctx, now: number): void {
  image ??= draw();
  ctx.drawImage(image, 0, TOP, SCREEN_W, SCREEN_H - TOP, 0, TOP, SCREEN_W, SCREEN_H - TOP);

  const { x, y } = WHEEL;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    rect(ctx, '677', Math.round(x + Math.cos(a) * 5), Math.round(y + Math.sin(a) * 5), 1, 1);
  }
  for (let i = 0; i < 4; i++) {
    const a = now / 700 + (i * Math.PI) / 2;
    for (let d = 0; d < 5; d++) rect(ctx, d < 1 ? '740' : '456', Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), 1, 1);
  }
  for (let i = 0; i < 5; i++) {
    const f = (now / 4000 + i / 5) % 1;
    rect(ctx, '257', Math.round(BELT.x0 + (BELT.x1 - BELT.x0) * f), Math.round(BELT.y0 + (BELT.y1 - BELT.y0) * f) - 1, 2, 1);
  }
  const lit = Math.floor(now / 700) % 2 === 0;
  rect(ctx, lit ? '710' : '300', 20, 137, 1, 1);
  rect(ctx, lit ? '300' : '710', 204, BASE - 34, 2, 1);
}
