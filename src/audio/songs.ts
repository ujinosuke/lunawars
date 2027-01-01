import { addNote, chordTones, hzOf, parseMml, RATE, type Instrument } from './synth';

/** 曲はすべてこのゲームのために書いたもの。6つの音（主旋律、こだま、分散和音、低音、太鼓、雑音）で鳴らす。 */
export interface Song {
  bpm: number;
  loop: boolean;
  /** 1小節に1つの和音。 */
  chords: string;
  /** 主旋律。| で小節を区切る。 */
  lead: string;
  leadInst: Instrument;
  /** 16分音符ごとの和音の音（0〜5、3からは1オクターブ上）。小節ごとにくり返す。 */
  arp: readonly string[];
  arpInst: Instrument;
  /** 0 根音  1 5度  2 1オクターブ上 */
  bass: readonly string[];
  /** k 大太鼓  s 小太鼓  t 中太鼓 */
  drums: readonly string[];
  /** h 短い  o 長い */
  hats: readonly string[];
}

const brass: Instrument = { wave: 'brass', volume: 24, decay: 0.05, sustain: 0.6, attack: 2, vibrato: 0.007, pan: -0.15 };
const bell: Instrument = { wave: 'bell', volume: 22, decay: 0.05, sustain: 0.35, vibrato: 0.006, pan: -0.15 };
const cold: Instrument = { wave: 'pulse', volume: 18, decay: 0.04, sustain: 0.55, attack: 3, vibrato: 0.009, pan: -0.15 };
const pluck: Instrument = { wave: 'square', volume: 10, decay: 0.2, sustain: 0.1, gate: 0.8, pan: 0.45 };
const glass: Instrument = { wave: 'sine', volume: 17, decay: 0.1, sustain: 0.15, gate: 1, pan: 0.4 };
const BASS: Instrument = { wave: 'bass', volume: 27, decay: 0.06, sustain: 0.45, gate: 0.85 };

export const SONGS = {
  /** タイトル「静かの海」 */
  title: {
    bpm: 88, loop: true,
    chords: 'Am F C G Am F Dm E F G Em Am Dm F E E',
    lead: `
      o5 e4. d c4 <a4 | o5 c4. <b a4 f4 | o4 g2 e4 g4 | o4 b2. r4 |
      o5 e4. d c4 e4 | o5 a4. g f4 c4 | o5 d4. e f4 d4 | o4 b2 g+4 b4 |
      o5 c4. d c4 <a4 | o4 b4. >c d4 <b4 | o5 e2 <b4 g4 | o4 a2. >c4 |
      o5 d4 f4 a4. g | o5 f4 e d c2 | o4 b4 >c <b g+4 a g+ | o4 e2 r2`,
    leadInst: bell, arp: ['0.1.2.3.4.3.2.1.'], arpInst: glass,
    bass: ['0-----0-1-----2-'], drums: ['................', '................', '................', '............t.t.'], hats: ['....h.......h...'],
  },
  /** 月面解放軍の番「掘進」 */
  liberation: {
    bpm: 126, loop: true,
    chords: 'Em G D A Em G C D C D G Em C D Em Em',
    lead: `
      o4 e g b b a g b4 | o5 d4. <b g4 b4 | o4 a a f+ a >d4 <a4 | o5 c+4. <b a4 r4 |
      o4 e g b b a b >d4 | o5 g4. f+ d4 <b4 | o5 c c <b >c e4 d c | o5 d2 <a4 >d4 |
      o5 e4. e d c <g4 | o5 f+4. f+ e d <a4 | o5 g4 f+ g d4 <b4 | o5 e2 <b4 >e4 |
      o5 g g e g >c4 <g4 | o5 f+ f+ d f+ a4 f+4 | o5 g4 f+ e b4 g4 | o5 e2. r4`,
    leadInst: brass, arp: ['0.2.1.2.0.2.1.2.'], arpInst: pluck,
    bass: ['0.0.1.0.0.0.1.2.'], drums: ['k...s...k.k.s...', 'k...s...k.k.s...', 'k...s...k.k.s...', 'k...s...k.s.sts.'], hats: ['h.h.h.h.h.h.h.o.'],
  },
  /** テラ社軍の番「冷たい軌道」 */
  terra: {
    bpm: 112, loop: true,
    chords: 'Cm Cm A- G Cm Cm Fm G A- B- Cm Cm A- Fm G G',
    lead: `
      o4 g4. g e-4 g4 | o5 c2. <b >c | o5 e-4. d c4 <a-4 | o4 b2. r4 |
      o4 g4. g e-4 g4 | o5 c4 d4 e-2 | o5 f4. e- c4 <a-4 | o5 d4 c <b g2 |
      o5 e-4 e- d c4 e-4 | o5 f4 f e- d4 f4 | o5 g4. f e-4 c4 | o5 g2. r4 |
      o5 a-4. g e-4 c4 | o5 f4. e- c4 <a-4 | o4 b4 >d4 g4 f4 | o5 d4 <b4 g2`,
    leadInst: cold, arp: ['0120120120120121'], arpInst: { ...pluck, wave: 'saw', volume: 8 },
    bass: ['00.00.0.00.00.1.'], drums: ['k.......s.......', 'k.......s.....k.', 'k.......s.......', 'k.......s...t.t.'], hats: ['h...h...h...h.h.'],
  },
  /** 戦闘画面「激突」 */
  battle: {
    bpm: 160, loop: true,
    chords: 'Am Am F G Am Am Dm E',
    lead: `
      o5 a a r g a r e g | o5 a >c <b a g e g4 | o5 f f r e f r c f | o5 g b a g d g b4 |
      o5 a a r g a r e g | o6 c <b a >c e4 d c | o5 d f a f d f a4 | o5 g+ a b g+ e4 >e4`,
    leadInst: { ...brass, volume: 21 }, arp: ['0123210301232103'], arpInst: pluck,
    bass: ['0.002.000.002.1.'], drums: ['k..ks..kk.k.s..s'], hats: ['hhh.hhh.hhh.hho.'],
  },
  win: {
    bpm: 138, loop: false,
    chords: 'C F G C',
    lead: 'o5 c c c r g4 e g | o5 a4. a >c4 <a4 | o5 b b a b >d4 <b4 | o6 c2. r4',
    leadInst: brass, arp: ['0123012301230123', '0123012301230123', '0123012301230123', '3---............'], arpInst: pluck,
    bass: ['0.0.1.1.2.2.1.1.', '0.0.1.1.2.2.1.1.', '0.0.1.1.2.2.1.1.', '0-----------....'],
    drums: ['k.k.s...k.k.s...', 'k.k.s...k.k.s...', 'k.k.s.s.ssssssss', 'k...............'], hats: ['h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.', 'o...............'],
  },
  lose: {
    bpm: 76, loop: false,
    chords: 'Dm E Am',
    lead: 'o5 f4. e d4 <a4 | o4 g+4. a b2 | o4 a1',
    leadInst: bell, arp: ['0.1.2.1.0.1.2.1.', '0.1.2.1.0.1.2.1.', '0.1.2.3-----....'], arpInst: glass,
    bass: ['0-------0-------', '0-------0-------', '0-----------....'], drums: ['................'], hats: ['................'],
  },
} satisfies Record<string, Song>;
export type SongName = keyof typeof SONGS;

const DRUM: Record<string, { inst: Instrument; hz: number; hzTo: number; length: number }> = {
  k: { inst: { wave: 'sine', volume: 31, decay: 0.08, sustain: 0, gate: 1 }, hz: 170, hzTo: 38, length: 0.16 },
  t: { inst: { wave: 'sine', volume: 27, decay: 0.07, sustain: 0, gate: 1, pan: 0.2 }, hz: 260, hzTo: 90, length: 0.2 },
  s: { inst: { wave: 'noise', volume: 19, decay: 0.16, sustain: 0, gate: 1 }, hz: 15000, hzTo: 9000, length: 0.18 },
  h: { inst: { wave: 'noise', volume: 8, decay: 0.7, sustain: 0, gate: 1, pan: -0.3 }, hz: 31000, hzTo: 31000, length: 0.05 },
  o: { inst: { wave: 'noise', volume: 8, decay: 0.14, sustain: 0, gate: 1, pan: -0.3 }, hz: 31000, hzTo: 31000, length: 0.2 },
};

export const secondsOf = (s: Song): number => (s.chords.split(' ').length * 4 * 60) / s.bpm;

/** 曲を左右の音の列にする。1小節ずつ区切って返すので、呼ぶ側は画面を止めずに少しずつ進められる。 */
export function* renderSong(s: Song): Generator<undefined, [Float32Array, Float32Array]> {
  const size = Math.round(secondsOf(s) * RATE);
  const out: [Float32Array, Float32Array] = [new Float32Array(size), new Float32Array(size)];
  const beat = 60 / s.bpm;
  const step = beat / 4;
  const GAIN = 0.16;

  let count = 0;
  for (const t of parseMml(s.lead).tones) {
    const note = { at: t.beat * beat, length: t.beats * beat, hz: hzOf(t.midi) };
    addNote(out, s.leadInst, note, GAIN, s.loop);
    // 付点8分だけ遅れて、反対側から小さく返るこだま
    addNote(out, { ...s.leadInst, pan: 0.6 }, { ...note, at: note.at + step * 3, volume: s.leadInst.volume * 0.32 }, GAIN, s.loop);
    if (count++ % 4 === 3) yield;
  }
  const chords = s.chords.split(' ');
  for (let bar = 0; bar < chords.length; bar++) {
    const tones = chordTones(chords[bar]);
    const each = (line: readonly string[], f: (ch: string, at: number, length: number) => void) => {
      const p = line[bar % line.length];
      for (let i = 0; i < 16; i++) {
        if (p[i] === '.' || p[i] === '-') continue;
        let n = 1;
        while (p[i + n] === '-') n++;
        f(p[i], (bar * 16 + i) * step, n * step);
      }
    };
    each(s.arp, (ch, at, length) => {
      const k = Number(ch);
      addNote(out, s.arpInst, { at, length, hz: hzOf(60 + tones[k % 3] + 12 * Math.floor(k / 3)) }, GAIN, s.loop);
    });
    each(s.bass, (ch, at, length) => {
      const root = tones[0] > 7 ? tones[0] - 12 : tones[0];
      addNote(out, BASS, { at, length, hz: hzOf(36 + root + [0, 7, 12][Number(ch)]) }, GAIN * 1.15, s.loop);
    });
    for (const line of [s.drums, s.hats]) each(line, (ch, at) => {
      const d = DRUM[ch];
      addNote(out, d.inst, { at, length: d.length, hz: d.hz, hzTo: d.hzTo }, GAIN * 1.2, s.loop);
    });
    yield;
  }
  return out;
}
