import { makeCanvas, rect, SCREEN_W, type Color } from './gfx';

type Point = readonly [x: number, y: number];
interface Letter { w: number; shapes: readonly (readonly Point[])[] }

/** 高さ34で書いた文字の輪郭。2つ目の形は穴。 */
const LETTERS: Record<string, Letter> = {
  L: { w: 23, shapes: [[[0, 0], [8, 0], [8, 26], [23, 26], [23, 34], [0, 34]]] },
  U: { w: 26, shapes: [[[0, 0], [8, 0], [8, 24], [10, 26], [16, 26], [18, 24], [18, 0], [26, 0], [26, 28], [20, 34], [6, 34], [0, 28]]] },
  N: { w: 26, shapes: [[[0, 0], [8, 0], [18, 18], [18, 0], [26, 0], [26, 34], [18, 34], [8, 16], [8, 34], [0, 34]]] },
  A: { w: 28, shapes: [[[9, 0], [19, 0], [28, 34], [20, 34], [18, 27], [10, 27], [8, 34], [0, 34]], [[14, 8], [16.5, 20], [11.5, 20]]] },
  W: { w: 36, shapes: [[[0, 0], [8, 0], [11, 20], [15, 6], [21, 6], [25, 20], [28, 0], [36, 0], [30, 34], [22, 34], [18, 20], [14, 34], [6, 34]]] },
  R: { w: 26, shapes: [[[0, 0], [20, 0], [26, 6], [26, 15], [21, 20], [26, 34], [17, 34], [13, 21], [8, 21], [8, 34], [0, 34]], [[8, 7], [16, 7], [18, 9], [18, 12], [16, 14], [8, 14]]] },
  S: { w: 26, shapes: [[[6, 0], [26, 0], [26, 8], [10, 8], [8, 10], [8, 12], [10, 13], [20, 13], [26, 19], [26, 28], [20, 34], [0, 34], [0, 26], [16, 26], [18, 24], [18, 22], [16, 21], [6, 21], [0, 15], [0, 6]]] },
};
const WORD = 'LUNAWARS';
const GAP = 2;
const TOP = 2;
const FACE_H = 42;
/** 文字の厚み。右下へ伸びる。 */
const DEPTH = 8;
const LOGO_H = TOP + FACE_H + DEPTH + 2;

/** 正面の色。青みのあるクローム。空、地平線、地面を映した金属のように、途中で一度暗くする。 */
const FACE: readonly Color[] = ['777', '677', '667', '566', '456', '345', '234', '123', '112', '777', '777', '677', '566', '456'];

function inside(shapes: Letter['shapes'], x: number, y: number): boolean {
  let hit = false;
  for (const shape of shapes) shape.forEach(([x1, y1], i) => {
    const [x2, y2] = shape[(i + 1) % shape.length];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) hit = !hit;
  });
  return hit;
}

function draw(): HTMLCanvasElement {
  const ctx = makeCanvas(SCREEN_W, LOGO_H);
  const letters = [...WORD].map((ch) => LETTERS[ch]);
  const width = letters.reduce((sum, l) => sum + l.w + GAP, -GAP);
  const face = new Set<number>();
  const key = (x: number, y: number): number => y * SCREEN_W + x;
  let left = Math.floor((SCREEN_W - width - DEPTH / 2) / 2);
  for (const { w, shapes } of letters) {
    for (let y = 0; y < FACE_H; y++) for (let x = 0; x < w; x++) {
      if (inside(shapes, x + 0.5, ((y + 0.5) * 34) / FACE_H)) face.add(key(left + x, TOP + y));
    }
    left += w + GAP;
  }
  const on = (x: number, y: number): boolean => face.has(key(x, y));

  // 奥から手前へ重ねて厚みにする。下を向いた面は明るく、右を向いた面は暗い
  const each = (f: (x: number, y: number) => void): void => face.forEach((k) => f(k % SCREEN_W, Math.floor(k / SCREEN_W)));
  for (let d = DEPTH; d > 0; d--) {
    const shift = Math.ceil(d / 2);
    each((x, y) => rect(ctx, !on(x, y + 1) ? (d > DEPTH / 2 ? '234' : '345') : d > DEPTH / 2 ? '012' : '123', x + shift, y + d, 1, 1));
  }
  // 正面。縁を斜めに削ったように、左上を光らせ、右下を陰にする
  each((x, y) => {
    const lit = !on(x, y - 1) || !on(x - 1, y);
    const shade = !on(x, y + 1) || !on(x + 1, y);
    const c = lit ? '777' : shade ? '234' : FACE[Math.floor(((y - TOP) * FACE.length) / FACE_H)];
    rect(ctx, c, x, y, 1, 1);
  });
  return ctx.canvas;
}

let logo: HTMLCanvasElement | null = null;

/** 厚みのある金属の「LUNAWARS」。幅は画面いっぱい。 */
export const logoImage = (): HTMLCanvasElement => (logo ??= draw());
