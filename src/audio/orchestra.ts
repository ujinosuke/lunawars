import { addNote, bassOf, chordTones, hzOf, parseMml, RATE, type Instrument } from './synth';

/** 曲のうち、from 小節目から bars 小節だけ鳴らす範囲。 */
interface Part { from: number; bars: number }

/** 場面ごとに楽器が入れ替わる、管弦楽ふうの曲。くり返して流す。 */
export interface Score {
  bpm: number;
  loop: true;
  /** 1小節に1つの和音。 */
  chords: string;
  /** 主旋律。| で小節を区切る。 */
  lead: string;
  /** 主旋律を鳴らす楽器。ensemble は左右2本の合奏、shift は半音の数。 */
  leads: readonly (Part & { inst: Instrument; shift?: number; ensemble?: boolean })[];
  /** 和音をのばす弦の大きさ。 */
  pads: readonly (Part & { volume: number })[];
  /** 和音の音を細かく刻む楽器。数字は和音の何番目の音か。- は前の音をのばす。 */
  runs: readonly (Part & { inst: Instrument; line: string })[];
  /** 0 根音  1 5度  2 1オクターブ上 */
  bass: readonly (Part & { volume: number; line: string })[];
  /** T ティンパニ  t 高いティンパニ  s 小太鼓  r 弱い小太鼓  C シンバル。小節ごとに順にくり返す。 */
  drums: readonly (Part & { lines: readonly string[] })[];
}

const inst = (wave: Instrument['wave'], volume: number, more: Partial<Instrument> = {}): Instrument =>
  ({ wave, volume, decay: 0.02, sustain: 0.8, attack: 3, gate: 0.97, release: 10, ...more });
const hit = (wave: Instrument['wave'], volume: number, decay: number, attack = 1): Instrument => inst(wave, volume, { decay, sustain: 0, attack, gate: 1 });
const staccato = (volume: number): Instrument => inst('strings', volume, { decay: 0.12, sustain: 0.25, attack: 1, release: 5, pan: 0.5 });

/** 月面解放軍の番「奪われた街へ」。ホルンの呼び声、静かな笛、弦の大合奏と進み、3+3+2 の刻みで前へ進む。 */
export const LIBERATION: Score = {
  bpm: 112, loop: true,
  chords: 'G F C/E D Em C Am D Em Bm C G Am Em F D C D Bm Em C D E- F',
  lead: `
    o4 g4. >d d2 | o5 c4. <a f4 >c4 | o4 g4. >c e2 | o5 d2. r4 | o5 e4. d <b4 >g4 | o5 e2 c4 e4 | o5 d4 c4 <a4 >c4 | o4 a2. r4 |
    o5 g4. f+ e4 <b4 | o5 d2 f+4 d4 | o5 e4. d c4 g4 | o5 d2. <b >d | o5 c4. e a4 g4 | o5 g2 e4 <b4 | o5 c4 f4 a4 >c4 | o5 a2 f+4 r4 |
    o5 g4. e g4 >c4 | o5 a2. f+ a | o5 b4. a f+4 d4 | o5 g2 e4 g4 | o6 c4. <b g4 e4 | o5 f+4 a4 >d4. c | o5 b-4. g e-4 g4 | o5 a2 >c2`,
  leads: [
    { from: 0, bars: 8, inst: inst('horn', 26, { vibrato: 0.003, attack: 4 }) },
    { from: 0, bars: 8, inst: inst('strings', 9, { vibrato: 0.005, attack: 6 }), ensemble: true },
    { from: 8, bars: 8, inst: inst('flute', 20, { vibrato: 0.006, attack: 4 }) },
    { from: 12, bars: 4, inst: inst('strings', 11, { vibrato: 0.006, attack: 6 }), ensemble: true },
    { from: 16, bars: 8, inst: inst('strings', 27, { vibrato: 0.006, attack: 4 }), ensemble: true },
    { from: 16, bars: 8, inst: inst('horn', 20, { attack: 4 }), shift: -12 },
  ],
  pads: [{ from: 0, bars: 8, volume: 9 }, { from: 8, bars: 8, volume: 8 }, { from: 16, bars: 8, volume: 11 }],
  runs: [
    { from: 0, bars: 8, inst: staccato(12), line: '3.23.23.3.23.23.' },
    { from: 8, bars: 8, inst: inst('harp', 15, { decay: 0.05, sustain: 0.1, attack: 1, pan: 0.4 }), line: '0.2.3.4.5.4.3.2.' },
    { from: 16, bars: 8, inst: staccato(13), line: '3223223232232232' },
  ],
  bass: [{ from: 0, bars: 8, volume: 16, line: '0-----0-----0---' }, { from: 8, bars: 8, volume: 15, line: '0-------1-------' }, { from: 16, bars: 8, volume: 17, line: '0--0--0-0--0--0-' }],
  drums: [
    { from: 0, bars: 1, lines: ['C...............'] }, { from: 16, bars: 1, lines: ['C...............'] }, { from: 20, bars: 1, lines: ['C...............'] },
    { from: 0, bars: 8, lines: ['T.....T.....s...', 'T.....T.....s.rr'] },
    { from: 12, bars: 4, lines: ['T...........T...', 'T...........T...', 'T.......T.......', 'T...T...T.ttTrss'] },
    { from: 16, bars: 8, lines: ['T..r..T.s..r..s.', 'T..r..T.s..rs.tt'] },
  ],
};

const DRUM: Record<string, { inst: Instrument; hz: number; hzTo: number; length: number }> = {
  T: { inst: hit('sine', 23, 0.035), hz: 98, hzTo: 70, length: 0.7 },
  t: { inst: hit('sine', 24, 0.06), hz: 190, hzTo: 95, length: 0.25 },
  s: { inst: hit('noise', 11, 0.2), hz: 9000, hzTo: 6000, length: 0.2 },
  r: { inst: hit('noise', 5, 0.3), hz: 9000, hzTo: 7000, length: 0.1 },
  C: { inst: hit('noise', 10, 0.03, 2), hz: 16000, hzTo: 9000, length: 1.8 },
};
const GAIN = 0.166;
/** 響きを計算するとき、一度に進める長さ。 */
const BLOCK = 65536;
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/** 和音の3つの音を、前の和音 prev から動きが少なく、真ん中の音域から出ない高さに並べる。 */
function voicing(prev: readonly number[], tones: readonly number[]): number[] {
  const cost = (v: readonly number[]) => v.reduce((sum, m, i) => sum + Math.abs(m - prev[i]) + 3 * Math.max(0, 52 - m, m - 70), 0);
  return ORDERS.map((order) => order.map((k, i) => prev[i] + ((tones[k] - prev[i] + 126) % 12) - 6)).reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/** 曲を左右の音の列にする。呼ぶ側が画面を止めずに進められるよう、少しずつ区切って返す。 */
export function* renderScore(s: Score): Generator<undefined, [Float32Array, Float32Array]> {
  const beat = 60 / s.bpm;
  const step = beat / 4;
  const chords = s.chords.split(' ');
  const size = Math.round(chords.length * 4 * beat * RATE);
  const dry = [new Float32Array(size), new Float32Array(size)];
  const plays = (p: Part, bar: number) => bar >= p.from && bar < p.from + p.bars;
  const note = (i: Instrument, at: number, length: number, midi: number) => addNote(dry, i, { at, length, hz: hzOf(midi) }, GAIN, true);
  // 左右で高さと出だしを少しずらした2本を重ね、合奏の厚みを出す
  const ensemble = (i: Instrument, at: number, length: number, midi: number, wide: number) => {
    note({ ...i, pan: -wide }, at, length, midi - 0.06);
    note({ ...i, pan: wide }, at + 0.012, length, midi + 0.06);
  };

  for (const t of parseMml(s.lead).tones) {
    for (const l of s.leads) {
      if (!plays(l, Math.floor(t.beat / 4))) continue;
      const midi = t.midi + (l.shift ?? 0);
      if (l.ensemble) ensemble(l.inst, t.beat * beat, t.beats * beat, midi, 0.6);
      else note(l.inst, t.beat * beat, t.beats * beat, midi);
      yield;
    }
  }
  let voices = [55, 60, 64];
  for (const [bar, name] of chords.entries()) {
    const at = bar * 4 * beat;
    const tones = chordTones(name);
    voices = voicing(voices, tones);
    for (const p of s.pads) if (plays(p, bar)) for (const m of voices) {
      ensemble(inst('strings', p.volume, { attack: 16, release: 22, decay: 0.003 }), at, 4 * beat, m, 0.9);
      yield;
    }
    const each = (line: string, f: (ch: string, at: number, length: number) => void) => {
      for (const m of line.matchAll(/[^.-]-*/g)) f(m[0][0], at + m.index * step, m[0].length * step);
    };
    // ソのあたりを根音にする
    const up = (tones[0] - 55 + 120) % 12;
    const root = 55 + (up > 7 ? up - 12 : up);
    for (const r of s.runs) if (plays(r, bar)) each(r.line, (ch, start, length) => {
      const k = Number(ch);
      note(r.inst, start, length, root + tones[k % tones.length] - tones[0] + 12 * Math.floor(k / tones.length));
    });
    yield;
    const low = bassOf(name);
    for (const b of s.bass) if (plays(b, bar)) each(b.line, (ch, start, length) => {
      note(inst('strings', b.volume, { decay: 0.025, sustain: 0.6, attack: 2 }), start, length, 36 + (low > 7 ? low - 12 : low) + [0, 7, 12][Number(ch)]);
    });
    yield;
    for (const d of s.drums) if (plays(d, bar)) each(d.lines[bar % d.lines.length], (ch, start) => {
      const { inst: i, ...sound } = DRUM[ch];
      addNote(dry, i, { at: start, ...sound }, GAIN * 1.3, true);
    });
    yield;
  }

  const wet = [yield* hall(dry[0], 0), yield* hall(dry[1], 1.9)];
  const [left, right] = dry;
  for (let i = 0; i < size; i++) {
    left[i] += 0.34 * wet[0][i] - 0.11 * wet[1][i];
    right[i] += 0.34 * wet[1][i] - 0.11 * wet[0][i];
    if (i % BLOCK === 0) yield;
  }
  return [left, right];
}

/** ホールの響き。長さの違う4つのこだまを重ねる。曲の終わりの余韻が頭に回るよう、2周して2周目を使う。 */
function* hall(x: Float32Array, shift: number): Generator<undefined, Float32Array> {
  const out = new Float32Array(x.length);
  for (const [i, ms] of [43.7, 51.3, 59.9, 67.1].entries()) {
    const echo = new Float32Array(Math.round(((ms + shift) * RATE) / 1000));
    let low = 0;
    let p = 0;
    for (let n = 0; n < x.length * 2; n++) {
      const j = n % x.length;
      const v = echo[p];
      low += (v - low) * 0.35;
      echo[p] = x[j] + low * (0.84 - i * 0.01);
      p = (p + 1) % echo.length;
      if (n >= x.length) out[j] += v / 4;
      if (n % BLOCK === 0) yield;
    }
  }
  return out;
}
