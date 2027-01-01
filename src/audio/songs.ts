import { addNote, chordTones, hzOf, parseMml, RATE, type Instrument } from './synth';

/**
 * 曲はすべてこのゲームのために書いたもの。月面の静けさと厳かさを基調に、音数を減らして長い余韻を残す。
 * 低い持続音、合唱ふうの和音2つ、主旋律、そのこだま、低い鐘の6つの音で鳴らす。
 */
export interface Song {
  bpm: number;
  loop: boolean;
  /** 1小節に1つの和音。 */
  chords: string;
  /** 主旋律。| で小節を区切る。 */
  lead: string;
  leadInst: Instrument;
  /** 和音のふくらみ方。 */
  pad: Instrument;
  /** 16分音符ごとの和音の音（0〜7、和音の数を越えると1オクターブ上）。小節ごとにくり返す。 */
  glint: readonly string[];
  /** 何小節ごとに低い鐘を1つ打つか。 */
  toll?: number;
  /** 低音の脈。k だけを使い、心拍のように弱く打つ。 */
  pulse?: readonly string[];
}

const bell: Instrument = { wave: 'bell', volume: 15, decay: 0.02, sustain: 0.25, attack: 2, gate: 1, release: 50, vibrato: 0.003, pan: -0.15 };
const flute: Instrument = { wave: 'choir', volume: 14, decay: 0.006, sustain: 0.6, attack: 20, gate: 0.95, release: 45, vibrato: 0.004, pan: -0.15 };
const far: Instrument = { ...flute, volume: 13, attack: 30 };
const pad: Instrument = { wave: 'choir', volume: 8, decay: 0.002, sustain: 0.7, attack: 75, gate: 1, release: 80 };
const glass: Instrument = { wave: 'sine', volume: 6, decay: 0.05, sustain: 0.05, attack: 2, gate: 1, release: 40, pan: 0.5 };
/** 遠くで鳴る大きな鐘 */
const TOLL: Instrument = { wave: 'bell', volume: 12, decay: 0.012, sustain: 0, attack: 1, gate: 1, release: 60, pan: 0.2 };
const drone: Instrument = { wave: 'sine', volume: 17, decay: 0.004, sustain: 0.55, attack: 24, gate: 1, release: 50 };

export const SONGS = {
  /** タイトル「静かの海」 */
  title: {
    bpm: 52, loop: true, toll: 4,
    chords: 'FM7 CM7 Am7 G FM7 CM7 Dm7 Em7 FM7 G Am7 Am7',
    lead: `
      o5 e2. c4 | o4 g1 | o5 c2 e2 | o5 d2. r4 |
      o5 a2. g4 | o5 e2. r4 | o5 f2 c2 | o4 b1 |
      o5 c2 e2 | o5 g2 d2 | o5 e1 | r1`,
    leadInst: bell, pad, glint: ['................', '........4.......', '................', '................'],
  },
  /** 月面解放軍の番「地球の出」 */
  liberation: {
    bpm: 56, loop: true, toll: 4,
    chords: 'CM7 G Em7 D CM7 G Am7 D Em7 CM7 G G',
    lead: `
      o4 b2 >g2 | o5 d2. r4 | o4 g4 b4 >d2 | o4 a2. r4 |
      o5 e2 g2 | o5 d2 <b2 | o5 c2 e2 | o5 d1 |
      o5 g2 f+4 e4 | o5 e2. d4 | o4 b1 | r1`,
    leadInst: flute, pad, glint: ['................', '........2.......'],
  },
  /** テラ社軍の番「夜の側」 */
  terra: {
    bpm: 52, loop: true, toll: 2,
    chords: 'Cm A-M7 Fm7 Gm Cm A-M7 D-M7 Gm Fm7 A-M7 Cm Cm',
    lead: `
      o5 g2. e-4 | o5 c1 | o5 e-2 c2 | o4 b-2. r4 |
      o5 g2 >c2 | o5 g2. r4 | o5 f2 a-2 | o5 d1 |
      o5 c2 e-2 | o5 c2. <b-4 | o4 g1 | r1`,
    leadInst: far, pad: { ...pad, volume: 9 }, glint: ['................'],
  },
  /** 戦闘画面「音のない砲火」。数秒で終わるので、頭から脈を打つ。 */
  battle: {
    bpm: 72, loop: true, toll: 2,
    chords: 'Am7 Am7 FM7 FM7 Dm7 Dm7 Em7 Em7',
    lead: 'o5 e2. r4 | o5 g2 e2 | o5 c2. r4 | o5 e2 c2 | o5 d2. r4 | o5 f2 d2 | o4 b2. r4 | o4 g1',
    leadInst: far, pad: { ...pad, attack: 30 }, glint: ['................'],
    pulse: ['k.k.....k.k.....'],
  },
  win: {
    bpm: 66, loop: false, toll: 2,
    chords: 'CM7 FM7 G CM7 CM7',
    lead: 'o5 e4 g4 >c2 | o5 a2 >c2 | o5 b2 >d2 | o6 c1 | r1',
    leadInst: bell, pad: { ...pad, attack: 40 }, glint: ['0...2...4...2...', '0...2...4...2...', '0...1...3...1...', '0...2...4...6...', '................'],
  },
  lose: {
    bpm: 54, loop: false, toll: 2,
    chords: 'Dm7 FM7 Am Am',
    lead: 'o5 f2 d2 | o5 c2 <a2 | o4 a1 | r1',
    leadInst: bell, pad, glint: ['................'],
  },
} satisfies Record<string, Song>;
export type SongName = keyof typeof SONGS;

const HEART: Instrument = { wave: 'sine', volume: 15, decay: 0.07, sustain: 0, attack: 2, gate: 1 };

export const secondsOf = (s: Song): number => (s.chords.split(' ').length * 4 * 60) / s.bpm;

/** 曲を左右の音の列にする。少しずつ区切って返すので、呼ぶ側は画面を止めずに進められる。 */
export function* renderSong(s: Song): Generator<undefined, [Float32Array, Float32Array]> {
  const size = Math.round(secondsOf(s) * RATE);
  const out: [Float32Array, Float32Array] = [new Float32Array(size), new Float32Array(size)];
  const beat = 60 / s.bpm;
  const step = beat / 4;
  const GAIN = 0.21;

  for (const t of parseMml(s.lead).tones) {
    const note = { at: t.beat * beat, length: t.beats * beat, hz: hzOf(t.midi) };
    addNote(out, s.leadInst, note, GAIN, s.loop);
    yield;
    // 左右に振れながら遠ざかるこだま
    for (let k = 1; k <= 3; k++) {
      addNote(out, { ...s.leadInst, pan: k % 2 ? 0.7 : -0.7 }, { ...note, at: note.at + step * 6 * k, volume: s.leadInst.volume * 0.42 ** k }, GAIN, s.loop);
    }
    yield;
  }
  const chords = s.chords.split(' ');
  for (let bar = 0; bar < chords.length; bar++) {
    const tones = chordTones(chords[bar]);
    const at = bar * 4 * beat;
    const length = 4 * beat;
    const root = tones[0] > 7 ? tones[0] - 12 : tones[0];
    addNote(out, drone, { at, length, hz: hzOf(36 + root) }, GAIN, s.loop);
    yield;
    if (s.toll && bar % s.toll === 0) addNote(out, TOLL, { at, length, hz: hzOf(48 + root) }, GAIN, s.loop);
    // 3度と、7度（なければ5度）を、真ん中のドの近くに置く
    for (const [i, tone] of [tones[1], tones[3] ?? tones[2]].entries()) {
      addNote(out, { ...s.pad, pan: i ? 0.45 : -0.45 }, { at, length, hz: hzOf(55 + ((tone + 5) % 12)) }, GAIN, s.loop);
      yield;
    }
    const each = (line: readonly string[], f: (ch: string, when: number) => void) => {
      [...line[bar % line.length]].forEach((ch, i) => { if (ch !== '.') f(ch, at + i * step); });
    };
    each(s.glint, (ch, when) => {
      const k = Number(ch);
      addNote(out, glass, { at: when, length: step * 2, hz: hzOf(72 + tones[k % tones.length] + 12 * Math.floor(k / tones.length)) }, GAIN, s.loop);
    });
    each(s.pulse ?? [''], (_, when) => addNote(out, HEART, { at: when, length: 0.35, hz: 62, hzTo: 44 }, GAIN, s.loop));
    yield;
  }
  // 段のある波形の角をやわらげる。ループの継ぎ目が鳴らないよう、終わりの値から始める
  for (const side of out) {
    let y = s.loop ? side[size - 1] : 0;
    for (let i = 0; i < size; i++) side[i] = y += (side[i] - y) * 0.4;
    // くり返さない曲は、終わりの3秒で消えていく
    if (!s.loop) for (let i = 1, n = RATE * 3; i <= n; i++) side[size - i] *= i / n;
    yield;
  }
  return out;
}
