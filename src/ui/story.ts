import { CAST, type CastId, type StoryPage } from '../data/stages';
import type { Side } from '../data/units';
import { ART_H, ART_W } from './art';
import { backdrop } from './backdrop';
import { css, frame, makeCanvas, panel, rect, SCREEN_H, SCREEN_W, text, type Ctx } from './gfx';
import { Painter, paletteOf } from './painter';
import { battleSprite, SIDE_COLORS } from './sprites';

const BOX = { y: 150, h: 74 };
const SKIP = { x: 208, w: 44, h: 14 };
/** 1文字を出す時間。 */
const CHAR_MS = 28;
const FACE = 48;
const SIDE_OF: Record<CastId, Side> = { minato: 0, gen: 0, sena: 0, law: 1, vega: 1 };

/** 話し手の顔。宇宙服のヘルメットごしに描く。 */
function face(who: CastId): HTMLCanvasElement {
  const side = SIDE_OF[who];
  const p = new Painter(FACE, FACE, 1, 0, 0);
  if (who === 'minato') {
    // 丸いヘルメットと、大きな通信アンテナ
    p.poly('b', [6, 47, 10, 37, 38, 37, 42, 47]).box('s', 17, 35, 14, 5, 3);
    p.bar('s', 39, 22, 43, 4, 2, 3).disc('r', 43, 4, 2.5);
    p.disc('b', 24, 21, 17).disc('s', 24, 22, 13, 1).disc('g', 24, 22, 11.5, 3);
    p.box('s', 15, 19, 5, 5, 0, false).box('s', 28, 19, 5, 5, 0, false).px('s', 4, 16, 20, 29, 20);
    p.box('s', 20, 29, 8, 1, 0, false);
    p.box('s', 5, 17, 5, 10, 3).bar('s', 8, 27, 17, 33, 2, 3);
  } else if (who === 'gen') {
    // 作業帽とゴーグル、ひげ
    p.poly('b', [3, 47, 8, 38, 40, 38, 45, 47]).hazard(20, 41, 8, 6);
    p.box('b', 11, 15, 26, 22, 4).poly('s', [10, 29, 38, 29, 35, 40, 24, 43, 13, 40], 3);
    p.box('s', 19, 33, 10, 2, 0, false);
    p.disc('g', 18, 23, 5.5, 3).disc('g', 30, 23, 5.5, 3).box('s', 23, 22, 2, 2, 1);
    p.poly('b', [9, 17, 12, 6, 36, 6, 39, 17], 2).box('b', 6, 15, 36, 4, 1).disc('y', 24, 10, 3);
  } else if (who === 'sena') {
    // 飛行帽と額のゴーグル、首に巻いた布
    p.poly('b', [5, 47, 11, 38, 37, 38, 43, 47]).box('s', 14, 16, 20, 20, 4);
    p.poly('b', [9, 34, 9, 15, 15, 6, 33, 6, 39, 15, 39, 34, 33, 36, 33, 19, 15, 19, 15, 36], 1);
    p.box('s', 9, 11, 30, 3, 1).disc('g', 18, 12, 5, 3, 4).disc('g', 30, 12, 5, 3, 4);
    p.box('s', 18, 23, 3, 4, 0, false).box('s', 27, 23, 3, 4, 0, false).px('s', 1, 21, 31, 22, 32, 23, 32, 24, 32, 25, 32, 26, 31);
    p.poly('r', [12, 36, 36, 36, 34, 42, 14, 42]).poly('r', [30, 40, 36, 40, 39, 47, 33, 47]);
  } else if (who === 'vega') {
    // つばのある将校の帽子と、片目の照準器
    p.poly('b', [1, 47, 6, 37, 42, 37, 47, 47]).box('y', 5, 40, 9, 2, 2, false).box('y', 34, 40, 9, 2, 2, false);
    p.box('s', 13, 17, 22, 20, 4).poly('s', [13, 30, 35, 30, 30, 38, 18, 38], 3);
    p.poly('b', [7, 14, 12, 3, 36, 3, 41, 14], 2).box('b', 9, 13, 30, 4, 0).disc('y', 24, 9, 3);
    p.box('s', 17, 22, 5, 2, 0, false).disc('s', 30, 23, 5, 1).disc('g', 30, 23, 3, 2);
    p.box('s', 20, 32, 8, 1, 0, false).px('s', 1, 15, 26, 16, 27, 17, 28);
  } else {
    // 角ばった軍用ヘルメットと、細い赤の目
    p.poly('b', [2, 47, 7, 36, 41, 36, 46, 47]).box('y', 7, 40, 7, 2, 2, false).box('y', 7, 43, 7, 2, 2, false);
    p.poly('b', [9, 36, 8, 14, 15, 5, 33, 5, 40, 14, 39, 36, 30, 41, 18, 41], 2);
    p.poly('s', [11, 17, 37, 17, 35, 27, 24, 30, 13, 27], 0).box('g', 14, 20, 20, 3, 3, false);
    p.box('s', 20, 33, 8, 1, 1, false).box('s', 20, 36, 8, 1, 1, false).box('s', 22, 1, 4, 9, 3);
  }
  const { data } = p.finish();
  const ctx = makeCanvas(FACE, FACE);
  const palette = paletteOf(side);
  data.forEach((v, i) => {
    const c = palette[v];
    if (!c) return;
    ctx.fillStyle = css(c);
    ctx.fillRect(i % FACE, Math.floor(i / FACE), 1, 1);
  });
  return ctx.canvas;
}

/** 面の前後の物語。1ページずつ読み進め、最後に done を呼ぶ。 */
export class Story {
  private index = 0;
  private start: number | null = null;
  private now = 0;
  private back: HTMLCanvasElement | null = null;
  private portrait: HTMLCanvasElement | null = null;

  /** heading は左上に出す見出し。 */
  constructor(private readonly heading: string, private readonly pages: readonly StoryPage[], private readonly done: () => void, private readonly farSide = false) {
    this.open();
  }

  private open(): void {
    const page = this.pages[this.index];
    const side: Side = page.who ? SIDE_OF[page.who] : 0;
    this.start = null;
    this.back = backdrop(page.place, SCREEN_W, BOX.y, SCREEN_W / 2, side, side, this.farSide);
    this.portrait = page.who ? face(page.who) : null;
  }

  private get shownChars(): number {
    return this.start === null ? 0 : Math.floor((this.now - this.start) / CHAR_MS);
  }

  /** 文字を出しきっていなければ全部出し、出ていれば次のページへ。 */
  next(): void {
    const total = this.pages[this.index].lines.join('').length;
    if (this.shownChars < total) {
      this.start = this.now - total * CHAR_MS;
      return;
    }
    if (++this.index < this.pages.length) this.open();
    else this.done();
  }

  skip(): void {
    this.done();
  }

  click(x: number, y: number): void {
    if (x >= SKIP.x - 6 && y < SKIP.h + 8) this.skip();
    else this.next();
  }

  draw(ctx: Ctx, now: number): void {
    this.now = now;
    this.start ??= now;
    const page = this.pages[this.index];
    ctx.drawImage(this.back!, 0, 0);
    const show = page.show ?? [];
    const gap = ART_W + 16;
    show.forEach(([type, side], i) => {
      const x = Math.round(SCREEN_W / 2 + (i - (show.length - 1) / 2) * gap - ART_W / 2);
      ctx.drawImage(battleSprite(type, side, Math.floor(now / 400) % 2).image, x, 104 - ART_H + (i % 2) * 8);
    });
    text(ctx, this.heading, 6, 2, '770');
    rect(ctx, '112', SKIP.x, 1, SKIP.w, SKIP.h);
    frame(ctx, '357', SKIP.x, 1, SKIP.w, SKIP.h);
    text(ctx, 'とばす', SKIP.x + SKIP.w / 2, 2, '777', 'center');

    panel(ctx, 0, BOX.y, SCREEN_W, BOX.h);
    let left = 14;
    if (page.who) {
      const { name, role } = CAST[page.who];
      rect(ctx, '001', 7, BOX.y + 7, FACE + 2, FACE + 2);
      frame(ctx, SIDE_COLORS[SIDE_OF[page.who]].m, 7, BOX.y + 7, FACE + 2, FACE + 2);
      ctx.drawImage(this.portrait!, 8, BOX.y + 8);
      left = 66;
      text(ctx, `${name}（${role}）`, left, BOX.y + 6, '770');
    }
    let rest = this.shownChars;
    const top = BOX.y + (page.who ? 21 : 13);
    page.lines.forEach((line, i) => {
      if (rest > 0) text(ctx, line.slice(0, rest), left, top + i * 14, '777');
      rest -= line.length;
    });
    if (rest >= 0 && Math.floor(now / 400) % 2 === 0) text(ctx, '▼', SCREEN_W - 16, SCREEN_H - 16, '770');
  }
}
