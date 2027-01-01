import { attackTargets, matchup, resolve } from '../core/combat';
import { apply, type Action, type GameEvent } from '../core/game';
import { sameHex, type Hex } from '../core/hex';
import { canMove, hexKey, reachable, type Reach } from '../core/movement';
import { createGame, defOf, getUnit, inMap, terrainAt, TURN_LIMIT, unitAt, type GameState, type Unit } from '../core/state';
import { MAP_RILLE } from '../data/maps';
import { TERRAIN } from '../data/terrain';
import { MAX_COUNT, SIDE_NAMES, UNITS, type UnitTypeId, type Weapon } from '../data/units';
import { BATTLE_MS, BattleScene } from './battle';
import { css, makeCanvas, noise, panel, rect, SCREEN_H, SCREEN_W, text, textWidth, type Ctx } from './gfx';
import { Menu, type MenuItem } from './menu';
import { SIDE_COLORS, smallDigit, sprite } from './sprites';
import { HEX_H, HEX_W, hexFromWorld, hexOverlay, hexX, hexY, renderTerrain, worldSize } from './tiles';

const VIEW = { y: 13, h: 174 };
const EDGE = 10;
const STEP_MS = 70;

export type Button = 'confirm' | 'cancel' | 'up' | 'down' | 'left' | 'right' | 'next' | 'end';

interface Selection {
  unit: Unit;
  reach: Map<string, Reach>;
  targets: Unit[];
}

interface Anim {
  start: number;
  ms: number;
  fullScreen: boolean;
  draw: (ctx: Ctx, t: number) => void;
  done: () => void;
}

const rangeText = (w: Weapon): string => (w.range[0] === w.range[1] ? `${w.range[1]}` : `${w.range[0]}-${w.range[1]}`);

export class App {
  state: GameState;
  cursor: Hex;
  camera = { x: 0, y: 0 };
  private terrain: HTMLCanvasElement;
  private scene: 'title' | 'game' = 'title';
  private selection: Selection | null = null;
  /** 敵や行動済みユニットの移動範囲を眺めているとき。 */
  private inspect: Selection | null = null;
  private menu: Menu | null = null;
  private anim: Anim | null = null;
  /** アニメーション中に地図から隠すユニット。 */
  private hidden = -1;
  private undo: GameState | null = null;
  private pointer: { x: number; y: number } | null = null;
  private now = 0;

  constructor() {
    this.state = createGame(MAP_RILLE, Date.now() | 0);
    this.terrain = renderTerrain(this.state);
    this.cursor = this.state.camps[0];
    this.focus(this.cursor);
  }

  // ---- 入力 ----

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    if (this.menu) {
      const i = this.menu.itemAt(x, y);
      if (i >= 0) this.menu.index = i;
      return;
    }
    const h = this.hexAtScreen(x, y);
    if (h && !this.anim) this.cursor = h;
  }

  pointerLeave(): void {
    this.pointer = null;
  }

  click(x: number, y: number): void {
    if (this.skipAnim()) return;
    if (this.scene === 'title') return this.startGame();
    this.pointerMove(x, y);
    if (this.menu) {
      if (this.menu.itemAt(x, y) >= 0) this.menu.items[this.menu.index].run();
      return;
    }
    if (this.hexAtScreen(x, y)) this.confirm();
  }

  press(b: Button): void {
    this.pointer = null; // キー操作中はマウスの位置で地図を動かさない
    if (this.anim) {
      if (b === 'confirm' || b === 'cancel') this.skipAnim();
      return;
    }
    if (this.scene === 'title') {
      if (b === 'confirm') this.startGame();
      return;
    }
    if (this.menu) {
      if (b === 'up') this.menu.move(-1);
      if (b === 'down') this.menu.move(1);
      if (b === 'confirm') this.menu.items[this.menu.index].run();
      if (b === 'cancel') this.menu.onCancel?.();
      return;
    }
    const { c, r } = this.cursor;
    switch (b) {
      case 'confirm': return this.confirm();
      case 'cancel': return this.cancel();
      case 'up': return this.moveCursor({ c, r: r - 1 });
      case 'down': return this.moveCursor({ c, r: r + 1 });
      case 'left': return this.moveCursor({ c: c - 1, r });
      case 'right': return this.moveCursor({ c: c + 1, r });
      case 'next': return this.nextUnit();
      case 'end': return this.confirmEndPhase();
    }
  }

  cancel(): void {
    if (this.anim || this.scene === 'title') return;
    if (this.menu) return this.menu.onCancel?.();
    if (this.selection || this.inspect) {
      this.clearSelection();
    } else if (this.undo) {
      this.state = this.undo;
      this.undo = null;
    } else {
      this.openSystemMenu();
    }
  }

  private skipAnim(): boolean {
    if (!this.anim) return false;
    this.finishAnim();
    return true;
  }

  private moveCursor(h: Hex): void {
    if (!inMap(this.state, h)) return;
    this.cursor = h;
    this.focus(h);
  }

  private confirm(): void {
    const h = this.cursor;
    const here = unitAt(this.state, h);
    const sel = this.selection;
    if (sel) {
      const target = sel.targets.find((t) => sameHex(t.pos, h));
      if (target) return this.openForecast(sel.unit, target);
      const reach = sel.reach.get(hexKey(h));
      if (reach) return this.moveUnit(sel.unit, reach);
      this.clearSelection();
      if (!here || here.id === sel.unit.id) return;
    }
    this.inspect = null;
    if (!here) return this.openSystemMenu();
    if (here.side === this.state.side && this.isActive(here)) return this.select(here);
    const fresh: Unit = { ...here, spent: 0, moved: false };
    this.inspect = { unit: here, reach: here.side === this.state.side ? new Map() : reachable(this.state, fresh), targets: [] };
  }

  // ---- ユニットの操作 ----

  private isActive(u: Unit): boolean {
    return canMove(this.state, u) && reachable(this.state, u).size > 0 || attackTargets(this.state, u).length > 0;
  }

  private select(u: Unit): void {
    this.inspect = null;
    this.selection = {
      unit: u,
      reach: canMove(this.state, u) ? reachable(this.state, u) : new Map(),
      targets: attackTargets(this.state, u),
    };
  }

  private clearSelection(): void {
    this.selection = null;
    this.inspect = null;
  }

  private nextUnit(): void {
    const mine = this.state.units.filter((u) => u.side === this.state.side);
    const from = mine.findIndex((u) => sameHex(u.pos, this.cursor));
    const order = [...mine.slice(from + 1), ...mine.slice(0, from + 1)];
    const next = order.find((u) => this.isActive(u));
    if (!next) return;
    this.clearSelection();
    this.moveCursor(next.pos);
    this.select(next);
  }

  private dispatch(action: Action): GameEvent[] {
    const out = apply(this.state, action);
    this.state = out.state;
    return out.events;
  }

  private moveUnit(u: Unit, reach: Reach): void {
    const before = this.state;
    this.clearSelection();
    this.hidden = u.id;
    const path = reach.path;
    this.play((path.length - 1) * STEP_MS, false, (ctx, t) => {
      const f = Math.min(path.length - 1.001, t / STEP_MS);
      const i = Math.floor(f);
      const k = f - i;
      const x = hexX(path[i]) * (1 - k) + hexX(path[i + 1]) * k;
      const y = hexY(path[i]) * (1 - k) + hexY(path[i + 1]) * k;
      this.drawUnitAt(ctx, u, Math.round(x - this.camera.x), Math.round(y - this.camera.y));
    }, () => {
      this.hidden = -1;
      const events = this.dispatch({ type: 'move', unit: u.id, to: reach.hex });
      this.focus(reach.hex);
      if (events.some((e) => e.type === 'over')) return this.showResult();
      this.undo = before;
      const moved = getUnit(this.state, u.id);
      const targets = attackTargets(this.state, moved);
      if (targets.length > 0) this.openMoveMenu(moved, targets, before);
    });
  }

  private openMoveMenu(u: Unit, targets: Unit[], before: GameState): void {
    const close = () => { this.menu = null; };
    const revert = () => { close(); this.state = before; this.undo = null; this.select(getUnit(before, u.id)); };
    this.menu = new Menu([], [
      { label: '攻撃', run: () => { close(); if (targets.length === 1) this.openForecast(u, targets[0]); else this.select(u); } },
      { label: '待機', run: close },
      { label: '移動を戻す', run: revert },
    ], revert, this.beside(u.pos));
  }

  private openForecast(a: Unit, d: Unit): void {
    const m = matchup(this.state, a, d);
    const [aLeft, dLeft] = resolve(m, a, d, 10, 10);
    const name = (u: Unit) => defOf(u).names[u.side];
    const notes = [m.indirect && '間接攻撃（反撃なし）', m.surrounded && '包囲！', m.attacker.support > 0 && `攻撃支援+${m.attacker.support}`, m.defender.support > 0 && `敵の防御支援+${m.defender.support}`].filter((x): x is string => Boolean(x));
    this.clearSelection();
    this.moveCursor(d.pos);
    const close = () => { this.menu = null; };
    this.menu = new Menu([
      `${name(a)}  対  ${name(d)}`,
      `自軍 攻${m.attacker.attack} 防${m.attacker.defense}  ${a.count}機 → およそ${aLeft}機`,
      `敵軍 攻${m.defender.attack} 防${m.defender.defense}  ${d.count}機 → およそ${dLeft}機`,
      ...notes,
    ], [
      { label: '攻撃する', run: () => { close(); this.attack(a, d); } },
      { label: 'やめる', run: close },
    ], close, { x: (SCREEN_W - 190) / 2, y: hexY(d.pos) - this.camera.y + VIEW.y > 100 ? 18 : 108 });
  }

  private attack(a: Unit, d: Unit): void {
    const before = this.state;
    this.undo = null;
    const events = this.dispatch({ type: 'attack', unit: a.id, target: d.id });
    const battle = events.find((e) => e.type === 'battle')!;
    const scene = new BattleScene(before, battle.attacker, battle.defender, battle.matchup, battle.left);
    this.play(BATTLE_MS, true, (ctx, t) => scene.draw(ctx, t), () => {
      if (this.state.result) return this.showResult();
      const again = this.state.units.find((u) => u.id === a.id);
      if (again && this.isActive(again)) {
        this.moveCursor(again.pos);
        this.select(again);
      }
    });
  }

  // ---- フェイズとメニュー ----

  private startGame(): void {
    this.state = createGame(MAP_RILLE, Date.now() | 0);
    this.scene = 'game';
    this.menu = null;
    this.undo = null;
    this.clearSelection();
    this.beginPhase();
  }

  private beginPhase(): void {
    const { side, turn } = this.state;
    const first = this.state.units.find((u) => u.side === side);
    this.cursor = first ? first.pos : this.state.camps[side];
    this.focus(this.cursor);
    const close = () => { this.menu = null; };
    this.menu = new Menu([`第${turn}ターン`, `${SIDE_NAMES[side]}の番です`], [{ label: '開始', run: close }], close);
  }

  private endPhase(): void {
    this.menu = null;
    this.undo = null;
    this.clearSelection();
    const events = this.dispatch({ type: 'endPhase' });
    if (events.some((e) => e.type === 'over')) this.showResult();
    else this.beginPhase();
  }

  private confirmEndPhase(): void {
    this.clearSelection();
    const idle = this.state.units.filter((u) => u.side === this.state.side && canMove(this.state, u) && !u.moved).length;
    const close = () => { this.menu = null; };
    this.menu = new Menu(['番を終えますか？', ...(idle > 0 ? [`まだ動いていない部隊: ${idle}`] : [])], [
      { label: '番を終える', run: () => this.endPhase() },
      { label: '続ける', run: close },
    ], close);
  }

  private openSystemMenu(): void {
    const close = () => { this.menu = null; };
    const items: MenuItem[] = [
      { label: '番を終える', run: () => this.confirmEndPhase() },
      { label: '次の部隊へ', run: () => { close(); this.nextUnit(); } },
      { label: '遊び方', run: () => this.openHelp() },
      { label: '降伏', run: () => this.confirmSurrender() },
      { label: '閉じる', run: close },
    ];
    this.menu = new Menu([], items, close, this.beside(this.cursor));
  }

  private confirmSurrender(): void {
    const close = () => { this.menu = null; };
    this.menu = new Menu(['降伏しますか？'], [
      { label: 'いいえ', run: close },
      { label: '降伏する', run: () => { this.dispatch({ type: 'surrender' }); this.showResult(); } },
    ], close);
  }

  private openHelp(): void {
    const close = () => { this.menu = null; };
    this.menu = new Menu([
      '勝利条件と操作',
      '敵の司令塔を歩兵で占領するか、',
      '敵を全滅させれば勝ち。',
      '部隊を選ぶ → 行き先か赤い敵を選ぶ',
      '敵の隣（ZOC）に入ると必ず止まる',
      '両側から挟むと包囲。敵の攻防が半減',
      '目標の隣に味方がいると攻撃支援',
      '自走砲は動かずに2-4マス先を撃つ',
      'バギーは攻撃後に残りの移動力で動ける',
      '決定: 左クリック / Z・Enter',
      '取消: 右クリック / X・Esc',
      '矢印: カーソル  N: 次の部隊  E: 終了',
    ], [{ label: '閉じる', run: close }], close);
  }

  private showResult(): void {
    const { winner, reason } = this.state.result!;
    this.undo = null;
    this.clearSelection();
    const why = { capture: '司令塔を占領した', annihilation: '敵部隊を全滅させた', surrender: '相手が降伏した', timeout: `${TURN_LIMIT}ターンが過ぎた` }[reason];
    const back = () => { this.menu = null; this.scene = 'title'; };
    this.menu = new Menu(
      [winner === null ? '引き分け' : `${SIDE_NAMES[winner]}の勝利！`, winner === null && reason === 'annihilation' ? '両軍とも全滅した' : why, `第${this.state.turn}ターン`],
      [{ label: 'タイトルへ', run: back }], back);
  }

  // ---- 描画 ----

  private play(ms: number, fullScreen: boolean, draw: Anim['draw'], done: () => void): void {
    this.anim = { start: this.now, ms, fullScreen, draw, done };
  }

  private finishAnim(): void {
    const a = this.anim!;
    this.anim = null;
    a.done();
  }

  private hexAtScreen(x: number, y: number): Hex | null {
    if (y < VIEW.y || y >= VIEW.y + VIEW.h || x < 0 || x >= SCREEN_W) return null;
    return hexFromWorld(this.state, x + this.camera.x, y - VIEW.y + this.camera.y);
  }

  private beside(h: Hex): { x: number; y: number } {
    const x = hexX(h) - this.camera.x;
    return { x: x > SCREEN_W / 2 ? x - 82 : x + HEX_W + 4, y: hexY(h) - this.camera.y + VIEW.y - 6 };
  }

  private scrollTo(x: number, y: number): void {
    const { w, h } = worldSize(this.state);
    this.camera.x = Math.round(Math.max(0, Math.min(w - SCREEN_W, x)));
    this.camera.y = Math.round(Math.max(0, Math.min(h - VIEW.h, y)));
  }

  scrollBy(dx: number, dy: number): void {
    if (this.scene === 'game' && !this.menu && !this.anim) this.scrollTo(this.camera.x + dx, this.camera.y + dy);
  }

  /** h が画面の端に寄りすぎないように地図を動かす。 */
  private focus(h: Hex): void {
    const margin = 24;
    const x = hexX(h);
    const y = hexY(h);
    this.scrollTo(
      Math.max(x + HEX_W + margin - SCREEN_W, Math.min(x - margin, this.camera.x)),
      Math.max(y + HEX_H + margin - VIEW.h, Math.min(y - margin, this.camera.y)),
    );
  }

  private edgeScroll(): void {
    const p = this.pointer;
    if (!p) return;
    const before = { ...this.camera };
    if (p.y >= VIEW.y - 6 && p.y < SCREEN_H) {
      if (p.x < EDGE) this.scrollBy(-2, 0);
      if (p.x >= SCREEN_W - EDGE) this.scrollBy(2, 0);
    }
    if (p.y < VIEW.y + EDGE) this.scrollBy(0, -2);
    if (p.y >= VIEW.y + VIEW.h - EDGE && p.y < VIEW.y + VIEW.h + 4) this.scrollBy(0, 2);
    if (before.x === this.camera.x && before.y === this.camera.y) return;
    const h = this.hexAtScreen(p.x, p.y);
    if (h && !this.anim && !this.menu) this.cursor = h;
  }

  frame(ctx: Ctx, now: number): void {
    this.now = now;
    if (this.anim && now - this.anim.start >= this.anim.ms) this.finishAnim();
    ctx.imageSmoothingEnabled = false;
    if (this.scene === 'title') return this.drawTitle(ctx);
    this.edgeScroll();
    this.drawMap(ctx);
    if (!this.anim?.fullScreen) this.anim?.draw(ctx, now - this.anim.start);
    this.drawBars(ctx);
    if (this.anim?.fullScreen) this.anim.draw(ctx, now - this.anim.start);
    this.menu?.draw(ctx);
  }

  private drawMap(ctx: Ctx): void {
    rect(ctx, '000', 0, VIEW.y, SCREEN_W, VIEW.h);
    ctx.drawImage(this.terrain, -this.camera.x, VIEW.y - this.camera.y);
    const at = (img: HTMLCanvasElement, h: Hex) =>
      ctx.drawImage(img, hexX(h) - this.camera.x, hexY(h) - this.camera.y + VIEW.y);

    const sel = this.selection ?? this.inspect;
    if (sel) {
      const color = this.selection ? '477' : '745';
      for (const r of sel.reach.values()) at(hexOverlay(color, true), r.hex);
    }
    for (const u of this.state.units) {
      if (u.id === this.hidden) continue;
      this.drawUnitAt(ctx, u, hexX(u.pos) - this.camera.x, hexY(u.pos) - this.camera.y);
    }
    if (sel) at(hexOverlay('770', false, true), sel.unit.pos);
    const blink = Math.floor(this.now / 250) % 2 === 0;
    for (const t of sel?.targets ?? []) at(hexOverlay(blink ? '711' : '733', false, true), t.pos);
    // 到達できる場所にカーソルを置くと通り道を示す
    const path = this.selection?.reach.get(hexKey(this.cursor))?.path ?? [];
    for (const h of path.slice(1)) rect(ctx, '777', hexX(h) - this.camera.x + 11, hexY(h) - this.camera.y + VIEW.y + 9, 2, 2);
    if (!this.anim) at(hexOverlay(blink ? '777' : '557', false), this.cursor);
  }

  private drawUnitAt(ctx: Ctx, u: Unit, x: number, y: number): void {
    const done = u.side === this.state.side && !this.state.result && u.id !== this.hidden && !this.isActive(u);
    ctx.drawImage(sprite(u.type, u.side, done ? 'done' : 'normal'), x + 4, y + 2 + VIEW.y);
    if (u.count < MAX_COUNT) smallDigit(ctx, u.count, x + 17, y + 12 + VIEW.y, u.count <= 3 ? '744' : '777');
  }

  private drawBars(ctx: Ctx): void {
    const s = this.state;
    rect(ctx, '001', 0, 0, SCREEN_W, VIEW.y);
    rect(ctx, SIDE_COLORS[s.side].m, 0, VIEW.y - 1, SCREEN_W, 1);
    text(ctx, `TURN ${s.turn}`, 4, 0, '770');
    text(ctx, SIDE_NAMES[s.side], 128, 0, SIDE_COLORS[s.side].l, 'center');
    const count = (side: number) => s.units.filter((u) => u.side === side).length;
    const right = `${count(1)}`;
    text(ctx, right, SCREEN_W - 4, 0, SIDE_COLORS[1].l, 'right');
    text(ctx, `${count(0)} -`, SCREEN_W - 8 - textWidth(right), 0, SIDE_COLORS[0].l, 'right');

    const y = VIEW.y + VIEW.h;
    panel(ctx, 0, y, SCREEN_W, SCREEN_H - y);
    const ter = TERRAIN[terrainAt(s, this.cursor)];
    text(ctx, ter.name, SCREEN_W - 6, y + 1, '777', 'right');
    text(ctx, `防御+${ter.defense}`, SCREEN_W - 6, y + 12, '566', 'right');
    const u = unitAt(s, this.cursor);
    if (u) {
      const d = defOf(u);
      const head = `${d.kind} ${d.names[u.side]}`;
      text(ctx, head, 6, y + 1, SIDE_COLORS[u.side].l);
      text(ctx, `×${u.count}`, 10 + textWidth(head), y + 1, '777');
      const w = (x: Weapon | null) => (x ? `${x.power}(${rangeText(x)})` : '-');
      text(ctx, `対地${w(d.ground)} 対空${w(d.air)} 防${d.defense} 移${d.move}`, 6, y + 12, '777');
    }
    text(ctx, this.hint(u), 6, y + 23, '355');
  }

  private hint(u: Unit | undefined): string {
    if (this.menu || this.anim) return '';
    const sel = this.selection;
    if (sel) {
      if (sel.unit.attacked) return '残りの移動力で動けます  右/X:動かない';
      if (sel.targets.length > 0 && sel.reach.size > 0) return '行き先か、赤い敵を選ぶ  右/X:取消';
      return sel.targets.length > 0 ? '攻撃する敵を選ぶ  右/X:取消' : '行き先を選ぶ  右/X:取消';
    }
    if (this.undo) return '右クリック/X: 移動を戻す';
    if (u?.side === this.state.side) return this.isActive(u) ? '決定で部隊を選ぶ' : '行動済み';
    return u ? '決定で敵の移動範囲を見る' : '決定でメニュー  N:次の部隊  E:番を終える';
  }

  private logo: HTMLCanvasElement | null = null;

  private drawTitle(ctx: Ctx): void {
    rect(ctx, '000', 0, 0, SCREEN_W, SCREEN_H);
    ctx.fillStyle = css('446');
    for (let i = 0; i < 90; i++) {
      if (Math.floor(this.now / 300 + i) % 17 !== 0) ctx.fillRect(Math.floor(noise(i, 0, 51) * 256), Math.floor(noise(i, 1, 51) * 150), 1, 1);
    }
    if (!this.logo) {
      const g = makeCanvas(textWidth('LUNAWARS'), 12);
      text(g, 'LUNAWARS', 0, 0, '777');
      this.logo = makeCanvas(SCREEN_W, 50).canvas;
      const l = this.logo.getContext('2d')!;
      l.imageSmoothingEnabled = false;
      l.drawImage(g.canvas, Math.floor((SCREEN_W - g.canvas.width * 4) / 2), 0, g.canvas.width * 4, 48);
      l.globalCompositeOperation = 'source-atop';
      ['777', '776', '764', '753', '742', '631', '520'].forEach((c, i) => rect(l, c, 0, i === 0 ? 0 : 8 + i * 4, SCREEN_W, i === 0 ? 12 : 4));
      rect(l, '520', 0, 36, SCREEN_W, 14);
    }
    ctx.drawImage(this.logo, 0, 34);
    text(ctx, '月は、だれのものか。', 128, 84, '566', 'center');
    // 月の地平線
    for (let y = 0; y < 74; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, 330 * 330 - (330 - y) * (330 - y))));
      const x = Math.max(0, 128 - half);
      rect(ctx, y < 2 ? '777' : y < 10 ? '555' : y < 30 ? '444' : '333', x, 150 + y, Math.min(SCREEN_W, half * 2), 1);
    }
    (Object.keys(UNITS) as UnitTypeId[]).forEach((type, i) => {
      ctx.drawImage(sprite(type, 0), 14 + (i % 3) * 24 + Math.floor(i / 3) * 10, 166 + Math.floor(i / 3) * 24);
      ctx.drawImage(sprite(type, 1), 226 - (i % 3) * 24 - Math.floor(i / 3) * 10, 166 + Math.floor(i / 3) * 24);
    });
    text(ctx, '1台で2人対戦・試作版', 128, 112, '777', 'center');
    if (Math.floor(this.now / 500) % 2 === 0) text(ctx, 'クリックか Enter で開始', 128, 130, '770', 'center');
  }
}
