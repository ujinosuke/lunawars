import { addNote, bassOf, chordTones, hzOf, parseMml, RATE, type Instrument } from './synth';

/**
 * 曲はすべてこのゲームのために書いたもの。休まず刻む低音と太鼓の上に、短い節をくり返す。
 * 低い金管の節と、調の外へずれる短調の和音で、重く張りつめた空気にする。
 */
export interface Song {
  bpm: number;
  loop: boolean;
  /** 最初に一度だけ鳴らす出だし。書かなかったものは本編と同じ。 */
  intro?: Pick<Song, 'chords' | 'lead' | 'arp' | 'bass' | 'drums' | 'hats' | 'stabs'>;
  /** 1小節に1つの和音。A-m/C のように書くと、低音だけを別の音にする。 */
  chords: string;
  /** 主旋律。| で小節を区切る。 */
  lead: string;
  leadInst: Instrument;
  /** 主旋律のこだまの強さ（0〜1）。 */
  echo: number;
  pad: Instrument;
  /** 16分音符ごとの和音の音（0〜7、和音の数を越えると1オクターブ上）。小節ごとにくり返す。 */
  arp: readonly string[];
  arpInst: Instrument;
  /** 和音と細かい音を左右に広げる幅（0〜1）。なければ和音だけを少し広げる。 */
  wide?: number;
  /** 和音をそろえて短く打つ金管（x）と、全員で長く鳴らす一撃（X）。 */
  stabs?: readonly string[];
  /** 低音の大きさ（0〜31）。 */
  bassVolume?: number;
  /** 0 根音  1 5度  2 1オクターブ上  3 短7度上 */
  bass: readonly string[];
  /** k 大太鼓  s 小太鼓  r 弱い小太鼓  c 手拍子  t 中太鼓 */
  drums: readonly string[];
  /** h 短い  o 長い  x 大きなシンバル */
  hats: readonly string[];
}

const REST = '................';
const bell: Instrument = { wave: 'bell', volume: 21, decay: 0.035, sustain: 0.35, release: 12, vibrato: 0.004, pan: -0.15 };
const bright: Instrument = { wave: 'brass', volume: 21, decay: 0.05, sustain: 0.55, attack: 2, release: 7, vibrato: 0.006, pan: -0.15 };
/** 低めで鳴らす、重い金管。 */
const horn: Instrument = { wave: 'brass', volume: 25, decay: 0.03, sustain: 0.6, attack: 3, release: 8, vibrato: 0.005, pan: -0.1 };
const HIT: Instrument = { wave: 'brass', volume: 25, decay: 0.018, sustain: 0.15, attack: 1, gate: 1, release: 8 };
const STAB: Instrument = { wave: 'brass', volume: 13, decay: 0.16, sustain: 0.1, attack: 1, gate: 1, release: 5 };
const siren: Instrument = { wave: 'pulse', volume: 19, decay: 0.07, sustain: 0.45, attack: 1, release: 6, vibrato: 0.01, pan: -0.1 };
const pad: Instrument = { wave: 'choir', volume: 7, decay: 0.004, sustain: 0.7, attack: 14, gate: 1, release: 14 };
const glass: Instrument = { wave: 'bell', volume: 11, decay: 0.12, sustain: 0.1, gate: 1, release: 10, pan: 0.45 };
const buzz: Instrument = { wave: 'saw', volume: 9, decay: 0.25, sustain: 0.1, gate: 0.7, pan: 0.4 };
const BASS: Instrument = { wave: 'bass', volume: 25, decay: 0.07, sustain: 0.45, gate: 0.85 };

export const SONGS = {
  /** タイトル「月は、だれのものか」。全員の一撃で始まり、16分で走りつづける低音の上で、短調の和音が3度ずつ飛ぶ。 */
  title: {
    bpm: 92, loop: true,
    // 全員の一撃、静寂、半音上の一撃、小太鼓の連打から本編へ
    intro: {
      chords: 'Dm E-/D', lead: 'o5 d2 r4 d a | o5 b-2 r2', arp: [REST],
      stabs: ['X---------..X.X.', 'X-------......x.'], bass: ['0---------..0.0.', '0-------00000000'],
      drums: ['k...........k.k.', 'k.......rrrrssss'], hats: ['x...........x.x.', 'x...............'],
    },
    chords: 'Dm Dm B-m B-m Dm Dm Fm E- Gm Gm B-m A Dm B-m Gm A',
    lead: `
      o4 d4. a g4 f e | o4 f2 d4 r4 | o4 f4. b- >d-4 c <b- | o5 c4 <b-4 f2 |
      o5 d4. a g4 f e | o5 f4 e4 d2 | o5 c4. <a- >c4 e-4 | o4 b-2 g2 |
      o5 d d r d e-4 d c | o4 b-4. a g2 | o5 f f r f g-4 f e- | o5 e2 c+2 |
      o5 a2 f4 d4 | o5 b-4. a- f4 d-4 | o5 g4 d4 <b-4 >d4 | o5 c+2 <a4 r4`,
    leadInst: horn, echo: 0.3, pad: { ...pad, volume: 9 }, arp: ['0120120120120120'], arpInst: { ...buzz, volume: 7 },
    stabs: ['x.....x.....x...', 'x.....x...x.x...'],
    bass: ['0020002000200030', '0020002000203020'], drums: ['k..rs..k..k.s..r', 'k..rs..k..k.s.tt'], hats: ['hhhhhhhhhhhhhhhh'],
  },
  /** 月面解放軍の番「奪われた街へ」。低い金管の行進。短調のまま調がずれ、落ち着く先を見せない。 */
  liberation: {
    bpm: 130, loop: true,
    chords: 'Em Em Em F Em Em Gm F+ Am Am Cm Cm Em Em B- B Em Gm Em Gm Am F F+ B',
    lead: `
      o4 e4. e f+ g4. | o4 f+4 e4 <b2 | o4 e4. e g b4. | o4 a2 f4 r4 |
      o4 e4. e f+ g4. | o4 b4 a4 g2 | o4 b-4. a g4 >d4 | o5 c+2 <a+2 |
      o5 c r c <b a4 e4 | o4 a4. b >c2 | o5 e- r e- d c4 <g4 | o5 c4. d e-2 |
      o5 e4. d <b4 g4 | o4 b2 e4 r4 | o5 d4. c <b-4 f4 | o4 b2 f+4 d+4 |
      o4 e e r e <b4 >e4 | o4 g g r g d4 g4 | o4 b b r b g4 b4 | o5 d d r d <b-4 >d4 |
      o5 e2 c4 <a4 | o5 c2 <a4 f4 | o4 a+4. >c+ <f+2 | o4 b2 r2`,
    leadInst: horn, echo: 0.25, pad: { ...pad, volume: 10 }, arp: ['0...1...2...1...'], arpInst: { ...glass, volume: 6 },
    stabs: ['x...x.x.....x...', 'x...x.x...x.x...'],
    bass: ['0.000.0.0.000.0.', '0.000.0.0.000.3.'], drums: ['k.r.s.rrk.k.s.r.', 'k.r.s.rrk.k.s.tt'], hats: ['h...h.h.h...h.h.'],
  },
  /** 面の始まりの物語「出撃前夜」。動かない低音の上で、遠い信号が左右に行き来する。 */
  briefing: {
    bpm: 102, loop: true,
    chords: 'F+m F+m F+m F+m Am/F+ Am/F+ Am Am F+m F+m Cm7 C+7',
    lead: `
      r1 | o5 c+4. <a f+2 | r1 | o5 c+4. d c+2 | r1 | o5 e4. c <a2 | r1 | o5 e4. f e2 |
      o5 c+4. <a f+4 >c+4 | o5 f+2. r4 | o5 e-4. c <b-2 | o5 f2 r2`,
    leadInst: { ...bell, volume: 15 }, echo: 0.55, pad: { ...pad, volume: 10 }, arp: ['0.1.2.1.0.1.3.1.', '0.1.2.1.0.3.2.1.'], arpInst: { ...glass, volume: 12 }, wide: 0.85,
    bass: ['0-----------0-0.'], bassVolume: 14, drums: ['................', '..............r.'], hats: ['..h...h...h...h.'],
  },
  /** テラ社軍の番「緑の管制塔」。同じ低音を機械のように打ちつづけ、上の和音だけが冷たく変わる。 */
  terra: {
    bpm: 102, loop: true,
    chords: 'Cm Cm A-m/C A-m/C Cm Cm B/C Cm Fm Fm D-m D-m A-m A-m G G',
    lead: `
      o4 c2. e- d | o4 c4. <b >c2 | o4 e-2. g- f | o4 e-4. d e-2 |
      o4 g2. a- g | o4 f+4. g e-2 | o4 f+2 d+2 | o4 c2 r2 |
      o4 f4. g a-4 >c4 | o5 c2 <a-2 | o4 a-4. b- >d-4 <a-4 | o4 e2 d-2 |
      o4 b4. >d- <b4 a-4 | o4 e-1 | o4 d4. e- f4 d4 | o3 b2 r2`,
    leadInst: { ...horn, volume: 20 }, echo: 0.3, pad: { ...pad, volume: 8 }, arp: ['0...0.1...0.2.1.'], arpInst: { ...buzz, volume: 6 },
    stabs: [REST, '........x..x....'],
    bass: ['0.00..0.0.00..0.', '0.00..0.0.00.030'], bassVolume: 31, drums: ['k.....k.s.......', 'k.....k.s...t.t.'], hats: ['h...h...h...h...'],
  },
  /** 戦闘画面「赤い照準」。半音上の和音がせまり、低音が刻みつづける。 */
  battle: {
    bpm: 154, loop: true,
    chords: 'Am Am B- B- Am Am F E',
    lead: `
      o5 e r r e r r d+ e | o5 e r r e g4 e4 | o5 f r r f r r e f | o5 f r r f b-4 f4 |
      o5 a r r a r r g+ a | o5 a r r a >c4 <a4 | o5 a4. g f4 c4 | o5 g+2 b2`,
    leadInst: siren, echo: 0.25, pad: { ...pad, attack: 6 }, arp: ['0120012001200120'], arpInst: buzz,
    bass: ['0000000000000000', '0000000000001122'], drums: ['k..k..k.s..k..k.', 'k..k..k.s.k.tts.'], hats: ['hhhhhhhhhhhhhhhh'],
  },
  /** 勝利「夜明けの旗」。長調の金管が、2度上の明るい和音へ駆け上がる。 */
  win: {
    bpm: 150, loop: false,
    chords: 'D D B- C D D',
    lead: 'o4 a a r a >d4 f+4 | o5 a4. g f+4 d4 | o5 f f r f b-4 >d4 | o6 c4. <b- g4 >c4 | o6 d1 | r1',
    leadInst: bright, echo: 0.3, pad: { ...pad, volume: 9 }, arp: ['0120120120120120', '0120120120120120', '0120120120120120', '0120120120120123', '0123456.........', REST], arpInst: { ...buzz, volume: 7 },
    stabs: ['x...x.x.x.......', 'x...x.x.x.......', 'x...x.x.x...x...', 'x...x.x.x.x.x.x.', 'x...............', REST],
    bass: ['0.000.0.0.000.1.', '0.000.0.0.000.1.', '0.000.0.0.000.1.', '0.000.0.0.0.0.0.', '0-------........', REST],
    drums: ['k.r.s.rrk.k.s.r.', 'k.r.s.rrk.k.s.r.', 'k.r.s.rrk.k.s.r.', 'k.r.s.r.ssssssss', 'k...............', REST], hats: ['h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.', 'o...............', REST],
  },
  lose: {
    bpm: 84, loop: false,
    chords: 'Dm7 FM7 Am Am',
    lead: 'o5 f4. e d4 <a4 | o5 c4. <b a4 g4 | o4 a1 | r1',
    leadInst: bell, echo: 0.4, pad, arp: ['0.1.2.1.0.1.2.1.', '0.1.2.1.0.1.2.1.', '0.1.2.3.........', REST], arpInst: glass,
    bass: ['0-------0-------', '0-------0-------', '0-----------....', REST], drums: [REST], hats: [REST],
  },
} satisfies Record<string, Song>;
export type SongName = keyof typeof SONGS;

const DRUM: Record<string, { inst: Instrument; hz: number; hzTo: number; length: number }> = {
  k: { inst: { wave: 'sine', volume: 31, decay: 0.08, sustain: 0, gate: 1 }, hz: 165, hzTo: 40, length: 0.16 },
  t: { inst: { wave: 'sine', volume: 27, decay: 0.07, sustain: 0, gate: 1, pan: 0.2 }, hz: 260, hzTo: 90, length: 0.2 },
  s: { inst: { wave: 'noise', volume: 16, decay: 0.16, sustain: 0, gate: 1 }, hz: 15000, hzTo: 9000, length: 0.18 },
  r: { inst: { wave: 'noise', volume: 7, decay: 0.3, sustain: 0, gate: 1 }, hz: 13000, hzTo: 9000, length: 0.1 },
  c: { inst: { wave: 'noise', volume: 14, decay: 0.2, sustain: 0, gate: 1, pan: 0.1 }, hz: 9000, hzTo: 7000, length: 0.16 },
  h: { inst: { wave: 'noise', volume: 6, decay: 0.7, sustain: 0, gate: 1, pan: -0.3 }, hz: 31000, hzTo: 31000, length: 0.05 },
  x: { inst: { wave: 'noise', volume: 17, decay: 0.045, sustain: 0, gate: 1 }, hz: 24000, hzTo: 15000, length: 1.3 },
  o: { inst: { wave: 'noise', volume: 6, decay: 0.25, sustain: 0, gate: 1, pan: -0.3 }, hz: 31000, hzTo: 31000, length: 0.12 },
};

const barsOf = (chords: string): number => chords.split(' ').length;
/** 出だしの長さ（秒）。くり返すときは、ここへ戻る。 */
export const introOf = (s: Song): number => (s.intro ? (barsOf(s.intro.chords) * 4 * 60) / s.bpm : 0);
export const secondsOf = (s: Song): number => introOf(s) + (barsOf(s.chords) * 4 * 60) / s.bpm;

/** 曲を左右の音の列にする。少しずつ区切って返すので、呼ぶ側は画面を止めずに進められる。 */
export function* renderSong(s: Song): Generator<undefined, [Float32Array, Float32Array]> {
  const size = Math.round(secondsOf(s) * RATE);
  const out: [Float32Array, Float32Array] = [new Float32Array(size), new Float32Array(size)];
  if (s.intro) yield* renderPart(out, { ...s, ...s.intro, loop: false });
  // 本編の終わりの余韻は、出だしではなく本編の頭に回す
  const from = Math.round(introOf(s) * RATE);
  yield* renderPart(out.map((side) => side.subarray(from)), s);
  // くり返さない曲は、終わりの1.5秒で消えていく
  if (!s.loop) for (const side of out) for (let i = 1, n = RATE * 1.5; i <= n; i++) side[size - i] *= i / n;
  return out;
}

function* renderPart(out: readonly Float32Array[], s: Song): Generator<undefined, void> {
  const beat = 60 / s.bpm;
  const step = beat / 4;
  const GAIN = 0.15;

  for (const t of parseMml(s.lead).tones) {
    const note = { at: t.beat * beat, length: t.beats * beat, hz: hzOf(t.midi) };
    addNote(out, s.leadInst, note, GAIN, s.loop);
    // 付点8分ずつ遅れ、左右に振れながら遠ざかるこだま
    for (let k = 1; k <= 2; k++) {
      addNote(out, { ...s.leadInst, pan: k % 2 ? 0.7 : -0.7 }, { ...note, at: note.at + step * 3 * k, volume: s.leadInst.volume * s.echo ** k }, GAIN, s.loop);
    }
    yield;
  }
  const chords = s.chords.split(' ');
  for (let bar = 0; bar < chords.length; bar++) {
    const tones = chordTones(chords[bar]);
    // 3度と、7度（なければ5度）を、真ん中のドの近くに置く
    for (const [i, tone] of [tones[1], tones[3] ?? tones[2]].entries()) {
      addNote(out, { ...s.pad, pan: (i ? 1 : -1) * (s.wide ?? 0.45) }, { at: bar * 4 * beat, length: 4 * beat, hz: hzOf(55 + ((tone + 5) % 12)) }, GAIN, s.loop);
    }
    yield;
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
      const pan = s.wide === undefined ? s.arpInst.pan : Math.round(at / step) % 4 < 2 ? -s.wide : s.wide;
      addNote(out, { ...s.arpInst, pan }, { at, length, hz: hzOf(60 + tones[k % tones.length] + 12 * Math.floor(k / tones.length)) }, GAIN, s.loop);
    });
    if (s.stabs) each(s.stabs, (ch, at, length) => {
      for (const [i, tone] of tones.slice(0, 3).entries()) {
        if (ch === 'X') for (const low of [50, 62]) {
          addNote(out, { ...HIT, pan: [-0.5, 0, 0.5][i] }, { at, length, hz: hzOf(low + ((tone + 10) % 12)) }, GAIN, s.loop);
        }
        else addNote(out, { ...STAB, pan: [-0.35, 0, 0.35][i] }, { at, length, hz: hzOf(50 + ((tone + 10) % 12)) }, GAIN, s.loop);
      }
    });
    each(s.bass, (ch, at, length) => {
      const low = bassOf(chords[bar]);
      const root = low > 7 ? low - 12 : low;
      addNote(out, { ...BASS, volume: s.bassVolume ?? BASS.volume }, { at, length, hz: hzOf(36 + root + [0, 7, 12, 10][Number(ch)]) }, GAIN * 1.1, s.loop);
    });
    yield;
    for (const line of [s.drums, s.hats]) each(line, (ch, at) => {
      const d = DRUM[ch];
      addNote(out, d.inst, { at, length: d.length, hz: d.hz, hzTo: d.hzTo }, GAIN * 1.2, s.loop);
    });
    yield;
  }
}
