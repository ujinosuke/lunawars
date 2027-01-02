import type { Sfx } from '../audio/sfx';
import { expGain, weaponAgainst, type Fighter, type Matchup } from '../core/combat';
import { defOf, factoryAt, terrainAt, type GameState, type Unit } from '../core/state';
import { sameHex } from '../core/hex';
import { EXP_PERCENT, MAX_EXP, type Side } from '../data/units';
import { ART_H, ART_W } from './art';
import { backdrop } from './backdrop';
import { planBattle, type BattlePlan, type Shot } from './battlePlan';
import { expText, MAX_MARK, css, frame, noise, panel, rect, SCREEN_H, SCREEN_W, text, type Color, type Ctx } from './gfx';
import { battleSprite, SIDE_COLORS } from './sprites';

const VIEW = { y: 29, w: 127, h: 126 };
const viewX = (side: Side): number => (side === 0 ? 0 : 129);
/** 背景を余分に描いておき、登場のあいだ横へ流す幅。 */
const SCROLL = 30;

/** 戦闘画面が地図を覆うまでと、最後に開くまでの長さ。 */
export const WIPE_MS = 220;
const ENTER_MS = 650;
/** 地形、支援、包囲の効果を1つずつ足していく時刻。 */
const STEP_AT = [700, 900, 1100] as const;
const FIRE_AT = 1400;
/** 最後の撃破から、経験値を見せるまで。 */
const EXP_WAIT_MS = 600;
/** 星が1つずつともる間隔。 */
const STAR_MS = 420;
/** 経験値を見せてから、画面を閉じるまで。 */
const EXP_MS = 2300;

type ShotKind = 'bullet' | 'shell' | 'missile' | 'lob' | 'rocketLob';

interface Team {
  unit: Unit;
  side: Side;
  stats: Fighter;
  role: string;
  air: boolean;
  /** 補正前の攻撃力と防御力。 */
  base: [number, number];
  fires: boolean;
  kind: ShotKind;
  ground: HTMLCanvasElement;
  deaths: readonly (number | null)[];
  /** 戦闘後の経験値。全滅したら null。 */
  expAfter: number | null;
}

export interface Cue {
  t: number;
  sfx: Sfx;
  pan: number;
}

/** 弾の見た目。相手が航空機か、間接攻撃かでも変わる。 */
function shotKind(u: Unit, foeInAir: boolean, indirect: boolean): ShotKind {
  if (indirect) return ['artillery', 'samCar', 'rocketBuggy'].includes(u.type) ? 'rocketLob' : 'lob';
  if (defOf(u).moveClass === 'air') return u.type === 'attacker' && foeInAir ? 'bullet' : 'missile';
  if (foeInAir) return u.type === 'fortress' ? 'shell' : 'bullet';
  return ['infantry', 'bike', 'truck', 'buggy', 'antiAir'].includes(u.type) ? 'bullet' : 'shell';
}

const FIRE_SFX: Record<ShotKind, Sfx> = { bullet: 'gun', shell: 'cannon', missile: 'missile', lob: 'howitzer', rocketLob: 'missile' };

/** 両軍が向かい合って撃ち合う戦闘画面。月面解放軍が常に左。 */
export class BattleScene {
  readonly ms: number;
  readonly cues: readonly Cue[];
  /** 経験値を見せはじめる時刻。 */
  private readonly expAt: number;
  /** 0 が攻撃側、1 が防御側。 */
  private readonly teams: readonly [Team, Team];
  private readonly plan: BattlePlan;

  constructor(s: GameState, attacker: Unit, defender: Unit, private readonly m: Matchup, left: readonly [number, number], farSide = false) {
    const fires: [boolean, boolean] = [m.attacker.attack > 0, m.defender.attack > 0];
    this.plan = planBattle([attacker.count, defender.count], left, fires, m.indirect, attacker.id * 31 + defender.id + s.turn * 7);
    const gain = expGain(defender, left);
    const make = (unit: Unit, foe: Unit, i: 0 | 1): Team => {
      const t = terrainAt(s, unit.pos);
      const camp = s.camps.findIndex((c) => sameHex(c, unit.pos));
      const owner = camp >= 0 ? (camp as Side) : factoryAt(s, unit.pos)?.owner ?? null;
      const foeInAir = defOf(foe).moveClass === 'air';
      return {
        unit, side: unit.side, stats: i === 0 ? m.attacker : m.defender, role: i === 0 ? '攻撃' : '防御',
        air: defOf(unit).moveClass === 'air', fires: fires[i],
        base: [fires[i] ? weaponAgainst(unit, foe)?.power ?? 0 : 0, defOf(unit).defense],
        kind: shotKind(unit, foeInAir, m.indirect),
        ground: backdrop(t, VIEW.w + SCROLL, VIEW.h, VIEW.w / 2 + (unit.side === 0 ? SCROLL : 0), unit.side, owner, farSide),
        deaths: this.plan.deaths[i],
        expAfter: left[i] === 0 ? null : Math.min(MAX_EXP, unit.exp + gain[i]),
      };
    };
    this.teams = [make(attacker, defender, 0), make(defender, attacker, 1)];
    this.expAt = FIRE_AT + this.plan.end + EXP_WAIT_MS;
    this.ms = this.expAt + EXP_MS;
    this.cues = this.makeCues();
  }

  private makeCues(): Cue[] {
    const pan = (team: Team): number => (team.side === 0 ? -0.5 : 0.5);
    const cues: Cue[] = [{ t: 0, sfx: 'wipe', pan: 0 }];
    for (const team of this.teams) {
      const { moveClass } = defOf(team.unit);
      if (moveClass !== 'fixed') cues.push({ t: 120, sfx: moveClass === 'air' ? 'jet' : moveClass === 'foot' ? 'walk' : 'engine', pan: pan(team) });
    }
    if (this.teams.some((t) => t.stats.terrain > 0)) cues.push({ t: STEP_AT[0], sfx: 'tick', pan: 0 });
    if (this.teams.some((t) => t.stats.support > 0)) cues.push({ t: STEP_AT[1], sfx: 'tick', pan: 0 });
    if (this.m.surrounded) cues.push({ t: STEP_AT[2], sfx: 'alarm', pan: 0 });
    for (const shot of this.plan.shots) {
      const team = this.teams[shot.team];
      const foe = this.teams[1 - shot.team];
      cues.push({ t: FIRE_AT + shot.start, sfx: FIRE_SFX[team.kind], pan: pan(team) });
      if (this.m.indirect) cues.push({ t: FIRE_AT + shot.hit - 420, sfx: 'whistle', pan: pan(foe) });
      if (!shot.kills) cues.push({ t: FIRE_AT + shot.hit, sfx: 'hit', pan: pan(foe) });
    }
    for (const team of this.teams) for (const d of team.deaths) if (d !== null) cues.push({ t: FIRE_AT + d, sfx: 'boom', pan: pan(team) });
    for (const team of this.teams) for (let i = team.unit.exp; i < (team.expAfter ?? 0); i++) {
      cues.push({ t: this.starAt(team, i), sfx: 'exp', pan: pan(team) });
    }
    return cues.sort((a, b) => a.t - b.t);
  }

  /** i 番目の星がともる時刻。 */
  private starAt(team: Team, i: number): number {
    return this.expAt + 250 + (i - team.unit.exp) * STAR_MS;
  }

  /** now の時点で見せる経験値。 */
  private expShown(team: Team, now: number): number {
    let n = team.unit.exp;
    while (n < (team.expAfter ?? 0) && now >= this.starAt(team, n)) n++;
    return n;
  }

  draw(ctx: Ctx, now: number): void {
    ctx.save();
    const edge = Math.min(now / WIPE_MS, (this.ms - now) / WIPE_MS);
    if (edge < 1) {
      // 左右から交互に閉じる帯
      ctx.beginPath();
      const w = Math.round(SCREEN_W * Math.max(0, edge));
      for (let i = 0; i < 14; i++) ctx.rect(i % 2 ? SCREEN_W - w : 0, i * 16, w, 16);
      ctx.clip();
    }
    rect(ctx, '000', 0, 0, SCREEN_W, SCREEN_H);
    const t = now - FIRE_AT;
    for (const team of this.teams) this.drawView(ctx, team, now, t);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, VIEW.y, SCREEN_W, VIEW.h);
    ctx.clip();
    for (const shot of this.plan.shots) this.drawShot(ctx, shot, t);
    ctx.restore();
    rect(ctx, '000', VIEW.w, VIEW.y, 2, VIEW.h);
    rect(ctx, '245', 0, VIEW.y - 1, SCREEN_W, 1);
    rect(ctx, '245', 0, VIEW.y + VIEW.h, SCREEN_W, 1);
    for (const team of this.teams) {
      this.drawHud(ctx, team, now, t);
      if (now >= this.expAt) this.drawExp(ctx, team, now);
    }
    const notes = [this.m.indirect && '間接攻撃', this.m.surrounded && now >= STEP_AT[2] && '包囲！ 攻防が半減'].filter(Boolean).join('  ');
    if (notes) text(ctx, notes, 128, 211, '770', 'center');
    ctx.restore();
  }

  /** i 番目の機体の足元の中央。画面の外から走り込んでくる。 */
  private foot(team: Team, i: number, now: number): { x: number; y: number } {
    const row = Math.floor(i / 2);
    const k = Math.max(0, 1 - now / ENTER_MS);
    const away = defOf(team.unit).moveClass === 'fixed' ? 0 : Math.round(k * k * 130);
    const x = 30 + (1 - (i % 2)) * 44 + row * 6 - away;
    return { x: team.side === 0 ? x : SCREEN_W - x, y: VIEW.y + 65 + row * 19 };
  }

  /** 絵の中央。 */
  private body(team: Team, i: number, now: number): { x: number; y: number } {
    const { x, y } = this.foot(team, i, now);
    return { x, y: y - (team.air ? 38 - Math.round(Math.sin(now / 200 + i * 1.7) * 2) : ART_H / 2) };
  }

  private drawView(ctx: Ctx, team: Team, now: number, t: number): void {
    const { side, unit } = team;
    const ox = viewX(side);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, VIEW.y, VIEW.w, VIEW.h);
    ctx.clip();
    const shaking = team.deaths.some((d) => d !== null && t >= d && t < d + 140);
    const shake = shaking ? (Math.floor(t / 35) % 2 ? 1 : -1) : 0;
    ctx.translate(0, shake);
    const moving = now < ENTER_MS;
    const flow = Math.round(Math.max(0, 1 - now / ENTER_MS) ** 2 * SCROLL);
    ctx.drawImage(team.ground, ox - (side === 0 ? SCROLL - flow : flow), VIEW.y);

    for (let i = 0; i < unit.count; i++) {
      const { x, y } = this.foot(team, i, now);
      const death = team.deaths[i];
      const dead = death !== null && t >= death;
      if (dead) { if (!team.air) scorch(ctx, x, y, t - death, i); continue; }
      const width = team.air ? 24 : 32;
      if (defOf(unit).moveClass !== 'foot') rect(ctx, '111', x - width / 2, y - 2, width, 3);
      else rect(ctx, '111', x - 7, y - 1, 14, 2);
    }
    for (let i = 0; i < unit.count; i++) {
      const death = team.deaths[i];
      if (death !== null && t >= death) continue;
      const own = this.plan.shots.filter((s) => this.teams[s.team] === team && s.from === i && t >= s.start && t < s.start + 160);
      const kick = own.some((s) => t < s.start + 60) ? 3 : own.length > 0 ? 1 : 0;
      const animated = moving || team.air || unit.type === 'mine';
      const f = animated ? Math.floor(now / (defOf(unit).moveClass === 'foot' ? 110 : unit.type === 'mine' ? 300 : 50) + i) % 2 : 0;
      const hit = death !== null && death - t < 70;
      const { x, y } = this.body(team, i, now);
      const back = team.kind === 'bullet' ? 0 : Math.min(1, kick) * (side === 0 ? -1 : 1);
      const art = battleSprite(unit.type, side, f, kick, hit ? 'flash' : 'normal');
      const rumble = moving && !team.air ? Math.floor(now / 60 + i) % 2 : 0;
      ctx.drawImage(art.image, Math.round(x - ART_W / 2) + back, Math.round(y - ART_H / 2) - rumble);
      if (moving && !team.air) dust(ctx, x - (side === 0 ? 20 : -20), y + 12, now, i, side);
    }
    for (let i = 0; i < unit.count; i++) {
      const death = team.deaths[i];
      if (death === null || t < death) continue;
      const at = this.body(team, i, FIRE_AT + death);
      explosion(ctx, at.x, at.y + (team.air ? 0 : 3), t - death, i);
    }
    ctx.restore();
  }

  private drawShot(ctx: Ctx, shot: Shot, t: number): void {
    const age = t - shot.start;
    if (age < 0) return;
    const team = this.teams[shot.team];
    const foe = this.teams[1 - shot.team];
    const dir = team.side === 0 ? 1 : -1;
    const body = this.body(team, shot.from, FIRE_AT + shot.start);
    const { muzzle } = battleSprite(team.unit.type, team.side, 0);
    const from = { x: Math.round(body.x - ART_W / 2 + muzzle.x), y: Math.round(body.y - ART_H / 2 + muzzle.y) };
    const goal = this.body(foe, shot.to, FIRE_AT + shot.hit);
    const to = shot.kills ? goal : { x: goal.x + (noise(shot.from, shot.to, 91) - 0.5) * 26, y: goal.y + (noise(shot.from, shot.to, 92) - 0.3) * 16 };
    const flight = shot.hit - shot.start;
    const late = age - flight;

    if (age < 110) flash(ctx, from.x, from.y, dir, age, team.kind);
    if (team.kind === 'lob' || team.kind === 'rocketLob') {
      if (age < 200) puff(ctx, from.x, from.y, age, 1);
      const rocket = team.kind === 'rocketLob';
      // 上へ消えてから、相手の頭上に降ってくる
      const up = age / (flight * 0.4);
      if (up < 1) this.round(ctx, from.x + dir * up * 55, from.y - up * 130, dir * 0.4, -0.9, rocket);
      const down = (age - flight * 0.68) / (flight * 0.32);
      if (down >= 0 && late < 0) this.round(ctx, to.x - dir * (1 - down) * 50, to.y - (1 - down) * 130, dir * 0.36, 0.93, rocket);
    } else if (team.kind === 'bullet') {
      for (let k = 0; k < 4; k++) {
        const f = (age - k * 55) / (flight - 165);
        if (f < 0 || f > 1) continue;
        const x = Math.round(from.x + (to.x - from.x) * f);
        const y = Math.round(from.y + (to.y - from.y) * f + (k % 2));
        rect(ctx, '752', x - 3, y, 7, 1);
        rect(ctx, '777', x - 1, y, 3, 1);
        if (k > 0 && age - k * 55 < 30) flash(ctx, from.x, from.y, dir, 0, 'bullet');
      }
    } else if (late < 0) {
      const f = age / flight;
      const missile = team.kind === 'missile';
      const at = (g: number): [number, number] => {
        const e = missile ? g * g : g;
        return [from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + (missile ? Math.sin(g * Math.PI) * 7 : 0)];
      };
      const [x, y] = at(f);
      if (missile) for (let k = 1; k < 9; k++) {
        const g = f - k * 0.055;
        if (g > 0) { const [sx, sy] = at(g); blob(ctx, k < 3 ? '762' : k < 6 ? '666' : '444', sx, sy, k < 4 ? 1.5 : 2.2); }
      }
      this.round(ctx, x, y, dir, 0, missile);
    }
    if (late >= 0 && !shot.kills) spark(ctx, to.x, to.y, late, shot.from + shot.to);
  }

  /** 飛んでいる弾。(dx, dy) は進む向き。 */
  private round(ctx: Ctx, x: number, y: number, dx: number, dy: number, rocket: boolean): void {
    for (let k = 7; k >= 0; k--) {
      const c: Color = rocket ? (k > 5 ? '720' : k > 4 ? '771' : '777') : k > 4 ? '720' : k > 2 ? '751' : '777';
      rect(ctx, c, Math.round(x - dx * k), Math.round(y - dy * k), 2, 2);
    }
    if (rocket) rect(ctx, '710', Math.round(x + dx), Math.round(y + dy), 2, 2);
  }

  // ---- 数値 ----

  /** 戦闘の終わりに、得た経験値と増えた星を見せる。 */
  private drawExp(ctx: Ctx, team: Team, now: number): void {
    const w = 113;
    const x = viewX(team.side) + 7;
    const y = VIEW.y + 46;
    const { expAfter, unit } = team;
    if (expAfter === null) {
      panel(ctx, x, y, w, 20);
      text(ctx, '全滅', x + w / 2, y + 4, '742', 'center');
      return;
    }
    const gain = expAfter - unit.exp;
    const shown = this.expShown(team, now);
    panel(ctx, x, y, w, 46);
    text(ctx, `経験値${shown >= MAX_EXP ? MAX_MARK : ''}`, x + 7, y + 4, '777');
    text(ctx, gain > 0 ? `+${gain}` : unit.exp === MAX_EXP ? '' : '+0', x + w - 7, y + 4, gain > 0 ? '770' : '355', 'right');
    for (let i = 0; i < MAX_EXP; i++) {
      const fresh = i >= unit.exp && i < shown;
      const color = i >= shown ? '233' : fresh && now - this.starAt(team, i) < 160 ? '777' : fresh ? '772' : '750';
      text(ctx, '★', Math.round(x + 7 + i * 12.4), y + 17, color);
    }
    // ともった星から十字の光が広がり、まわりに小さな光が散る
    for (let i = unit.exp; i < shown; i++) {
      const age = now - this.starAt(team, i);
      if (age < 110) frame(ctx, '777', x - 1, y - 1, w + 2, 48);
      twinkle(ctx, Math.round(x + 12 + i * 12.4), y + 22, age, 17, 460);
      for (let k = 0; k < 7; k++) {
        const a = noise(k, i, 101) * Math.PI * 2;
        const d = 10 + noise(k, i, 102) * 22 + age * 0.012;
        twinkle(ctx, Math.round(x + 12 + i * 12.4 + Math.cos(a) * d), Math.round(y + 22 + Math.sin(a) * d * 0.8), age - 70 - k * 45, 3 + (k % 3), 260);
      }
    }
    const rate = (n: number): string => `×${EXP_PERCENT[n] / 100}`;
    const grown = shown === expAfter && EXP_PERCENT[expAfter] > EXP_PERCENT[unit.exp];
    text(ctx, '威力', x + 7, y + 30, '566');
    text(ctx, grown ? `${rate(unit.exp)}→${rate(expAfter)}` : rate(shown), x + w - 7, y + 30, grown ? '770' : '777', 'right');
  }

  private drawHud(ctx: Ctx, team: Team, now: number, t: number): void {
    const { unit, side, stats } = team;
    const def = defOf(unit);
    const ox = viewX(side);
    const c = SIDE_COLORS[side];
    const alive = team.deaths.filter((d) => d === null || t < d).length;
    const fresh = team.deaths.some((d) => d !== null && t >= d && t < d + 120);

    rect(ctx, c.d, ox, 0, VIEW.w, 2);
    text(ctx, def.name, ox + 4, 3, c.l);
    const stars = this.expShown(team, now);
    if (stars > 0) text(ctx, expText(stars), ox + VIEW.w - 30, 3, '770', 'right');
    text(ctx, `${def.kind} ${team.role}`, ox + 4, 15, '566');
    panel(ctx, ox + VIEW.w - 27, 4, 25, 21);
    bigDigit(ctx, alive, ox + VIEW.w - 19, 7, fresh ? '777' : alive <= 3 ? '742' : c.l);

    const y = VIEW.y + VIEW.h + 2;
    panel(ctx, ox, y, VIEW.w, 53);
    const [terrainOn, supportOn, allOn] = STEP_AT.map((at) => now >= at);
    const supportTo = team === this.teams[0] ? 0 : 1;
    const shown = team.base.map((v, i) => (allOn ? [stats.attack, stats.defense][i]
      : Math.min(100, v + (i === 1 && terrainOn ? stats.terrain : 0) + (i === supportTo && supportOn ? stats.support : 0))));
    const bar = (label: string, v: number, base: number, by: number, color: Color) => {
      text(ctx, label, ox + 6, by, '566');
      rect(ctx, '112', ox + 32, by + 3, 66, 6);
      const grow = Math.min(1, Math.max(0, (now - 250) / 350));
      const width = Math.round(Math.min(v, v * grow) * 0.66);
      rect(ctx, color, ox + 32, by + 3, width, 6);
      const plain = Math.round(Math.min(base, v) * 0.66);
      if (width > plain) rect(ctx, '770', ox + 32 + plain, by + 3, width - plain, 6);
      for (let i = 4; i < 66; i += 5) rect(ctx, '001', ox + 32 + i, by + 3, 1, 6);
      text(ctx, String(v), ox + VIEW.w - 6, by, '777', 'right');
    };
    bar('攻撃', shown[0], team.base[0], y + 2, '731');
    bar('防御', shown[1], team.base[1], y + 14, '256');
    const row = (label: string, v: number, on: boolean, since: number, x: number) => {
      text(ctx, label, x, y + 26, '566');
      const color = v === 0 ? '355' : now - since < 180 ? '777' : '770';
      if (on) text(ctx, `+${v}`, x + 50, y + 26, color, 'right');
    };
    row('地形', stats.terrain, terrainOn, STEP_AT[0], ox + 6);
    row('支援', stats.support, supportOn, STEP_AT[1], ox + 68);
    if (unit.exp > 0) text(ctx, `経験${expText(unit.exp)} ${unit.exp >= MAX_EXP ? '' : '与える'}損害×${EXP_PERCENT[unit.exp] / 100}`, ox + 6, y + 38, '770');
    else if (!team.fires) text(ctx, this.m.indirect ? '反撃できない' : '武器が届かない', ox + 6, y + 38, '355');
    frame(ctx, c.d, ox, y, VIEW.w, 53);
  }
}

// ---- 効果の絵 ----

/** 塗りつぶした円。 */
function blob(ctx: Ctx, c: Color, x: number, y: number, r: number): void {
  ctx.fillStyle = css(c);
  const n = Math.ceil(r);
  for (let j = -n; j <= n; j++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - j * j)));
    if (half > 0) ctx.fillRect(Math.round(x) - half, Math.round(y) + j, half * 2, 1);
  }
}

function flash(ctx: Ctx, x: number, y: number, dir: number, age: number, kind: ShotKind): void {
  const big = kind === 'bullet' ? 2 : age < 50 ? 5 : 3;
  blob(ctx, '740', x + dir * 2, y, big + 1);
  rect(ctx, '771', dir > 0 ? x : x - big * 2, y - 1, big * 2, 3);
  blob(ctx, '777', x + dir, y, big - 1);
}

/** 十字にきらめく光。size まで伸びて消える。 */
function twinkle(ctx: Ctx, x: number, y: number, age: number, size: number, life: number): void {
  if (age < 0 || age > life) return;
  const f = age / life;
  const r = Math.round(size * (f < 0.25 ? f * 4 : 1 - (f - 0.25) / 0.75));
  const core = Math.round(r / 3);
  rect(ctx, '772', x - r, y, r * 2 + 1, 1);
  rect(ctx, '772', x, y - r, 1, r * 2 + 1);
  for (let i = 1; i <= core; i++) for (const [dx, dy] of [[i, i], [-i, i], [i, -i], [-i, -i]]) rect(ctx, '775', x + Math.round(dx * 0.7), y + Math.round(dy * 0.7), 1, 1);
  rect(ctx, '777', x - core, y - 1, core * 2 + 1, 3);
  rect(ctx, '777', x - 1, y - core, 3, core * 2 + 1);
}

function puff(ctx: Ctx, x: number, y: number, age: number, seed: number): void {
  for (let i = 0; i < 4; i++) blob(ctx, i % 2 ? '555' : '444', x + (noise(i, seed, 93) - 0.5) * 14, y + (noise(i, seed, 94) - 0.5) * 8, 1 + age / 50);
}

function dust(ctx: Ctx, x: number, y: number, now: number, i: number, side: Side): void {
  for (let k = 0; k < 3; k++) {
    const f = ((now / 260 + k / 3 + i * 0.37) % 1);
    blob(ctx, f < 0.5 ? '555' : '444', x + (side === 0 ? -1 : 1) * f * 12, y - f * 4, 1 + f * 2);
  }
}

function spark(ctx: Ctx, x: number, y: number, age: number, seed: number): void {
  if (age > 200) return;
  if (age < 50) blob(ctx, '777', x, y, 3);
  for (let i = 0; i < 7; i++) {
    const a = noise(i, seed, 95) * Math.PI * 2;
    const d = 2 + (age / 200) * 9 * (0.5 + noise(i, seed, 96));
    rect(ctx, age < 90 ? '776' : '740', Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.8), 1, 1);
  }
}

/** 焼けあとと、くすぶる煙。 */
function scorch(ctx: Ctx, x: number, y: number, age: number, seed: number): void {
  if (age < 150) return;
  ctx.fillStyle = css('111');
  ctx.fillRect(x - 11, y - 3, 22, 4);
  ctx.fillRect(x - 7, y - 4, 15, 6);
  rect(ctx, '333', x - 6, y - 6, 5, 3);
  rect(ctx, '444', x - 6, y - 6, 4, 1);
  rect(ctx, '333', x + 2, y - 5, 7, 3);
  rect(ctx, Math.floor(age / 120 + seed) % 2 ? '720' : '410', x - 1, y - 3, 3, 1);
}

/** 閃光、火球、黒煙、月の弱い重力でゆっくり落ちる破片。 */
export function explosion(ctx: Ctx, x: number, y: number, age: number, seed: number): void {
  for (let i = 0; i < 6; i++) {
    const born = i * 45;
    const a = age - born;
    if (a < 0 || a > 520) continue;
    const px = x + (i === 0 ? 0 : (noise(i, seed, 97) - 0.5) * 26);
    const py = y + (i === 0 ? 0 : (noise(i, seed, 98) - 0.5) * 18) - a * 0.012;
    const r = (i === 0 ? 11 : 7) * Math.min(1, 0.45 + a / 130);
    if (a < 60) blob(ctx, '777', px, py, r);
    else if (a < 150) { blob(ctx, '740', px, py, r); blob(ctx, '772', px, py, r * 0.65); blob(ctx, '777', px - 1, py - 1, r * 0.3); }
    else if (a < 260) { blob(ctx, '410', px, py, r); blob(ctx, '720', px, py, r * 0.8); blob(ctx, '751', px, py - 1, r * 0.4); }
    else if (a < 390) { blob(ctx, '222', px, py, r * 0.9); blob(ctx, '410', px, py, r * 0.5); }
    else blob(ctx, '333', px, py, r * 0.6 * (1 - (a - 390) / 180));
  }
  if (age > 1000) return;
  for (let i = 0; i < 9; i++) {
    const vx = (noise(i, seed, 99) - 0.5) * 0.09;
    const vy = -0.05 - noise(i, seed, 100) * 0.07;
    const py = y + vy * age + 0.00013 * age * age;
    rect(ctx, age < 300 ? '762' : i % 2 ? '555' : '222', Math.round(x + vx * age), Math.round(py), i % 3 ? 2 : 3, 2);
  }
}

/** 残り機数の大きな数字。7本の棒で描く。 */
const SEGMENTS = [0x77, 0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b, 0x25, 0x7f, 0x6f] as const;
function bigDigit(ctx: Ctx, n: number, x: number, y: number, color: Color): void {
  const parts = [[1, 0, 7, 2], [0, 1, 2, 6], [7, 1, 2, 6], [1, 6, 7, 2], [0, 8, 2, 6], [7, 8, 2, 6], [1, 13, 7, 2]] as const;
  parts.forEach(([px, py, w, h], i) => rect(ctx, SEGMENTS[n] & (1 << i) ? color : '111', x + px, y + py, w, h));
}
