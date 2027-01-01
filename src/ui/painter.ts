import type { Side } from '../data/units';
import type { Color } from './gfx';

/**
 * 図形を重ねてドット絵を作る。画面に依存しないので、テストからも使える。
 * 部品ごとに上を明るく下を暗くし、重なりの境目を暗く縁取る。
 */

/** b 車体  s 鉄  g 窓  y 黄  r 赤 */
export type Material = 'b' | 's' | 'g' | 'y' | 'r';
const MATERIALS: readonly Material[] = ['b', 's', 'g', 'y', 'r'];
const TONES = 5;
export const OUTLINE = 1;

const SHARED: Record<'s' | 'y' | 'r', readonly Color[]> = {
  s: ['111', '222', '333', '555', '777'],
  y: ['771', '771', '771', '771', '771'],
  r: ['710', '710', '710', '710', '710'],
};
const BODY: readonly [readonly Color[], readonly Color[]] = [
  ['310', '520', '640', '751', '774'],
  ['012', '123', '245', '456', '677'],
];
const GLASS: readonly [readonly Color[], readonly Color[]] = [
  ['134', '134', '134', '367', '367'],
  ['710', '710', '710', '742', '742'],
];

/** 添字 0 は透明、1 は縁、2 以降は材質×明るさ。 */
export const paletteOf = (side: Side): readonly (Color | null)[] =>
  [null, '000', ...MATERIALS.flatMap((m) => (m === 'b' ? BODY[side] : m === 'g' ? GLASS[side] : SHARED[m]))];

const indexOf = (m: Material, tone: number): number =>
  2 + MATERIALS.indexOf(m) * TONES + Math.max(0, Math.min(TONES - 1, tone));

export interface Pixels {
  w: number;
  h: number;
  data: Uint8Array;
  /** 弾の出る位置。 */
  muzzle: { x: number; y: number };
}

export class Painter {
  private readonly data: Uint8Array;
  private muzzleAt: { x: number; y: number } | null = null;

  /**
   * @param s 縮尺。地図用の小さな絵も同じ図形から描く。
   * @param f 動きのコマ（0か1）。無限軌道、車輪、足に使う。
   * @param kick 発射の反動で砲身が下がる量。
   */
  constructor(readonly w: number, readonly h: number, readonly s: number, readonly f: number, readonly kick: number) {
    this.data = new Uint8Array(w * h);
  }

  private fill(m: Material, tone: number, inside: (x: number, y: number) => boolean, box: readonly [number, number, number, number], shade = true): void {
    const { w, h, s } = this;
    const x0 = Math.max(1, Math.floor(box[0] * s) - 1);
    const y0 = Math.max(1, Math.floor(box[1] * s) - 1);
    const x1 = Math.min(w - 2, Math.ceil(box[2] * s) + 1);
    const y1 = Math.min(h - 2, Math.ceil(box[3] * s) + 1);
    const at = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && inside((x + 0.5) / s, (y + 0.5) / s);
    const seam: number[] = [];
    // 背の高い車体は、下の4割を一段暗くして厚みを出す
    const fold = m === 'b' && shade && (box[3] - box[1]) * s >= 7 ? (box[1] + (box[3] - box[1]) * 0.6) * s : Infinity;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!at(x, y)) {
        const i = y * w + x;
        if (shade && this.data[i] > OUTLINE && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1))) seam.push(i);
        continue;
      }
      const top = !at(x, y - 1);
      const bottom = !at(x, y + 1);
      const t = !shade || (top && bottom) ? tone : top ? tone + 1 : bottom || y >= fold ? tone - 1 : tone;
      this.data[y * w + x] = indexOf(m, t);
    }
    for (const i of seam) this.data[i] = 2 + Math.floor((this.data[i] - 2) / TONES) * TONES;
  }

  poly(m: Material, pts: readonly number[], tone = 2, shade = true): this {
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    this.fill(m, tone, (x, y) => {
      let hit = false;
      for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
        if (ys[i] > y !== ys[j] > y && x < ((xs[j] - xs[i]) * (y - ys[i])) / (ys[j] - ys[i]) + xs[i]) hit = !hit;
      }
      return hit;
    }, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], shade);
    return this;
  }

  box(m: Material, x: number, y: number, w: number, h: number, tone = 2, shade = true): this {
    return this.poly(m, [x, y, x + w, y, x + w, y + h, x, y + h], tone, shade);
  }

  disc(m: Material, cx: number, cy: number, rx: number, tone = 2, ry = rx, shade = true): this {
    this.fill(m, tone, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, [cx - rx, cy - ry, cx + rx, cy + ry], shade);
    return this;
  }

  /** 太さ t の棒。 */
  bar(m: Material, x0: number, y0: number, x1: number, y1: number, t: number, tone = 2, shade = true): this {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * (t / 2);
    const ny = ((x1 - x0) / len) * (t / 2);
    return this.poly(m, [x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny], tone, shade);
  }

  /** 砲身。反動で根元へ下がり、先端が弾の出る位置になる。 */
  gun(x0: number, y0: number, x1: number, y1: number, t = 2, brake = true): this {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const k = this.kick;
    const ex = x1 - ux * k;
    const ey = y1 - uy * k;
    this.bar('s', x0, y0, ex, ey, t, 3);
    if (brake) this.bar('s', ex - ux * 3, ey - uy * 3, ex, ey, t + 1.6, 3);
    this.muzzleAt ??= { x: x1 * this.s, y: y1 * this.s };
    return this;
  }

  muzzle(x: number, y: number): this {
    this.muzzleAt = { x: x * this.s, y: y * this.s };
    return this;
  }

  /** 無限軌道。(x0, y) から x1 まで、高さ h。 */
  track(x0: number, x1: number, y: number, h: number): this {
    const r = h / 2;
    const cy = y + r;
    const inside = (g: number) => (px: number, py: number) => {
      const cx = Math.max(x0 + r, Math.min(x1 - r, px));
      return (px - cx) ** 2 + (py - cy) ** 2 <= (r - g) ** 2;
    };
    this.fill('s', 2, inside(0), [x0, y, x1, y + h]);
    this.fill('s', 0, inside(1.3), [x0, y, x1, y + h], false);
    // 履板の刻みが流れて見えるよう、コマごとに半分ずらす
    for (let x = x0 + 1 + this.f * 2; x < x1; x += 4) {
      this.px('s', 4, x, y);
      this.px('s', 0, x1 + x0 - x, y + h - 1 / this.s);
    }
    const n = Math.max(2, Math.round((x1 - x0) / (h * 0.85)));
    for (let i = 0; i < n; i++) {
      const cx = x0 + r + ((x1 - x0 - h) * i) / (n - 1);
      this.disc('s', cx, cy, r - 1.5, 2);
      if (this.s >= 1) this.px('s', 4, cx - 0.5 + (this.f ? 0 : -1), cy - 0.5);
    }
    return this;
  }

  wheel(cx: number, cy: number, r: number, hub: Material = 's'): this {
    this.disc('s', cx, cy, r, 1);
    this.disc(hub, cx, cy, r * 0.5, 3);
    const d = r * 0.75;
    const a = this.f * 0.8 + 0.4;
    for (let i = 0; i < 4; i++) {
      const b = a + (i * Math.PI) / 2;
      this.px('s', 3, cx + Math.cos(b) * d, cy + Math.sin(b) * d);
    }
    return this;
  }

  /** 下向きの噴射口と炎。(cx, y) から高さ h、裾の幅 w。炎はコマごとに伸び縮みする。 */
  jet(cx: number, y: number, w: number, h: number): this {
    const r = w / 2;
    const end = y + h;
    const len = this.f ? 6 : 4;
    this.poly('r', [cx - r + 0.5, end, cx + r - 0.5, end, cx + 0.5, end + len, cx - 0.5, end + len], 2, false);
    this.poly('y', [cx - r + 1.8, end, cx + r - 1.8, end, cx + 0.5, end + len - 2, cx - 0.5, end + len - 2], 2, false);
    return this.poly('s', [cx - r * 0.6, y, cx + r * 0.6, y, cx + r, end, cx - r, end], 2);
  }

  /** 1ドットずつ置く。 */
  px(m: Material, tone: number, ...xy: number[]): this {
    for (let i = 0; i < xy.length; i += 2) {
      const x = Math.floor(xy[i] * this.s);
      const y = Math.floor(xy[i + 1] * this.s);
      if (x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1) this.data[y * this.w + x] = indexOf(m, tone);
    }
    return this;
  }

  /** 危険を示す黄と黒のしま。 */
  hazard(x: number, y: number, w: number, h: number): this {
    const { s } = this;
    for (let j = Math.round(y * s); j < Math.round((y + h) * s); j++) {
      for (let i = Math.round(x * s); i < Math.round((x + w) * s); i++) {
        this.px((i + j) % 4 < 2 ? 'y' : 's', (i + j) % 4 < 2 ? 2 : 0, (i + 0.5) / s, (j + 0.5) / s);
      }
    }
    return this;
  }

  /** 外側に黒い縁を付けて仕上げる。 */
  finish(): Pixels {
    const { w, h } = this;
    const out = this.data.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (this.data[y * w + x]) continue;
      const near = (dx: number, dy: number) => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && this.data[(y + dy) * w + x + dx] > 0;
      if (near(1, 0) || near(-1, 0) || near(0, 1) || near(0, -1)) out[y * w + x] = OUTLINE;
    }
    return { w, h, data: out, muzzle: this.muzzleAt ?? { x: w / 2, y: h / 2 } };
  }
}
