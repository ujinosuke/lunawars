import { STAGES } from '../data/stages';
import { earth } from './backdrop';
import { css, frame, makeCanvas, noise, panel, rect, SCREEN_H, SCREEN_W, text, textWidth, type Color, type Ctx } from './gfx';
import { DITHER } from './moonscape';

/** 下の、面の名前を出す窓。 */
const BOX = { y: 178, h: 46 };
/** 前の面から線が伸びる時間。 */
const TRAVEL_MS = 900;

/** 昼の表側と、夜の裏側の色。暗い順。 */
const DAY: readonly Color[] = ['000', '111', '222', '333', '444', '555', '666', '777'];
const NIGHT: readonly Color[] = ['000', '001', '112', '123', '234', '345', '456', '567'];

/** 山 [x, y, 高さ, 横の半径]。 */
const PEAKS: readonly (readonly [number, number, number, number])[] = [
  [8, 138, 15, 18], [38, 152, 10, 14], [68, 146, 15, 20], [90, 142, 10, 15], [36, 130, 9, 12],
  [84, 82, 14, 15], [110, 76, 18, 17], [116, 94, 16, 16], [100, 104, 9, 13], [40, 58, 9, 16], [8, 60, 10, 15],
  [186, 104, 20, 18], [220, 96, 17, 16], [188, 124, 12, 16], [184, 64, 22, 14], [212, 62, 24, 15], [228, 56, 13, 17],
  [248, 92, 12, 14], [146, 60, 9, 14], [108, 54, 8, 14], [248, 146, 13, 17], [140, 116, 8, 15],
];
/** クレーター [x, y, 横の半径]。 */
const CRATERS: readonly (readonly [number, number, number])[] = [
  [120, 150, 25], [56, 106, 11], [14, 84, 9], [136, 88, 11], [222, 162, 15], [150, 132, 9], [186, 82, 9],
  [60, 70, 8], [104, 126, 8], [190, 166, 9], [12, 170, 11], [76, 168, 12], [244, 60, 6], [164, 110, 11], [216, 120, 8], [138, 172, 9],
];
/** 谷 [x0, y0, x1, y1]。 */
const RIFTS: readonly (readonly [number, number, number, number])[] = [
  [0, 120, 20, 112], [20, 112, 40, 98], [40, 98, 46, 88],
  [220, 134, 232, 126], [232, 126, 255, 122], [216, 112, 230, 110], [230, 110, 255, 104],
];

/** 月の丸みに沿った地平線。 */
const horizon = (x: number): number => 40 + Math.round(((x - 128) / 128) ** 2 * 9);
/** 昼と夜の境目。 */
const dawn = (y: number): number => 156 - (y - 76) * 0.24;

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);

function wave(x: number, y: number, size: number, salt: number): number {
  const i = Math.floor(x / size);
  const j = Math.floor(y / size);
  const u = smooth(x / size - i);
  const v = smooth(y / size - j);
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  return mix(mix(noise(i, j, salt), noise(i + 1, j, salt), u), mix(noise(i, j + 1, salt), noise(i + 1, j + 1, salt), u), v);
}

/** 斜めから見ているので、縦の距離は2倍に数える。 */
const far = (x: number, y: number, cx: number, cy: number): number => Math.hypot(x - cx, (y - cy) * 2);

function height(x: number, y: number): number {
  let h = wave(x, y * 2, 22, 140) * 4 + wave(x, y * 2, 7, 141) * 1.6;
  let top = 0;
  for (const [cx, cy, peak, r] of PEAKS) {
    const d = far(x, y, cx, cy) / r;
    // 尾根と沢が放射状に走る
    if (d < 1.3) top = Math.max(top, peak * (1 - d / 1.3) * (0.8 + 0.3 * Math.sin(Math.atan2((y - cy) * 2, x - cx) * 5 + cx)) + (wave(x, y * 2, 5, 142) - 0.5) * 4 * clamp(2 - d * 1.6));
  }
  h += Math.max(0, top);
  for (const [cx, cy, r] of CRATERS) {
    const d = far(x, y, cx, cy) / r;
    if (d < 1) h += -r * 0.3 * (1 - d ** 4) + r * 0.2 * d ** 6;
    else if (d < 1.5) h += r * 0.2 * (1 - (d - 1) * 2) ** 2;
  }
  for (const [x0, y0, x1, y1] of RIFTS) {
    const t = clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0) * 4) / ((x1 - x0) ** 2 + (y1 - y0) ** 2 * 4));
    const d = far(x, y, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) + wave(x, y, 5, 143) * 3;
    if (d < 8) h -= 9 * clamp((8 - d) / 4);
  }
  // 面の場所は平らにならす
  for (const { spot } of STAGES) h *= smooth(clamp((far(x, y, ...spot) - 3) / 11));
  return h;
}

function terrain(ctx: Ctx): void {
  for (let x = 0; x < SCREEN_W; x++) for (let y = horizon(x), last = SCREEN_H; y < BOX.y + 12; y++) {
    const h = height(x, y);
    // 光は左の奥から差す
    const slope = (h - height(x - 1, y)) * 1.5 - (height(x, y + 1) - h) * 0.5;
    const night = smooth(clamp((x - dawn(y) + 12) / 24));
    const light = 3.1 + Math.max(-2.6, Math.min(2.9, slope * 1.5)) + h * 0.05 + (noise(x, y, 144) - 0.5) * 0.5 - night * 0.7 + (y === horizon(x) ? 1.5 : 0);
    const dither = DITHER[(y & 3) * 4 + (x & 3)] / 16;
    const tone = Math.max(0, Math.min(7, Math.floor(light + dither)));
    const sy = Math.round(y - h);
    // 奥から手前へ重ねる。下り坂では、前の行とのすき間も埋める
    const top = Math.min(sy, last + 1);
    rect(ctx, (night > dither ? NIGHT : DAY)[tone], x, top, 1, Math.max(sy, y) - top + 1);
    last = sy;
  }
}

/** 面の場所のそばに立つ、目印の建物。x, y は面の場所。 */
const LANDMARKS: Partial<Record<number, (ctx: Ctx, x: number, y: number) => void>> = {
  // 坑道の入口
  1: (ctx, x, y) => { rect(ctx, '555', x - 15, y - 9, 9, 8); rect(ctx, '777', x - 15, y - 9, 9, 1); rect(ctx, '000', x - 13, y - 6, 5, 5); },
  // 操車場の車庫と線路
  4: (ctx, x, y) => {
    for (const dx of [7, 14]) { rect(ctx, '456', x + dx, y - 6, 6, 5); rect(ctx, '677', x + dx, y - 7, 6, 1); rect(ctx, '123', x + dx + 2, y - 4, 2, 3); }
    for (let i = 0; i < 24; i += 2) rect(ctx, '321', x + 2 + i, y + 2, 1, 3);
    rect(ctx, '666', x + 2, y + 3, 24, 1);
  },
  // 氷
  5: (ctx, x, y) => { for (const [dx, dy, w] of [[-14, -3, 7], [-10, 3, 9], [7, 2, 8], [8, -4, 5]]) { rect(ctx, '467', x + dx, y + dy, w, 2); rect(ctx, '777', x + dx + 1, y + dy, w - 3, 1); } },
  // 太陽の鏡
  6: (ctx, x, y) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { rect(ctx, '257', x + 6 + i * 5 - j * 2, y - 5 + j * 5, 4, 2); rect(ctx, '677', x + 6 + i * 5 - j * 2, y - 5 + j * 5, 2, 1); } },
  // 都市ルナリアと宇宙港
  8: (ctx, x, y) => {
    for (const [dx, r] of [[-16, 6], [-8, 4], [9, 5]]) for (let j = 0; j < r; j++) {
      const half = Math.round(Math.sqrt(r * r - j * j));
      rect(ctx, '456', x + dx - half, y - j, half * 2, 1);
      rect(ctx, '677', x + dx - half, y - j, Math.ceil(half * 0.7), 1);
      if (j === 1) for (let i = 1 - half; i < half - 1; i += 2) rect(ctx, '772', x + dx + i, y - j, 1, 1);
    }
    rect(ctx, '345', x + 16, y - 10, 2, 11); rect(ctx, '710', x + 16, y - 11, 2, 1);
  },
  // 五つの炉
  10: (ctx, x, y) => { for (let i = 0; i < 5; i++) { const cx = x - 14 + i * 6; rect(ctx, '345', cx, y - 11, 4, 6); rect(ctx, '456', cx, y - 11, 1, 6); rect(ctx, '740', cx, y - 12, 4, 1); rect(ctx, '762', cx + 1, y - 12, 2, 1); } },
  // 航空基地の滑走路
  12: (ctx, x, y) => { rect(ctx, '123', x - 16, y + 4, 30, 4); for (let i = 0; i < 28; i += 5) rect(ctx, '772', x - 15 + i, y + 6, 2, 1); },
  // 鉄の門
  14: (ctx, x, y) => { for (const dx of [-8, 5]) { rect(ctx, '345', x + dx, y - 12, 4, 10); rect(ctx, '567', x + dx, y - 12, 4, 1); rect(ctx, '710', x + dx + 1, y - 10, 2, 1); } rect(ctx, '234', x - 4, y - 9, 9, 3); rect(ctx, '456', x - 4, y - 9, 9, 1); },
  // 最後の砲台
  16: (ctx, x, y) => { for (let i = 0; i < 12; i++) { rect(ctx, '666', x - 9 - i, y - 6 - (i >> 1), 2, 1); rect(ctx, '222', x - 9 - i, y - 5 - (i >> 1), 2, 2); } rect(ctx, '444', x - 12, y - 5, 8, 5); rect(ctx, '666', x - 12, y - 5, 8, 1); rect(ctx, '710', x - 9, y - 3, 2, 1); },
};

function draw(): HTMLCanvasElement {
  const ctx = makeCanvas(SCREEN_W, SCREEN_H);
  rect(ctx, '000', 0, 0, SCREEN_W, SCREEN_H);
  for (let i = 0; i < 60; i++) {
    const n = noise(i, 0, 145);
    rect(ctx, n > 0.85 ? '777' : n > 0.45 ? '446' : '224', Math.floor(noise(i, 0, 146) * SCREEN_W), Math.floor(noise(i, 0, 147) * 46), 1, 1);
  }
  earth((x, y, c) => { ctx.fillStyle = css(c); ctx.fillRect(x, y, 1, 1); }, 88, 17, 10);
  terrain(ctx);
  STAGES.forEach(({ spot }, i) => LANDMARKS[i + 1]?.(ctx, ...spot));
  return ctx.canvas;
}

let image: HTMLCanvasElement | null = null;

/** 面の場所の丸い印。(x, y) が中心。 */
function dot(ctx: Ctx, x: number, y: number, body: Color, light: Color): void {
  rect(ctx, '000', x - 2, y - 3, 5, 7);
  rect(ctx, '000', x - 3, y - 2, 7, 5);
  rect(ctx, body, x - 1, y - 2, 3, 5);
  rect(ctx, body, x - 2, y - 1, 5, 3);
  rect(ctx, light, x - 1, y - 1, 1, 1);
}

/** a から b までの線の、t（0〜1）まで。 */
function route(ctx: Ctx, a: readonly [number, number], b: readonly [number, number], t: number): void {
  const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  const each = (c: Color, size: number, shift: number): void => {
    for (let i = 0; i <= n * t; i++) rect(ctx, c, Math.round(a[0] + ((b[0] - a[0]) * i) / n) + shift, Math.round(a[1] + ((b[1] - a[1]) * i) / n) + shift, size, size);
  };
  each('000', 3, -1);
  each('771', 1, 0);
}

/** 面の始まりに、月の全体のどこで戦うかを示す画面。 */
export class OperationMap {
  private start: number | null = null;
  private now = 0;
  private readonly name: HTMLCanvasElement;

  /** index は 0 から数えた面の番号。 */
  constructor(private readonly index: number, private readonly done: () => void) {
    const { name } = STAGES[index].map;
    const ctx = makeCanvas(textWidth(name), 12);
    text(ctx, name, 0, 0, '777');
    this.name = ctx.canvas;
  }

  /** 前の面からの道のりを、どこまで進んだか。 */
  private get progress(): number {
    return this.index === 0 ? 1 : this.start === null ? 0 : clamp((this.now - this.start) / TRAVEL_MS);
  }

  /** 線が伸びている途中なら着いたところまで進め、着いていれば面を始める。 */
  next(): void {
    if (this.progress < 1) this.start = this.now - TRAVEL_MS;
    else this.done();
  }

  skip(): void {
    this.done();
  }

  click(_x: number, _y: number): void {
    this.next();
  }

  draw(ctx: Ctx, now: number): void {
    this.now = now;
    this.start ??= now;
    const { index, progress } = this;
    ctx.drawImage((image ??= draw()), 0, 0);

    const spots = STAGES.map((s) => s.spot);
    for (let i = 1; i <= index; i++) route(ctx, spots[i - 1], spots[i], i === index ? progress : 1);
    spots.forEach(([x, y], i) => {
      if (i < index) dot(ctx, x, y, '257', '777'); // 取り返した場所
      else if (i > index || progress < 1) dot(ctx, x, y, '333', '555');
    });
    if (progress === 1) {
      // 今いる場所。広がる輪と、立てた旗
      const [x, y] = spots[index];
      const r = 4 + (Math.floor(now / 90) % 12);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        rect(ctx, r < 11 ? '771' : '740', Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.5), 1, 1);
      }
      dot(ctx, x, y, '710', '776');
      rect(ctx, '000', x - 1, y - 20, 3, 19);
      rect(ctx, '777', x, y - 19, 1, 18);
      const wave = Math.floor(now / 300) % 2;
      rect(ctx, '000', x + 1, y - 20, 13, 10);
      rect(ctx, '710', x + 1, y - 19, 11, 7);
      rect(ctx, '742', x + 1, y - 19, 11, 1);
      rect(ctx, '400', x + 5 + wave * 3, y - 18, 1, 6);
    }

    panel(ctx, 4, 4, textWidth('作戦地図') + 12, 18);
    text(ctx, '作戦地図', 10, 7, '770');
    text(ctx, '月の裏側', SCREEN_W - 6, 7, '456', 'right');

    rect(ctx, '000', 0, BOX.y - 1, SCREEN_W, 1);
    panel(ctx, 0, BOX.y, SCREEN_W, BOX.h);
    text(ctx, `第${index + 1}面`, 12, BOX.y + 9, '770');
    text(ctx, `全${STAGES.length}面`, 12, BOX.y + 24, '456');
    frame(ctx, '245', 54, BOX.y + 7, 1, BOX.h - 14);
    const w = this.name.width * 2;
    ctx.drawImage(this.name, Math.round(147 - w / 2), BOX.y + 11, w, 24);
    if (progress === 1 && Math.floor(now / 400) % 2 === 0) text(ctx, '▼', SCREEN_W - 16, SCREEN_H - 16, '770');
  }
}
