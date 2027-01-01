import { describe, expect, it } from 'vitest';
import { planBattle } from '../src/ui/battlePlan';

describe('戦闘画面の段取り', () => {
  it('撃破される数が結果と合い、撃破された機体はそのあと撃たない', () => {
    for (let a = 1; a <= 8; a++) for (let d = 1; d <= 8; d++) for (const indirect of [false, true]) {
      for (let aLeft = indirect ? a : 0; aLeft <= a; aLeft++) for (let dLeft = 0; dLeft <= d; dLeft++) {
        const counter = !indirect;
        const plan = planBattle([a, d], [aLeft, dLeft], [true, counter], indirect, a * 9 + d);
        const label = `${a}→${aLeft} 対 ${d}→${dLeft}`;
        expect(plan.deaths.map((t) => t.filter((x) => x !== null).length), label).toEqual([a - aLeft, d - dLeft]);
        for (const s of plan.shots) {
          expect(s.start, label).toBeLessThan(plan.deaths[s.team][s.from] ?? Infinity);
          expect(s.to, label).toBeDefined();
          if (s.kills) expect(plan.deaths[1 - s.team][s.to], label).toBe(s.hit);
        }
        expect(plan.end, label).toBeLessThan(3000);
      }
    }
  });
  it('攻撃できない側は撃たない', () => {
    expect(planBattle([8, 8], [8, 3], [true, false], false, 1).shots.every((s) => s.team === 0)).toBe(true);
  });
});
