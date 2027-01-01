import { frame, panel, rect, SCREEN_H, SCREEN_W, text, textWidth, type Ctx } from './gfx';

export interface MenuItem {
  label: string;
  /** 右端に寄せて書く補足。 */
  detail?: string;
  /** 部隊の絵。 */
  icon?: HTMLCanvasElement;
  run: () => void;
}

const LINE = 13;
/** 一度に見せる項目の数。これより多いと上下に送る。 */
const VISIBLE = 9;

/** 画面中央か指定位置に出す小窓。lines は説明文、items は選択肢。 */
export class Menu {
  index = 0;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  private readonly row: number;
  private top = 0;

  constructor(
    readonly lines: readonly string[],
    readonly items: readonly MenuItem[],
    readonly onCancel: (() => void) | null,
    place?: { x: number; y: number } | ((w: number, h: number) => { x: number; y: number }),
  ) {
    this.w = Math.max(...lines.map(textWidth), ...items.map((i) => textWidth(i.label) + 10 + (i.icon ? 24 : 0) + (i.detail ? textWidth(i.detail) + 8 : 0))) + 16;
    this.row = items.some((i) => i.icon) ? 18 : LINE;
    this.h = lines.length * LINE + Math.min(VISIBLE, items.length) * this.row + 10 + (lines.length > 0 ? 3 : 0) + (items.length > VISIBLE ? 9 : 0);
    const at = typeof place === 'function' ? place(this.w, this.h) : place;
    const clamp = (v: number, max: number) => Math.round(Math.max(2, Math.min(max - 2, v)));
    this.x = clamp(at?.x ?? (SCREEN_W - this.w) / 2, SCREEN_W - this.w);
    this.y = clamp(at?.y ?? (SCREEN_H - this.h) / 2, SCREEN_H - this.h);
  }

  private itemY(i: number): number {
    return this.y + 5 + this.lines.length * LINE + (this.lines.length > 0 ? 3 : 0) + (i - this.top) * this.row;
  }

  itemAt(x: number, y: number): number {
    if (x < this.x || x >= this.x + this.w) return -1;
    return this.items.findIndex((_, i) => this.shown(i) && y >= this.itemY(i) && y < this.itemY(i) + this.row);
  }

  contains(x: number, y: number): boolean {
    return x >= this.x && x < this.x + this.w && y >= this.y && y < this.y + this.h;
  }

  private shown(i: number): boolean {
    return i >= this.top && i < this.top + VISIBLE;
  }

  move(delta: number): void {
    this.index = (this.index + delta + this.items.length) % this.items.length;
    this.top = Math.max(this.index - VISIBLE + 1, Math.min(this.top, this.index));
  }

  /** i を選び、見える位置まで送る。 */
  select(i: number): void {
    this.index = i;
    this.move(0);
  }

  /** 見えている範囲を送る。 */
  scroll(delta: number): void {
    this.top = Math.max(0, Math.min(Math.max(0, this.items.length - VISIBLE), this.top + delta));
    this.index = Math.max(this.top, Math.min(this.top + VISIBLE - 1, this.index, this.items.length - 1));
  }

  /** 上下の端の ▲▼ を押したときの送り方。 */
  arrowAt(x: number, y: number): number {
    if (this.items.length <= VISIBLE || x < this.x || x >= this.x + this.w) return 0;
    if (y < this.itemY(this.top) && y >= this.itemY(this.top) - LINE) return -VISIBLE + 1;
    return y >= this.itemY(this.top + VISIBLE) && y < this.y + this.h + 6 ? VISIBLE - 1 : 0;
  }

  draw(ctx: Ctx): void {
    panel(ctx, this.x, this.y, this.w, this.h);
    this.lines.forEach((l, i) => text(ctx, l, this.x + 8, this.y + 5 + i * LINE, i === 0 ? '770' : '777'));
    this.items.forEach((item, i) => {
      if (!this.shown(i)) return;
      const y = this.itemY(i);
      const color = i === this.index ? '777' : '566';
      const ty = y + Math.floor((this.row - LINE) / 2);
      if (i === this.index) {
        rect(ctx, '135', this.x + 4, y, this.w - 8, this.row);
        frame(ctx, '357', this.x + 4, y, this.w - 8, this.row);
      }
      if (item.icon) ctx.drawImage(item.icon, this.x + 6, y);
      text(ctx, item.label, this.x + (item.icon ? 32 : 13), ty, color);
      if (item.detail) text(ctx, item.detail, this.x + this.w - 8, ty, color, 'right');
    });
    if (this.top > 0) text(ctx, '▲', this.x + this.w - 14, this.itemY(this.top) - LINE, '770');
    if (this.top + VISIBLE < this.items.length) text(ctx, '▼', this.x + this.w - 14, this.y + this.h - LINE, '770');
  }
}
