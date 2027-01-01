import type { TerrainId } from '../data/terrain';
import type { Side } from '../data/units';
import { css, makeCanvas, noise, type Color } from './gfx';
import { SIDE_COLORS } from './sprites';

/** 地平線の高さ。 */
export const SKY = 46;

/** 戦闘画面の背景。右の軍の空には地球が浮かぶ。cx は止まったときの画面の中央、owner は司令塔や工場の持ち主。farSide は地球の見えない月の裏側。 */
export function backdrop(t: TerrainId, w: number, h: number, cx: number, side: Side, owner: Side | null, farSide = false): HTMLCanvasElement {
  const ctx = makeCanvas(w, h);
  const plot = (x: number, y: number, c: Color): void => {
    ctx.fillStyle = css(c);
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  };
  const box = (c: Color, x: number, y: number, bw: number, bh: number): void => {
    ctx.fillStyle = css(c);
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(bw), Math.round(bh));
  };

  // 空
  box('000', 0, 0, w, SKY);
  for (let i = 0; i < 46; i++) {
    const n = noise(i, side, 61);
    plot(noise(i, side, 62) * w, noise(i, side, 63) * (SKY - 4), n > 0.85 ? '777' : n > 0.45 ? '446' : '224');
  }
  if (side === 1 && !farSide) earth(plot, cx + 42, 15, 11);

  // 遠くの稜線。左上から日が当たる
  const ridge = (base: number, amp: number, salt: number, lit: Color, body: Color, shade: Color): void => {
    let prev = 0;
    for (let x = 0; x < w; x++) {
      const k = x / 13;
      const i = Math.floor(k);
      const a = noise(i, salt, 64);
      const b = noise(i + 1, salt, 64);
      const top = Math.round(base - amp * (a + (b - a) * (k - i)) - noise(x, salt, 65) * 1.2);
      const rising = x > 0 && top < prev;
      for (let y = top; y <= SKY; y++) plot(x, y, y === top ? (rising || top === prev ? lit : body) : noise(x, y, 66) < 0.15 || !rising ? shade : body);
      prev = top;
    }
  };
  if (t === 'mountain') {
    ridge(SKY - 2, 26, side + 3, '555', '333', '222');
    for (let i = 0; i < 5; i++) peak(plot, 6 + i * (w / 4.4) + noise(i, side, 67) * 10, 8 + noise(i, side, 68) * 12, SKY);
  } else ridge(SKY, 13, side + 1, '444', '222', '111');

  // 地面。手前ほど粒を大きくして奥行きを出す
  const [base, dark, light]: readonly [Color, Color, Color] =
    t === 'waste' ? ['322', '211', '433'] : t === 'valley' ? ['112', '001', '223'] : t === 'mountain' ? ['222', '111', '333'] : ['333', '222', '444'];
  box(base, 0, SKY, w, h - SKY);
  box(light, 0, SKY, w, 1);
  for (let y = SKY + 2; y < h; y++) {
    const depth = (y - SKY) / (h - SKY);
    const len = 1 + Math.floor(depth * 4);
    for (let x = 0; x < w; x += len) {
      const n = noise(x, y, 69);
      if (n < 0.07) box(dark, x, y, len + 1, 1);
      else if (n > 0.955) box(light, x, y, len, 1);
    }
  }
  const pits = t === 'waste' ? 13 : t === 'plain' ? 5 : t === 'hill' ? 3 : 0;
  for (let i = 0; i < pits; i++) {
    const depth = (i + noise(i, side, 70)) / pits;
    pit(plot, noise(i, side, 71) * w, SKY + 6 + depth * (h - SKY - 12), 4 + depth * 9, light, dark);
  }

  if (t === 'hill') {
    for (const [mx, rx, ry] of [[w * 0.2, 44, 15], [w * 0.75, 58, 20]]) {
      for (let x = Math.max(0, Math.floor(mx - rx)); x < Math.min(w, mx + rx); x++) {
        const top = SKY + 4 - Math.round(ry * Math.sqrt(1 - ((x - mx) / rx) ** 2));
        for (let y = top; y < SKY + 4; y++) plot(x, y, y === top ? '666' : x > mx + rx * 0.35 ? '333' : noise(x, y, 72) < 0.1 ? '333' : '444');
      }
    }
  }
  if (t === 'waste') for (let i = 0; i < 12; i++) {
    const y = SKY + 8 + noise(i, side, 73) * (h - SKY - 14);
    const x = noise(i, side, 74) * w;
    box('544', x, y - 2, 4, 1); box('433', x - 1, y - 1, 6, 2); box('211', x - 1, y + 1, 7, 1);
  }
  if (t === 'valley') {
    // 両側の崖が上から迫る
    for (let y = 4; y < h; y++) {
      const edge = 14 + noise(Math.floor(y / 5), side, 75) * 9 - Math.max(0, y - SKY) * 0.12;
      for (let x = 0; x < edge; x++) {
        const c: Color = x > edge - 2 ? '555' : noise(x >> 1, y, 76) < 0.25 ? '222' : '333';
        plot(x, y, c);
        plot(w - 1 - x, y, x > edge - 2 ? '222' : noise(x, y >> 1, 77) < 0.3 ? '111' : '222');
      }
    }
  }
  if (t === 'road' || t === 'bridge') {
    const top = SKY + (t === 'bridge' ? 8 : 20);
    const bottom = t === 'bridge' ? h - 4 : h - 6;
    if (t === 'bridge') box('001', 0, SKY + 1, w, h - SKY);
    box('444', 0, top, w, bottom - top);
    box('666', 0, top, w, 1);
    box('233', 0, bottom, w, 2);
    for (let i = 0; i < 160; i++) box(i % 2 ? '333' : '555', noise(i, side, 78) * w, top + 2 + noise(i, side, 79) * (bottom - top - 4), 2, 1);
    const mid = Math.round((top + bottom) / 2);
    for (let x = 4; x < w; x += 22) box('771', x, mid, 12, 2);
    if (t === 'bridge') {
      for (let x = 2; x < w; x += 14) { box('666', x, top - 8, 2, 8); box('333', x + 2, top - 8, 1, 8); }
      box('777', 0, top - 8, w, 1); box('444', 0, top - 5, w, 1);
    }
  }
  if (t === 'camp') camp(box, plot, cx, owner ?? side);
  if (t === 'factory') factory(box, cx - 38, owner);
  return ctx.canvas;
}

export type Plot = (x: number, y: number, c: Color) => void;
type Box = (c: Color, x: number, y: number, w: number, h: number) => void;

export function earth(plot: Plot, cx: number, cy: number, r: number): void {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (Math.hypot(x, y) > r + 0.2) continue;
    const night = Math.hypot(x + 6, y + 4) > r + 2;
    const land = Math.sin(x * 0.55 + 1) + Math.cos(y * 0.7 + x * 0.25) > 0.9;
    const cloud = noise((x + 20) >> 2, y + 20, 80) > 0.78;
    plot(cx + x, cy + y, night ? (land ? '011' : '002') : cloud ? '777' : land ? '253' : Math.hypot(x, y) > r - 1 ? '467' : '136');
  }
}

function peak(plot: Plot, cx: number, top: number, bottom: number): void {
  for (let y = Math.floor(top); y <= bottom; y++) {
    const half = (y - top) * 0.72 + noise(y, Math.floor(cx), 81) * 2;
    const crest = Math.sin(y * 0.7 + cx) * 1.8;
    for (let x = Math.ceil(-half); x <= half; x++) {
      const lit = x < crest;
      plot(cx + x, y, x <= -half + 1 ? '666' : lit ? (y < top + 6 ? '777' : noise(cx + x, y, 82) < 0.22 ? '433' : '554') : noise(cx + x, y, 83) < 0.25 ? '322' : '211');
    }
  }
}

/** 奥行きでつぶれて見えるクレーター。 */
function pit(plot: Plot, cx: number, cy: number, r: number, light: Color, dark: Color): void {
  const ry = r * 0.38;
  for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(r); x <= r; x++) {
    const d = Math.hypot(x / r, y / ry);
    if (d <= 1) plot(cx + x, cy + y, d > 0.72 ? (y > 0 ? '555' : light) : y < 0 ? '111' : dark);
  }
}

function camp(box: Box, plot: Plot, cx: number, owner: Side): void {
  const c = SIDE_COLORS[owner];
  for (let y = -30; y <= 4; y++) for (let x = -34; x <= 34; x++) {
    const d = Math.hypot(x / 34, (y - 4) / 34);
    if (d > 1) continue;
    const seam = x % 11 === 0 || (y + 30) % 10 === 0;
    plot(cx + x, SKY + y, d > 0.95 ? c.l : seam ? c.d : x < -6 ? c.l : x < 14 ? c.m : c.d);
  }
  box('333', cx - 40, SKY - 4, 80, 8); box('666', cx - 40, SKY - 4, 80, 1);
  for (let i = 0; i < 9; i++) box(i % 3 === 1 ? '222' : '771', cx - 36 + i * 8.5, SKY - 1, 4, 2);
  box('666', cx, 2, 1, 14); box(c.m, cx + 1, 2, 11, 6); box(c.l, cx + 1, 2, 11, 1);
}

function factory(box: Box, x: number, owner: Side | null): void {
  const c = owner === null ? { d: '333', m: '555', l: '666' } : SIDE_COLORS[owner];
  for (const cx of [54, 64]) { box('444', x + cx, 4, 6, 28); box('666', x + cx, 4, 1, 28); box('720', x + cx, 4, 6, 2); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 12; j++) {
    box(j < 2 ? c.l : c.m, x + i * 19, 20 + j, 19 * ((j + 1) / 12), 1);
    box(c.d, x + i * 19 + 19 * ((j + 1) / 12) - 1, 20 + j, 1, 1);
  }
  box('444', x, 32, 76, SKY - 29); box('666', x, 32, 76, 1); box('222', x, SKY + 2, 76, 1);
  for (let i = 0; i < 5; i++) box('771', x + 4 + i * 7, 36, 4, 3);
  box('111', x + 44, 36, 24, SKY - 33);
  for (let y = 37; y < SKY + 2; y += 2) box('222', x + 44, y, 24, 1);
}
