/**
 * PCエンジンの音源にならった、32個の値（0〜31）をくり返す波形メモリ音源。
 * 音量は1.5デシベル刻み、音の変化は1/60秒ごと。ブラウザの機能は使わず、数値の列を作るだけ。
 */
export const RATE = 32000;
const TICK = RATE / 60;

const wave = (f: (i: number) => number): Float32Array => {
  const raw = Array.from({ length: 32 }, (_, i) => f(i / 32));
  const top = Math.max(...raw);
  const low = Math.min(...raw);
  const steps = raw.map((v) => Math.round(((v - low) / (top - low)) * 31) / 15.5 - 1);
  const mean = steps.reduce((a, b) => a + b, 0) / 32;
  return Float32Array.from(steps, (v) => v - mean);
};
const sin = (x: number): number => Math.sin(x * Math.PI * 2);
/** 倍音の強さから波の形を作る。 */
const harmonics = (levels: readonly number[]) => (x: number): number => levels.reduce((sum, v, k) => sum + v * sin((k + 1) * x), 0);

export const WAVES = {
  sine: wave((x) => sin(x)),
  square: wave((x) => (x < 0.5 ? 1 : 0)),
  pulse: wave((x) => (x < 0.25 ? 1 : 0)),
  saw: wave((x) => 1 - x),
  /** 金管ふう */
  brass: wave((x) => sin(x) + 0.7 * sin(2 * x) + 0.5 * sin(3 * x) + 0.35 * sin(4 * x) + 0.2 * sin(5 * x)),
  /** 笛と鈴のあいだ */
  bell: wave((x) => sin(x) + 0.45 * sin(4 * x) + 0.2 * sin(7 * x)),
  /** 遠くの合唱やオルガンふう */
  choir: wave((x) => sin(x) + 0.35 * sin(2 * x) + 0.18 * sin(3 * x) + 0.08 * sin(4 * x)),
  /** ここから4つは、管弦楽ふうの曲に使う。 */
  strings: wave(harmonics([1, 0.6, 0.45, 0.3, 0.22, 0.15, 0.1, 0.06])),
  flute: wave(harmonics([1, 0.28, 0.1, 0.03])),
  horn: wave(harmonics([1, 0.65, 0.35, 0.16, 0.07])),
  harp: wave(harmonics([1, 0.35, 0.2, 0.08, 0.04])),
  /** 太い低音 */
  bass: wave((x) => sin(x) + 0.55 * sin(2 * x) + 0.3 * sin(3 * x) + 0.1 * sin(6 * x)),
} as const;
export type Wave = keyof typeof WAVES;

export interface Instrument {
  wave: Wave | 'noise';
  /** 0〜31 */
  volume: number;
  /** 1/60秒あたりの減り方。 */
  decay: number;
  /** 減ったあとに保つ音量の割合。 */
  sustain: number;
  /** 立ち上がりの長さ（1/60秒）。 */
  attack?: number;
  /** 音の長さのうち鳴らす割合。 */
  gate?: number;
  /** 鳴り終わってから消えるまでの長さ（1/60秒）。 */
  release?: number;
  vibrato?: number;
  /** -1（左）〜1（右） */
  pan?: number;
}

export interface Note {
  /** 秒 */
  at: number;
  length: number;
  hz: number;
  /** 鳴り終わりの高さ。 */
  hzTo?: number;
  volume?: number;
}

/** 1音を書き足す。loop なら終わりを越えた分は先頭に回す。 */
export function addNote(out: readonly Float32Array[], inst: Instrument, n: Note, gain: number, loop = false): void {
  const size = out[0].length;
  const start = Math.round(n.at * RATE);
  const hold = n.length * (inst.gate ?? 0.9) * RATE;
  const release = (inst.release ?? 4) * TICK;
  const total = Math.floor(hold + release);
  const table = inst.wave === 'noise' ? null : WAVES[inst.wave];
  const peak = n.volume ?? inst.volume;
  const pan = inst.pan ?? 0;
  const sides = out.length === 1 ? [gain] : [gain * Math.min(1, 1 - pan), gain * Math.min(1, 1 + pan)];
  let phase = 0;
  let shift = 0x1a2b;
  let noiseValue = 1;
  let level = 0;
  let step = 0;
  let next = 0;
  for (let i = 0, tick = 0; i < total; i++) {
    if (i >= next) {
      // 音量と高さは1/60秒ごとにだけ変える
      const body = inst.sustain + (1 - inst.sustain) * Math.exp(-tick * inst.decay);
      const rise = Math.min(1, (tick + 1) / (inst.attack ?? 1));
      const fall = i > hold ? Math.max(0, 1 - (i - hold) / release) : 1;
      const loud = (peak * body * rise * fall) / 31;
      level = loud < 0.004 ? 0 : 10 ** (-0.075 * Math.round(Math.log10(loud) / -0.075));
      const f = i / total;
      const hz = n.hzTo === undefined ? n.hz : n.hz * (n.hzTo / n.hz) ** f;
      const sway = inst.vibrato && tick > 14 ? 1 + Math.sin(tick * 0.62) * inst.vibrato : 1;
      step = (hz * sway) / RATE;
      tick++;
      next = tick * TICK;
    }
    phase += step;
    let v: number;
    if (table) {
      phase -= Math.floor(phase);
      v = table[(phase * 32) | 0];
    } else {
      // hz の速さで進む疑似乱数
      while (phase >= 1) {
        phase--;
        shift = (shift >> 1) ^ (shift & 1 ? 0xb400 : 0);
        noiseValue = shift & 1 ? 1 : -1;
      }
      v = noiseValue;
    }
    let p = start + i;
    if (p >= size) { if (!loop) break; p %= size; }
    for (let c = 0; c < out.length; c++) out[c][p] += v * level * sides[c];
  }
}

const NAMES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export const hzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export interface Tone { beat: number; beats: number; midi: number }

/** 簡単なMML。o4 オクターブ、< > 上下、c+ c- 半音、数字は音の長さ、. 付点、r 休み。| は読み飛ばす。 */
export function parseMml(mml: string): { tones: Tone[]; beats: number } {
  const tones: Tone[] = [];
  let beat = 0;
  let octave = 4;
  const rest = mml.replace(/[\s|]/g, '').replace(/o(\d)|([<>])|([a-gr])([+-]?)(\d*)(\.?)/g, (_, o, shift, name, sharp, len, dot) => {
    if (o) octave = Number(o);
    else if (shift) octave += shift === '>' ? 1 : -1;
    else {
      const beats = (4 / Number(len || 8)) * (dot ? 1.5 : 1);
      if (name !== 'r') tones.push({ beat, beats, midi: 12 * (octave + 1) + NAMES[name] + (sharp === '+' ? 1 : sharp === '-' ? -1 : 0) });
      beat += beats;
    }
    return '';
  });
  if (rest) throw new Error(`MMLに読めない文字: ${rest}`);
  return { tones, beats: beat };
}

/** 'Am7' 'FM7' 'B-' などの和音を、根音、3度、5度、あれば7度の高さで返す。/ より後ろの低音は見ない。 */
export function chordTones(name: string): number[] {
  const m = name.match(/^([A-G])([+-]?)(m?)(M?7)?(?:\/[A-G][+-]?)?$/);
  if (!m) throw new Error(`読めない和音: ${name}`);
  const root = (NAMES[m[1].toLowerCase()] + (m[2] === '+' ? 1 : m[2] === '-' ? 11 : 0)) % 12;
  const seventh = m[4] === 'M7' ? [root + 11] : m[4] ? [root + 10] : [];
  return [root, root + (m[3] ? 3 : 4), root + 7, ...seventh];
}

/** 和音の低音の高さ（0〜11）。A-m/C なら C、/ がなければ根音。 */
export const bassOf = (name: string): number => chordTones(name.split('/').pop()!)[0];
