import { describe, expect, it } from 'vitest';
import font from '../src/assets/font.json';
import { nextActions } from '../src/core/ai';
import { attackTargets, matchup } from '../src/core/combat';
import { apply } from '../src/core/game';
import { hexKey, reachable } from '../src/core/movement';
import { createGame, unitAt, type GameState } from '../src/core/state';
import { bestAttack, currentTip, learn, type Look, type Shown, type TutorState } from '../src/core/tutor';
import { LESSONS } from '../src/data/lessons';
import { STAGES } from '../src/data/stages';
import { decodeBattle } from '../src/save/battle';
import { textWidth } from '../src/ui/gfx';

const ON: TutorState = { on: true, seen: [] };
const look = (state: GameState, over: Partial<Look> = {}): Look =>
  ({ state, side: 0, picked: null, asking: false, forecast: null, factory: null, ready: 1, ...over });
const mapOf = (id: string) => STAGES.find((x) => x.map.id === id)!.map;

describe('チュートリアル', () => {
  it('説明は実在する面にあり、id が重ならない', () => {
    for (const [map, tips] of Object.entries(LESSONS)) {
      expect(STAGES.some((x) => x.map.id === map), map).toBe(true);
      expect(new Set(tips.map((t) => t.id)).size).toBe(tips.length);
    }
  });

  it('第1面は、戦車を選んで動かす手順から始まる', () => {
    const s = createGame(mapOf('stage01'), 1);
    const first = currentTip('stage01', ON, look(s))!;
    expect(first).toMatchObject({ strict: true, tip: { id: 'first-move' } });
    const tank = unitAt(s, first.at[0])!;
    const next = currentTip('stage01', ON, look(s, { picked: tank }))!;
    expect(reachable(s, tank).has(hexKey(next.at[0]))).toBe(true);
    const out = apply(s, { type: 'move', unit: tank.id, to: next.at[0] });
    const after = learn('stage01', ON, next.tip, out.events, s);
    expect(currentTip('stage01', after, look(out.state))!.tip.id).toBe('others');
    expect(currentTip('stage01', { on: false, seen: [] }, look(s))).toBeNull();
    expect(currentTip('stage06', ON, look(s))).toBeNull();
  });

  it('勧める攻撃は、そのとおりに実行できる', () => {
    let tried = 0;
    for (let seed = 1; seed <= 3; seed++) {
      let s = createGame(mapOf('stage01'), seed);
      for (let i = 0; i < 80 && !s.result; i++) {
        const plan = s.side === 0 ? bestAttack(s) : null;
        if (plan) {
          const at = hexKey(plan.from) === hexKey(plan.unit.pos) ? s : apply(s, { type: 'move', unit: plan.unit.id, to: plan.from }).state;
          expect(bestAttack(at)?.unit.id).toBe(plan.unit.id);
          expect(() => apply(at, { type: 'attack', unit: plan.unit.id, target: plan.target.id })).not.toThrow();
          tried++;
        }
        s = apply(s, nextActions(s)[0]).state;
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('どの説明も戦いの中で出て、文字がフォントにあり窓に収まる', () => {
    for (const [map, tips] of Object.entries(LESSONS)) {
      const found = new Set<string>();
      const check = (shown: Shown | null): void => {
        if (!shown) return;
        found.add(shown.tip.id);
        expect(shown.lines.length).toBeLessThanOrEqual(2);
        shown.lines.forEach((l, i) => {
          for (const ch of l) expect(font.chars).toContain(ch);
          expect(textWidth(l), l).toBeLessThanOrEqual(i === 0 ? 228 : 238);
        });
      };
      // ほかの説明に隠れないよう、1つずつ調べる
      const each = (l: Look) => { for (const t of tips) check(currentTip(map, { on: true, seen: tips.filter((x) => x !== t).map((x) => x.id) }, l)); };
      for (let seed = 1; seed <= 6 && found.size < tips.length; seed++) {
        let s = createGame(mapOf(map), seed);
        for (let i = 0; i < 400 && !s.result && found.size < tips.length; i++) {
          if (s.side === 0) {
            each(look(s, { ready: 0 }));
            for (const factory of s.factories) each(look(s, { factory }));
            for (const picked of [...s.units.filter((u) => u.side === 0), ...s.factories.flatMap((f) => (f.owner === 0 ? f.units : []))]) {
              each(look(s, { picked }));
              for (const target of attackTargets(s, picked)) each(look(s, { picked, forecast: { target, matchup: matchup(s, picked, target) } }));
            }
          }
          s = apply(s, nextActions(s)[0]).state;
        }
      }
      expect(tips.map((t) => t.id).filter((id) => !found.has(id)), map).toEqual([]);
    }
  }, 60_000);

  it('進み具合は、途中の戦いと一緒に保存できる', () => {
    const battle = { map: 'stage01', ai: 1, state: createGame(mapOf('stage01'), 1) };
    expect(decodeBattle(battle)).not.toBeNull();
    expect(decodeBattle({ ...battle, tutor: { on: true, seen: ['camp'] } })?.tutor).toEqual({ on: true, seen: ['camp'] });
    expect(decodeBattle({ ...battle, tutor: { on: 1, seen: [] } })).toBeNull();
  });
});
