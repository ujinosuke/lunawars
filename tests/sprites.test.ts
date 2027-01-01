import { describe, expect, it } from 'vitest';
import font from '../src/assets/font.json';
import { MAPS } from '../src/data/maps';
import { TERRAIN } from '../src/data/terrain';
import { SIDE_NAMES, UNITS } from '../src/data/units';
import { ART } from '../src/ui/sprites';
import { HEX_H, inset } from '../src/ui/tiles';

describe('画面の素材', () => {
  it('ドット絵は縁を除いて14×14以内で、決めた色だけを使う（縁を含め16色以内）', () => {
    for (const [type, arts] of Object.entries(ART)) for (const art of arts) {
      expect(art.length, type).toBeLessThanOrEqual(14);
      for (const row of art) expect(row, type).toMatch(/^[.dmlgstwyr]{1,14}$/);
    }
  });
  it('名前の文字がすべてフォントにある', () => {
    const all = [...MAPS.map((m) => m.name), ...SIDE_NAMES, ...Object.values(TERRAIN).map((t) => t.name),
      ...Object.values(UNITS).flatMap((u) => [u.kind, ...u.names])].join('');
    for (const ch of all) expect(font.chars).toContain(ch);
  });
  it('ヘックスの絵は隣の列とすき間なく並ぶ', () => {
    for (let y = 0; y < HEX_H; y++) expect(inset(y) + inset((y + 10) % HEX_H)).toBe(6);
  });
});
