import { addNote, RATE, type Instrument } from './synth';

/** [波形, 始まりの高さ, 終わりの高さ, 開始ms, 長さms, 音量0〜31, 減り方] を重ねて1つの効果音にする。 */
type Layer = readonly [wave: Instrument['wave'], hz: number, hzTo: number, at: number, ms: number, volume: number, decay: number];

const repeat = (n: number, gap: number, f: (i: number) => Layer[]): Layer[] =>
  Array.from({ length: n }, (_, i) => f(i).map(([w, a, b, at, ms, v, d]): Layer => [w, a, b, at + i * gap, ms, v, d])).flat();

export const SFX = {
  cursor: [['square', 1250, 1250, 0, 22, 8, 0.3]],
  select: [['pulse', 660, 660, 0, 45, 13, 0.1], ['pulse', 990, 990, 45, 70, 13, 0.15]],
  ok: [['pulse', 880, 880, 0, 40, 14, 0.1], ['pulse', 1320, 1320, 40, 90, 14, 0.15]],
  cancel: [['pulse', 620, 420, 0, 90, 13, 0.1]],
  phase: [['bell', 523, 523, 0, 700, 13, 0.06], ['bell', 784, 784, 180, 900, 13, 0.05]],
  /** 経験値の星が「キラッ」とともる */
  exp: [['sine', 2093, 2093, 0, 130, 16, 0.1], ['sine', 2637, 2637, 45, 160, 16, 0.09], ['sine', 3136, 3136, 90, 200, 16, 0.08], ['bell', 4186, 4186, 135, 650, 17, 0.055]],
  capture: [['bell', 523, 523, 0, 90, 20, 0.05], ['bell', 659, 659, 90, 90, 20, 0.05], ['bell', 784, 784, 180, 90, 20, 0.05], ['bell', 1047, 1047, 270, 420, 22, 0.05]],
  load: [['noise', 5000, 1500, 0, 90, 14, 0.15], ['sine', 180, 70, 60, 130, 26, 0.1], ['square', 440, 440, 190, 60, 9, 0.1]],
  walk: repeat(4, 110, (i) => [['noise', i % 2 ? 2600 : 3400, 1200, 0, 50, 12, 0.3]]),
  engine: repeat(8, 62, (i) => [['saw', 62 + i * 5, 50 + i * 5, 0, 62, 15, 0.1], ['noise', 1100, 700, 0, 40, 7, 0.2]]),
  jet: [['noise', 4000, 15000, 0, 280, 8, 0], ['noise', 15000, 3500, 280, 380, 10, 0.04], ['saw', 220, 420, 0, 500, 5, 0.02]],
  wipe: [['noise', 2500, 14000, 0, 200, 10, 0.03]],
  tick: [['square', 740, 740, 0, 35, 11, 0.1], ['square', 1110, 1110, 35, 70, 11, 0.15]],
  alarm: repeat(2, 120, () => [['pulse', 880, 880, 0, 55, 14, 0.02], ['pulse', 622, 622, 58, 55, 14, 0.02]]),
  gun: repeat(4, 55, () => [['noise', 11000, 3000, 0, 45, 17, 0.35], ['square', 240, 90, 0, 35, 10, 0.3]]),
  cannon: [['noise', 9000, 900, 0, 200, 25, 0.16], ['sine', 210, 45, 0, 190, 31, 0.08]],
  howitzer: [['noise', 5000, 500, 0, 380, 25, 0.09], ['sine', 150, 32, 0, 360, 31, 0.05]],
  missile: [['noise', 3000, 15000, 0, 330, 16, 0.03], ['saw', 140, 380, 0, 300, 7, 0.03]],
  whistle: [['sine', 1900, 520, 0, 400, 12, 0]],
  hit: [['square', 1500, 500, 0, 50, 10, 0.2], ['noise', 7000, 2000, 0, 80, 12, 0.25]],
  boom: [['noise', 6500, 350, 0, 620, 30, 0.055], ['sine', 130, 28, 0, 420, 31, 0.05], ['noise', 1800, 260, 90, 560, 20, 0.05]],
} satisfies Record<string, readonly Layer[]>;
export type Sfx = keyof typeof SFX;

export function renderSfx(name: Sfx): Float32Array {
  const layers: readonly Layer[] = SFX[name];
  const ms = Math.max(...layers.map((l) => l[3] + l[4])) + 80;
  const out = new Float32Array(Math.ceil((ms / 1000) * RATE));
  for (const [wave, hz, hzTo, at, length, volume, decay] of layers) {
    addNote([out], { wave, volume, decay, sustain: 0, gate: 1 }, { at: at / 1000, length: length / 1000, hz, hzTo }, 0.3);
  }
  return out;
}
