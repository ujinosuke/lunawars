import type { Matchup } from '../core/combat';
import { defOf, terrainAt, type GameState, type Unit } from '../core/state';
import type { UnitTypeId } from '../data/units';
import { frame, noise, panel, rect, SCREEN_H, SCREEN_W, text, type Ctx } from './gfx';
import { SIDE_COLORS, sprite } from './sprites';
import { battleGround } from './tiles';

export const BATTLE_MS = 3000;
const FIRE = [450, 1250] as const;
const HIT = [1000, 2000] as const;
const VIEW = { y: 30, w: 122, h: 118 };

interface Panel {
  unit: Unit;
  left: number;
  type: UnitTypeId;
  stats: Matchup['attacker'];
  role: string;
  ground: HTMLCanvasElement;
}

/** 両軍が向かい合う簡易戦闘画面。月面解放軍が常に左。 */
export class BattleScene {
  private readonly panels: [Panel, Panel];

  constructor(
    s: GameState, attacker: Unit, defender: Unit,
    private readonly m: Matchup, left: readonly [number, number],
  ) {
    const make = (unit: Unit, isAttacker: boolean): Panel => ({
      unit, type: unit.type, left: left[isAttacker ? 0 : 1],
      stats: isAttacker ? m.attacker : m.defender,
      role: isAttacker ? '攻撃' : '防御',
      ground: battleGround(terrainAt(s, unit.pos), VIEW.w, VIEW.h),
    });
    const a = make(attacker, true);
    const d = make(defender, false);
    this.panels = attacker.side === 0 ? [a, d] : [d, a];
  }

  draw(ctx: Ctx, t: number): void {
    rect(ctx, '001', 0, 0, SCREEN_W, SCREEN_H);
    this.panels.forEach((p, i) => this.drawSide(ctx, p, i as 0 | 1, t));
    this.drawShots(ctx, t);
    const notes = [this.m.indirect && '間接攻撃', this.m.surrounded && '包囲'].filter(Boolean).join('  ');
    if (notes) text(ctx, notes, 128, 207, '770', 'center');
  }

  private position(i: number, side: 0 | 1, air: boolean): { x: number; y: number } {
    const x = 8 + (i % 2) * 34 + Math.floor(i / 2) * 7;
    const y = VIEW.y + (air ? 14 : 38) + Math.floor(i / 2) * 19;
    return { x: side === 0 ? x : SCREEN_W - 16 - x, y };
  }

  /** i 番目の機体が撃破される時刻。生き残るなら null。後ろの番号から減る。 */
  private deathTime(p: Panel, i: number): number | null {
    if (i < p.left || i >= p.unit.count) return null;
    const lost = p.unit.count - p.left;
    return HIT[0] + ((p.unit.count - 1 - i) / lost) * (HIT[1] - HIT[0]);
  }

  private drawSide(ctx: Ctx, p: Panel, side: 0 | 1, t: number): void {
    const ox = side === 0 ? 4 : 130;
    const def = defOf(p.unit);
    const alive = [...Array(p.unit.count).keys()].filter((i) => {
      const at = this.deathTime(p, i);
      return at === null || t < at;
    }).length;
    const color = SIDE_COLORS[side].l;
    text(ctx, def.names[side], ox + 2, 3, color);
    if (p.unit.exp > 0) text(ctx, `★${p.unit.exp}`, ox + VIEW.w - 26, 3, '770', 'right');
    text(ctx, `${def.kind} ${p.role}`, ox + 2, 15, '566');
    panel(ctx, ox + VIEW.w - 22, 5, 20, 20);
    text(ctx, String(alive), ox + VIEW.w - 12, 9, '777', 'center');

    ctx.drawImage(p.ground, ox, VIEW.y);
    const air = def.moveClass === 'air';
    for (let i = 0; i < p.unit.count; i++) {
      const pos = this.position(i, side, air);
      const death = this.deathTime(p, i);
      const bob = air ? Math.round(Math.sin(t / 180 + i) * 1.5) : 0;
      if (death !== null && t >= death) {
        explosion(ctx, pos.x + 8, pos.y + 8 + bob, t - death);
        continue;
      }
      const recoil = this.fires(p) && t >= FIRE[0] && t < FIRE[1] && Math.floor(t / 60 + i) % 4 === 0;
      const hit = death !== null && death - t < 90;
      ctx.drawImage(sprite(p.type, side, hit ? 'flash' : 'normal'), pos.x + (recoil ? (side === 0 ? -1 : 1) : 0), pos.y + bob);
    }
    frame(ctx, '245', ox - 1, VIEW.y - 1, VIEW.w + 2, VIEW.h + 2);

    panel(ctx, ox, 152, VIEW.w, 54);
    const row = (label: string, value: string, y: number, c = '777') => {
      text(ctx, label, ox + 7, y, '566');
      text(ctx, value, ox + VIEW.w - 8, y, c, 'right');
    };
    row('攻撃力', String(p.stats.attack), 155);
    row('防御力', String(p.stats.defense), 167);
    row('地形', `+${p.stats.terrain}`, 179);
    row('支援', `+${p.stats.support}`, 191, p.stats.support > 0 ? '770' : '777');
  }

  private fires(p: Panel): boolean {
    return p.stats.attack > 0;
  }

  private drawShots(ctx: Ctx, t: number): void {
    if (t < FIRE[0] || t > FIRE[1] + 300) return;
    this.panels.forEach((p, sideIndex) => {
      if (!this.fires(p)) return;
      const side = sideIndex as 0 | 1;
      const foe = this.panels[1 - side];
      for (let i = 0; i < p.unit.count; i++) {
        for (let k = 0; k < 3; k++) {
          const start = FIRE[0] + i * 35 + k * 260;
          const f = (t - start) / 260;
          if (f < 0 || f > 1) continue;
          const from = this.position(i, side, defOf(p.unit).moveClass === 'air');
          const to = this.position(Math.floor(noise(i, k, 31) * foe.unit.count), side === 0 ? 1 : 0, defOf(foe.unit).moveClass === 'air');
          const arc = this.m.indirect ? Math.sin(f * Math.PI) * 40 : 0;
          const x = Math.round(from.x + 8 + (to.x - from.x) * f);
          const y = Math.round(from.y + 6 + (to.y - from.y) * f - arc);
          rect(ctx, '740', x - 2, y, 5, 1);
          rect(ctx, '776', x - 1, y, 3, 1);
        }
      }
    });
  }
}

function explosion(ctx: Ctx, x: number, y: number, age: number): void {
  if (age > 420) return;
  const r = 3 + age / 45;
  for (let i = 0; i < 26; i++) {
    const a = noise(i, 1, 41) * Math.PI * 2;
    const d = noise(i, 2, 41) * r;
    const size = age < 200 ? 3 : 2;
    const c = age < 120 ? '777' : age < 220 ? '772' : age < 320 ? '740' : '411';
    rect(ctx, c, Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.8), size, size);
  }
}
