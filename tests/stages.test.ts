import { describe, expect, it } from 'vitest';
import { hexKey, reachable } from '../src/core/movement';
import { neighbors } from '../src/core/hex';
import { createGame, defOf, factoryAt, forces } from '../src/core/state';
import { STAGES } from '../src/data/stages';
import { SCREEN_W } from '../src/ui/gfx';

describe('全体マップ', () => {
  it('どの面の場所も地図の中にあり、印が重ならない', () => {
    STAGES.forEach(({ spot: [x, y] }, i) => {
      expect(x >= 12 && x <= SCREEN_W - 12 && y >= 52 && y <= 160, `第${i + 1}面`).toBe(true);
      for (const { spot } of STAGES.slice(0, i)) expect(Math.hypot(spot[0] - x, spot[1] - y)).toBeGreaterThan(20);
    });
  });
  it('物語は最初の面の前と、最後の面のあとだけにある', () => {
    expect(STAGES.flatMap((s, i) => (s.before ? [i] : []))).toEqual([0]);
    expect(STAGES.flatMap((s, i) => (s.after ? [i] : []))).toEqual([STAGES.length - 1]);
  });
});

describe.each(STAGES.map(({ map }) => [map.name, map] as const))('面 %s', (_, map) => {
  const s = createGame(map, 1);
  it('部隊は重ならず、入れる地形にいる', () => {
    expect(new Set(s.units.map((u) => hexKey(u.pos))).size).toBe(s.units.length);
    for (const u of s.units) {
      const t = s.terrain[u.pos.r * s.cols + u.pos.c];
      expect(['mountain', 'valley', 'factory', 'camp'], `${u.type} ${hexKey(u.pos)}`).not.toContain(t);
      if (defOf(u).moveClass !== 'fixed') expect(reachable(s, u).size, `${u.type} ${hexKey(u.pos)}`).toBeGreaterThan(0);
    }
  });
  it('どの部隊も、相手の司令塔とすべての工場の隣まで道がつながっている', () => {
    for (const u of s.units) {
      if (defOf(u).moveClass === 'fixed') continue;
      const reach = reachable({ ...s, units: [u] }, u, 199);
      for (const goal of [s.camps[1 - u.side], ...s.factories.map((f) => f.pos)]) {
        expect([goal, ...neighbors(goal)].some((h) => reach.has(hexKey(h)) || hexKey(h) === hexKey(u.pos)), `${u.type} ${hexKey(goal)}`).toBe(true);
      }
    }
  });
  it('両軍に司令塔を占領できる部隊がいて、初手では届かない', () => {
    for (const side of [0, 1] as const) {
      const foot = s.units.filter((u) => u.side === side && defOf(u).canCapture);
      expect(forces(s, side).some((u) => defOf(u).canCapture)).toBe(true);
      for (const u of foot) expect(reachable(s, u).has(hexKey(s.camps[1 - side]))).toBe(false);
    }
  });
  it('工場の中身は、工場のある場所に書かれている', () => {
    for (const f of map.stock ?? []) expect(factoryAt(s, f)?.units.map((u) => u.type)).toEqual(f.units);
  });
});
