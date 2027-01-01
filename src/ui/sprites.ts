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
  heavyInfantry: [
    [
      '....llll', '...lmmmmy', '...mgggg', '..llmmmmll', '.lmmmmmmmml', '.mmmmmmmddsww', '.mdmmmmdtttttw', '.mdmmmmdttttww',
      '.ddmmmmddsw', '..dmmmmd', '..lmddml', '..mmd.mmd', '.lmmd.lmmd', '.lllll.llll',
    ],
    [
      '.....lll', '....lmmml', '....mgggg', '..lllmmmdll', '.lwwlmmmmml', '.lwtttttttttt', '.mdsmmmmdst', '.mdsmmmmd',
      '..d.mmmmd', '....mddm', '...lmd.lm', '...mmd.mmd', '...mmd.mmd', '..llll.llll',
    ],
  ],
  bike: [
    [
      '.....lll', '....lmmm', '....mggg', '...lmmd', '..lmmmmm.t', '..mmd.mmtt', '.ttmmdttttw', '.rttmmmttt.w',
      '.sss.mm.ssss', 'sswss.tsswwss', 'swtwsttswttws', 'sswss..sswwss', '.sss....ssss',
    ],
    [
      '......lll', '.....lmmm', '.....dggg', '...lllmd', '..lmmmmmml', '..mmdd.mmwg', '.lllllmmmmmm', 'rmmmmmmmmmmml',
      '.ddsdddddsdd', '.ssss...ssss', '.stts...stts', '.ssss...ssss',
    ],
  ],
  fastTank: [
    [
      '....yy', '...lmmd', '..lmggmtttttw', '.lmmmmmmd', 'llmmymmmmmll', 'mmmmmmmmmmmmml', 'ddddddddddddd',
      '.sswssswssws', '.swtwswtwwtw', '..sssssssss',
    ],
    [
      '.....llll', '...lmmggmd', '...dmmmmmttttt', '.llllllllll', 'lmmmmmmmmmmll', '.dddmmmmmmmmml', '..ssdddddddd',
      '.sttstsstts', '..sssssssss',
    ],
  ],
  lightTank: [
    [
      '.....lll', '....lmgmttt', '....mmmmttt', '...lllmd', '..lmmmmml..w', '.lmmymmmmdttw', '.mmmmmmmmd.ww',
      '.sssssssss..w', '.stwstwsts', '.sssssssss',
    ],
    [
      '.....lll', '....lmgmd', '....mmmmttttt', '...dddddd', '..llllllll', '.lmmmmmmmml', '.dddddddddd', '.sstsstsss',
      '..ssssssss',
    ],
  ],
  armored: [
    [
      '...tttttt', '..tlllllwt', '..tmggmmtttttt', '..tmmmmmtttttt', '..tttttttt', '.tttttttttttt', 'twmmmtwmmmtwmt',
      'tmmmdtmmmdtmdt', 'tttttttttttttt', 'ssssssssssssss', 'stwsstwsstwsts', '.ssssssssssss',
    ],
    [
      '....lllll', '..llmmmmmll', '..mmggmmmmdt', '..mmmmmmmmdttt', '..ddddddddd', '.lllllllllllll', 'lmmlmmmlmmmlmm',
      'mmmdmmmdmmmdmm', 'mmddmmddmmddmd', 'dddddddddddddd', '.stsstsstssts', '.ssssssssssss',
    ],
  ],
  assault: [
    [
      '.......ww', '...lll..tt', '..lmmmd.tt..', '..mggmmttttttw', '..mmmmmttttttw', '.lllllllll', 'lmmymmymmmlww',
      'mmmmmmmmmmmdww', 'dddddddddddddw', 'ssssssssssss', 'stwstwstwsts', '.ssssssssss',
    ],
    [
      '..ww.ww', '..tt.tt', '..llllll', '.lmmggmmdtttt', '.mmmmmmmdwwwww', '.ddddddd', '.llllllllll', 'lmmmmmmmmmmll',
      'mmmddmmmddmmml', 'dddddddddddddd', '.sstsstsstss', '..ssssssssss',
    ],
  ],
  fortress: [
    [
      '.tt.......tt', '.ttllllll.tt', '..lmmmmmmdttt', '..mggmggmdwwww', '..mmmmmmmdtttt', '.llllllllllll', '.mmmyymmmmttww',
      'lmmmmmmmmmdttw', 'mmdmmdmmdmmmmd', 'mmdmmdmmdmmmmd', 'dddddddddddddd', 'ssssssssssssss', 'swtwsswtwsswts', 'ssssssssssssss',
    ],
    [
      '......l..ww', '....lllllwtt', '...lmmmmmdt', '..lmggmggmd', '..mmmmmmmdtttt', '..mmmmmmmdwwww', '.ddddddddd',
      '.llllllllllll', 'lmmdmmmdmmmdml', 'mmmdmmmdmmmdmm', 'mmmdmmmdmmmdmm', 'dddddddddddddd', 'sttsssttsssttt', '.ssss.ssss.sss',
    ],
  ],
  rocketBuggy: [
    [
      '..wwwwwww', '.trtrtrttw', '.tttttttt', '.trtrtrttw', '..wwwwwww', '....tt..gg', '.lmmmmmmmll', '.dmmyymmmmml',
      '.sss.dddd.sss', 'sswss...sswss', 'swtws...swtws', 'sswss...sswss', '.sss.....sss',
    ],
    [
      '....wwwwww', '...wtttttt', '..wttrtrtw', '...wwwwww', '....tt.ll', '..llmmgggl', '.lmmmmmggmml', 'dmmlllmmmmmmml',
      '.ddddddddddddd', '.sss....sss', 'sstss..sstss', '.sss....sss',
    ],
  ],
  longArtillery: [
    [
      '............ww', '...........ttw', '..........tt', '.........tt', '.......ttt', '..llll.tt', '.lmmmmttt', '.mggmmmtd',
      '.mmmmmmdd', 'llllllllllll', 'mmymmmmymmmmd', 'ssssssssssssss', 'swtsswtsswtsws', '.ssssssssssss',
    ],
    [
      '............w', '...........tw', '..........tt', '.........tt', '...lllllwt', '..lmmmmwtd', '..mggmmmmd', '..mmmmmmdd',
      'lllllllllllll', 'dmmmmmmmmmmmmd', '.dddddddddddd', '.stsstsstssts', '..ssssssssss',
    ],
  ],
  antiAir: [
    [
      '.........w.w', '........tt.tt', '.......tt.tt', '......tt.tt', '..lll.ttttt', '.lmmmmttt', '.mggmmmmd', '.mmmmmmmd',
      'llllllllllll', 'mmmyymmmmmmd', 'ssssssssssss', 'stwstwstwsts', '.ssssssssss',
    ],
    [
      '.ww.......w.w', '.wtw.....t.t', '..ww....t.t', '...t.lltlt', '...lmmmmmd', '...mggmmmd', '...ddddddd', '.llllllllllll',
      'lmmmmmmmmmmmml', 'dddddddddddddd', '.stsstsstsst', '..sssssssss',
    ],
  ],
  samCar: [
    [
      '.......rww', '......rwwtt', '.....wwttww', '....wwttwwt', '...ttttwwt', '....ttttt', '.....tt..lll', '....dttd.mgg',
      'lllllllllmmmm', 'mmyymmmmmmmmd', 'dddddddddddddd', '.sss.sss..sss', 'sswssswss.swss', '.sss.sss..sss',
    ],
    [
      '..........r', '........rww', '.......www.r', '......www.ww', '.....ww.www', '....t..www', '....ttwww', '...dttdd.lll',
      '.llllllllmggl', 'lmmmmmmmmmmmmm', 'dddddddddddddd', '.stts.stts.stt', '.ssss.ssss.sss',
    ],
  ],
  interceptor: [
    [
      '.lll', '.lmmd', '..lmmd', 'yrtmmmd...ll', 'rytmmmmmmmggll', 'yrtmmmmmmmmmmw', '..wwwwwwwrr', '...lmmd', '..lmmd',
      '.lmmd', '.ddd',
    ],
    [
      'lll', '.lml', '.lmmll', 'yrmmmmmll', 'rymmmmmmmggll', 'yrdmmmmmmmmmmw', '..ddwwwwwwr', '..lmmml', '.lmmd', '.ldd',
    ],
  ],
  attacker: [
    [
      '.ttttt.ttttt', '...t.....t', '...tllllllt', '.lmmmmmmmggl', 'rtmmyymmmmggm', 'rtmmmmmmmmmmmd', '.dddmmmmmmdd',
      '..tttttttt', '.wwrr.wwwrr', '.tttt.tttt',
    ],
    [
      'll......', 'lml...ll', 'lmml.lmml', 'yrmmmmmmmggl', 'rymmmmmmmmggml', 'yrdmmmmmmmmmmt', '..dddmmmmddttw', '....lmmd',
      '..wwwrwwwr', '..tttttttt',
    ],
  ],
  mine: [
    [
      '......rr', '......yy', '.w...tttt...w', '..wttttttttw', '..ttmmmmmmtt', '.ttmmrmmrmmtt', '.ssssssssssss', '..w.ss..ss.w',
    ],
    [
      '......w', '......t', '.w....t....w', '..t.lllll.t', '...lmmmmmd', '..lmmrrrmmd', '..ddddddddd', '.s.sssssss.s', 's...s...s...s',
    ],
  ],
  cannon: [
    [
      '............ww', '..........wttw', '.........wtttw', '.......wtttw', '......wtttw', '....wwttt', '...wttttt', '..lttttd',
      '.lmmttmmd', '.mmmmmmmd', 'lmmyyyymmd', 'mmmmmmmmmd', 'tttttttttttt', 'ss..ssss..ss',
    ],
    [
      '............w', '...........wtw', '..........wtw', '.........wtw', '........wtw', '..lll..wtw', '.lmmmlwtw', '.mggmmttd',
      '.mmmmmmmd', '..dmmmmd', '..lmmmml', '.lmmddmml', 'sttttttttts', 'ss...s...ss',
    ],
  ],
  truck: [
    [
      '.tttttttt', '.twwwwwwt', '.tssssssts.lll', '.twwwwwwtslmgg', '.tssssssttmmgg', '.ttttttttmmmmm', 'dmmmyymmmmmmmy',
      'dddddddddddddd', '.sss..sss.sss', 'sswss.swsssws', '.sss..sss.sss',
    ],
    [
      '.lllllllll', 'lmmmmmmmmd.ll', 'mmmddddmmdlmgg', 'mmmmmmmmmdmmgg', 'mmmmmmmmmdmmmm', 'dddddddddddddd', '.sssssssssssss',
      '.stts.stts.stt', '..ss...ss...ss',
    ],
  ],
  airlifter: [
    [
      '.tttttt.tttttt', 'l...t......t', 'ml..t......t', 'mmlllllllllll', 'mmmmmmmmmmmmgl', '.dmmmyyyymmmgg', '..dmmmmmmmmmmm',
      '..ttttttttmmmd', '..tsssssst.ss', '..tttttttt', '..ss....ss',
    ],
    [
      'lll', 'dmml...wwwww', '.mmmllllllll', '.mmmmmmmmmmmll', '.dmmmmmmmmmggm', '..lllllllmmmmm', '.ymmmmmmmlmmmd', '..ddddddddddd',
      '...tt....tt', '..sss...sss',
    ],
  ],
};

const STEEL: Record<string, Color> = { s: '222', t: '444', w: '666', g: '267', y: '771', r: '720', k: '000' };
export type SideColors = Record<'d' | 'm' | 'l', Color>;
export const SIDE_COLORS: readonly [SideColors, SideColors] = [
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
  5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
};

export function smallDigit(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, color: Color): void {
  ctx.fillStyle = css('000');
  ctx.fillRect(x - 1, y - 1, 5, 7);
  ctx.fillStyle = css(color);
  DIGIT_ROWS[n]?.forEach((row, j) => {
    for (let i = 0; i < 3; i++) if (row & (4 >> i)) ctx.fillRect(x + i, y + j, 1, 1);
  });
}
