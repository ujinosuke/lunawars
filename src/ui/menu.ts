import { frame, panel, rect, SCREEN_H, SCREEN_W, text, textWidth, type Ctx } from './gfx';

export interface MenuItem {
  label: string;
  run: () => void;
}

const LINE = 13;

/** 画面中央か指定位置に出す小窓。lines は説明文、items は選択肢。 */
export class Menu {
  index = 0;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;

  constructor(
    readonly lines: readonly string[],
    readonly items: readonly MenuItem[],
    readonly onCancel: (() => void) | null,
    at?: { x: number; y: number },
  ) {
    this.w = Math.max(...lines.map(textWidth), ...items.map((i) => textWidth(i.label) + 10)) + 16;
    this.h = (lines.length + items.length) * LINE + 10 + (lines.length > 0 ? 3 : 0);
    const clamp = (v: number, max: number) => Math.round(Math.max(2, Math.min(max - 2, v)));
    this.x = clamp(at?.x ?? (SCREEN_W - this.w) / 2, SCREEN_W - this.w);
    this.y = clamp(at?.y ?? (SCREEN_H - this.h) / 2, SCREEN_H - this.h);
  }

  private itemY(i: number): number {
    return this.y + 5 + this.lines.length * LINE + (this.lines.length > 0 ? 3 : 0) + i * LINE;
  }

  itemAt(x: number, y: number): number {
    if (x < this.x || x >= this.x + this.w) return -1;
    return this.items.findIndex((_, i) => y >= this.itemY(i) && y < this.itemY(i) + LINE);
  }

  move(delta: number): void {
    this.index = (this.index + delta + this.items.length) % this.items.length;
  }

  draw(ctx: Ctx): void {
    panel(ctx, this.x, this.y, this.w, this.h);
    this.lines.forEach((l, i) => text(ctx, l, this.x + 8, this.y + 5 + i * LINE, i === 0 ? '770' : '777'));
    this.items.forEach((item, i) => {
      const y = this.itemY(i);
      if (i === this.index) {
        rect(ctx, '135', this.x + 4, y, this.w - 8, LINE);
        frame(ctx, '357', this.x + 4, y, this.w - 8, LINE);
      }
      text(ctx, item.label, this.x + 13, y, i === this.index ? '777' : '566');
    });
  }
}
