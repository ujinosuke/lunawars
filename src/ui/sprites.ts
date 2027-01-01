import type { Side, UnitTypeId } from '../data/units';
import { css, makeCanvas, type Color } from './gfx';

/**
 * 仮のドット絵。右向きで描き、黒い縁は自動で付ける（縁を含めて16×16）。
 * d/m/l 陣営色の暗・中・明  g 窓  s/t/w 鉄の暗・中・明  y 黄  r 赤
 */
export const ART: Record<UnitTypeId, readonly [readonly string[], readonly string[]]> = {
  infantry: [
    [
      '....lllll', '...lmmmmyy', '...mgggg', '...mgggg', '..lmmmmmd', '.lmmmmmmdd', '.mdmmmmttttw',
      '.mdmmmdttttww', '.dd.mmmttttw', '...mmmmd', '...mdmmd', '..lmd.lmd', '..mmd.mmd', '.lllm.lllm',
    ],
    [
      '.....lll', '....lmmml', '....mgggg', '....dmmd', '..lllmmml', '.lmdmmmdll', '.md.mmmtttttww',
      '.mdsmmmdst', '..dsmmmd', '....mmmd', '...lmddm', '...md.lm', '..lmd.md', '..lll.lll',
    ],
  ],
  tank: [
    [
      '....ll', '...lmmd', '...mggmtttttt', '..lmmmmd', '.llmmmmmmd..w', '.mmmmmmmmd.ww', '.mdmmdmmddttw',
      'ssssssssssstww', 'stwstwstwss.ww', 'sswsswsswss.ww', '.ssssssssss..w',
    ],
    [
      '......lll', '....llmmmd', '...lmmgmmttttt', '..dmmmmmmd', '.lllllllllll', 'lmmmmmmmmmmml',
      'dddmmmmmmmdddd', '.sssssssssss', '.stsstsstsst', '..sssssssss',
    ],
  ],
  heavy: [
    [
      '.....lll', '....lmmmd', '...lmggmdttttt', '...mmmmmd', '...mmmmmdttttt', '..llllllllll', '.lmmmmmmmmmmd',
      '.mymmdmmdmmyd', 'ssssssssssssss', 'stwsstwsstwsts', 'swwsswwsswwsss', '.ssssssssssss',
    ],
    [
      '....llllll', '...lmmmmmmd', '...mggmmmdwwww', '...mmmmmmdtttt', '....dddddd', '..lllllllllll',
      '.lmmmmmmmmmmml', 'lmmdmmdmmdmmmd', 'dddddddddddddd', 'ssssssssssssss', 'stsstsstsstsst', '.ssssssssssss',
    ],
  ],
  buggy: [
    [
      '.......wwtt', '....ttttttttw', '.......ttw', '..l...tt', '..lm.gg', '.lmmmmmmmll', '.dmmyymmmmml',
      '.sss.dddd.sss', 'sswss...sswss', 'swtws...swtws', 'sswss...sswss', '.sss.....sss',
    ],
    [
      '...wwwww', '...tttttww', '....tt', '..llmmgggl', '.lmmmmmggmml', 'dmmlllmmmmmmml', '.ddddddddddddd',
      '.sss....sss', 'sstss..sstss', '.sss....sss',
    ],
  ],
  artillery: [
    [
      '......wwtt', '.....wttttw', '....wttyttyw', '...wttyttytt', '....ttyttt', '.....dttt.gg', '..lllldd.lmgm',
      '.lmmmmmmmmmmm', '.dmmdmmdmmdmd', 'ssssssssssssss', 'swtsswtsswtsws', '.ssssssssssss',
    ],
    [
      '...........ww', '..........wt', '.........wt', '....lll.wt', '...lmmmwt', '...mmmmdl', '..dmmmmdd',
      '.llllllllllll', 'lmmgmmmmmmmmmd', 'dddddddddddddd', '.stsstsstssts', '..ssssssssss',
    ],
  ],
  fighter: [
    [
      '..ll', '..lml', '..lmml', 'yrtmmmllllll', 'rytmmmmmmggml', 'yrtmmmmmmggmmm', '..dmmmmmmmmdd',
      '...ddttttww', '....lmmd', '...lmmd', '...ddd',
    ],
    [
      'll', 'lml', '.lmml', 'yrmmmllll', 'rymmmmmmmgggl', 'yrdmmmmmmmmmmm', '..ddddmmmmdd', '....lmmmttww',
      '...lmmmd', '..lmmd', '.ldd',
    ],
  ],
};

const STEEL: Record<string, Color> = { s: '222', t: '444', w: '666', g: '267', y: '771', r: '720', k: '000' };
export const SIDE_COLORS: readonly [Record<'d' | 'm' | 'l', Color>, Record<'d' | 'm' | 'l', Color>] = [
  { d: '520', m: '740', l: '762' },
  { d: '124', m: '357', l: '677' },
];

const cache = new Map<string, HTMLCanvasElement>();

const darken = (c: Color): Color => [...c].map((d) => Math.floor(Number(d) / 2)).join('');

/** 月面解放軍は右向き、テラ社軍は左向き。 */
export function sprite(type: UnitTypeId, side: Side, mode: 'normal' | 'done' | 'flash' = 'normal'): HTMLCanvasElement {
  const key = `${type}${side}${mode}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const art = ART[type][side];
  const top = 15 - art.length; // 足元を下端にそろえる
  const colors: Record<string, Color> = { ...STEEL, ...SIDE_COLORS[side] };
  const at = (x: number, y: number): string => art[y - top]?.[x - 1] ?? '.';
  const ctx = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let ch = at(x, y);
      if (ch === '.') {
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== '.')) continue;
        ch = 'k';
      }
      const c = mode === 'flash' ? '777' : mode === 'done' ? darken(colors[ch]) : colors[ch];
      ctx.fillStyle = css(c);
      ctx.fillRect(side === 0 ? x : 15 - x, y, 1, 1);
    }
  }
  cache.set(key, ctx.canvas);
  return ctx.canvas;
}

/** 1桁の機数表示用の 3×5 数字。 */
const DIGIT_ROWS: Record<number, readonly number[]> = {
  1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1],
  5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7],
};

export function smallDigit(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, color: Color): void {
  ctx.fillStyle = css('000');
  ctx.fillRect(x - 1, y - 1, 5, 7);
  ctx.fillStyle = css(color);
  DIGIT_ROWS[n]?.forEach((row, j) => {
    for (let i = 0; i < 3; i++) if (row & (4 >> i)) ctx.fillRect(x + i, y + j, 1, 1);
  });
}
