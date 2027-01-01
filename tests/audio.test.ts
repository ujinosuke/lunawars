import { describe, expect, it } from 'vitest';
import { renderSfx, SFX, type Sfx } from '../src/audio/sfx';
import type { Score } from '../src/audio/orchestra';
import { renderSong, secondsOf, SONGS, type Song } from '../src/audio/songs';
import { chordTones, parseMml, RATE, WAVES } from '../src/audio/synth';

const peak = (d: Float32Array): number => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('音', () => {
  it('波形は32個の値でできている', () => {
    for (const w of Object.values(WAVES)) expect(w.length).toBe(32);
  });
  for (const [name, song] of Object.entries<Song | Score>(SONGS)) {
    it(`曲 ${name}: 小節の長さがそろい、長い音は和音に合い、音が割れない`, () => {
      for (const part of ['leads' in song ? null : song.intro, song].filter((x) => !!x)) {
        const chords = part.chords.split(' ');
        const bars = part.lead.split('|');
        expect(bars.length).toBe(chords.length);
        bars.forEach((bar, i) => {
          const { tones, beats } = parseMml(bar);
          expect(beats, `${i + 1}小節目`).toBe(4);
          const chord = chordTones(chords[i]).map((t) => t % 12);
          // 2拍以上のばす音は、和音の音と半音でぶつからない
          for (const t of tones.filter((x) => x.beats >= 2)) {
            const near = Math.min(...chord.map((c) => Math.min((t.midi - c + 120) % 12, (c - t.midi + 120) % 12)));
            expect(near, `${i + 1}小節目`).not.toBe(1);
          }
        });
        const lines = 'leads' in part
          ? [...part.runs.map((x) => x.line), ...part.bass.map((x) => x.line), ...part.drums.flatMap((x) => x.lines)]
          : [...part.arp, ...(part.stabs ?? []), ...part.bass, ...part.drums, ...part.hats];
        for (const p of lines) expect(p.length).toBe(16);
      }
      const steps = renderSong(song);
      let r = steps.next();
      while (!r.done) r = steps.next();
      expect(r.value[0].length).toBe(Math.round(secondsOf(song) * RATE));
      for (const side of r.value) {
        expect(peak(side)).toBeGreaterThan(0.1);
        if (!song.loop) expect(Math.abs(side[side.length - 1])).toBeLessThan(0.001);
        expect(peak(side)).toBeLessThan(1);
      }
    });
  }
  it('効果音はすべて鳴り、音が割れない', () => {
    for (const name of Object.keys(SFX) as Sfx[]) {
      const p = peak(renderSfx(name));
      expect(p, name).toBeGreaterThan(0.03);
      expect(p, name).toBeLessThan(1);
    }
  });
});
