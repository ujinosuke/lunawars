import { describe, expect, it } from 'vitest';
import font from '../src/assets/font.json';
import { MAPS } from '../src/data/maps';
import { CAST, STAGES } from '../src/data/stages';
import { TERRAIN } from '../src/data/terrain';
import { SIDE_NAMES, UNITS, type UnitTypeId } from '../src/data/units';
import { drawIcon, drawUnit } from '../src/ui/art';
import { OUTLINE, paletteOf } from '../src/ui/painter';
import { expText, MAX_MARK, textWidth } from '../src/ui/gfx';
import { HEX_H, inset } from '../src/ui/tiles';

describe('画面の素材', () => {
  it('ドット絵は枠に収まり、1体につき透明を含め16色以内', () => {
    for (const type of Object.keys(UNITS) as UnitTypeId[]) for (const side of [0, 1] as const) {
      const all = [drawUnit(type, side, 0), drawUnit(type, side, 1, 3)];
      const colors = new Set(all.flatMap((p) => [...p.data]).map((v) => paletteOf(side)[v]));
      expect(colors.size, type).toBeLessThanOrEqual(16);
      for (const p of [...all, drawIcon(type, side)]) {
        expect(p.data.filter((v) => v > OUTLINE).length, type).toBeGreaterThan(40);
      }
      for (const p of all) expect(p.muzzle.x, type).toBeLessThanOrEqual(p.w);
    }
  });
  it('名前の文字がすべてフォントにある', () => {
    const all = [...MAPS.map((m) => m.name), ...SIDE_NAMES, ...Object.values(TERRAIN).map((t) => t.name),
      ...Object.values(UNITS).flatMap((u) => [u.kind, u.name])].join('');
    for (const ch of all) expect(font.chars).toContain(ch);
  });
  it('物語の文字がすべてフォントにあり、窓に収まる', () => {
    for (const { map, before = [], after = [], plan } of STAGES) {
      for (const ch of [map.name, ...plan].join('')) expect(font.chars).toContain(ch);
      for (const line of plan) expect(textWidth(line), line).toBeLessThanOrEqual(236);
      for (const { who, lines } of [...before, ...after]) {
        expect(lines.length).toBeLessThanOrEqual(3);
        for (const ch of (who ? CAST[who].name + CAST[who].role : '') + lines.join('')) expect(font.chars).toContain(ch);
        for (const line of lines) expect(textWidth(line), line).toBeLessThanOrEqual(who ? 184 : 236);
      }
    }
  });
  it('★8のときだけ max が付く', () => {
    expect([0, 7, 8].map(expText)).toEqual(['', '★7', `★8${MAX_MARK}`]);
    expect(textWidth(expText(8))).toBeGreaterThan(textWidth(expText(7)));
  });
  it('ヘックスの絵は隣の列とすき間なく並ぶ', () => {
    for (let y = 0; y < HEX_H; y++) expect(inset(y) + inset((y + 10) % HEX_H)).toBe(6);
  });
});
