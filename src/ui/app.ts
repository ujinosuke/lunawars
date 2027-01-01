import { attackTargets, matchup, resolve, type Matchup } from '../core/combat';
import { nextActions } from '../core/ai';
import { apply, type Action, type GameEvent } from '../core/game';
import { sameHex, type Hex } from '../core/hex';
import { canMove, hexKey, reachable, unloadHexes, type Reach } from '../core/movement';
import { createGame, defOf, factoryAt, forces, getUnit, inMap, terrainAt, TURN_LIMIT, unitAt, type Factory, type GameState, type Unit } from '../core/state';
import { currentTip, hasLessons, learn, type Look, type Shown, type TutorState } from '../core/tutor';
import { MAPS, type MapDef } from '../data/maps';
import { STAGES, type Stage, type StoryPage } from '../data/stages';
import { TERRAIN } from '../data/terrain';
import { MAX_COUNT, SIDE_NAMES, type Side, type Weapon } from '../data/units';
import type { Sfx } from '../audio/sfx';
import { Sound } from '../audio/sound';
import { decodeBattle, type Battle } from '../save/battle';
import { openCloud } from '../save/cloud';
import { decodeProgress, mergeProgress, nextStage, NO_PROGRESS, sameProgress, type Progress } from '../save/progress';
import { browserStorage, Slot } from '../save/slot';
import { BattleScene, explosion, type Cue } from './battle';
import { css, expText, frame, noise, panel, rect, SCREEN_H, SCREEN_W, text, textWidth, type Ctx } from './gfx';
import { logoImage } from './logo';
import { Menu, type MenuItem } from './menu';
import { drawMoonscape } from './moonscape';
import { OperationMap } from './operationMap';
import { SIDE_COLORS, smallDigit, sprite } from './sprites';
import { Story } from './story';
import { factoryImage, HEX_H, HEX_W, hexFromWorld, hexOverlay, hexX, hexY, renderTerrain, worldSize } from './tiles';

const VIEW = { y: 13, h: 174 };
const EDGE = 10;
/** 上の帯に置くボタン。指で押しやすいよう、見た目より上下に広く受け付ける。 */
const BUTTONS = { back: { x: 162, w: 36 }, menu: { x: 202, w: 52 } } as const;
const BUTTON_HIT = { top: -24, bottom: 17 };
/** タイトルのロゴの上端。 */
const LOGO_Y = 32;
const STEP_MS = 70;
const LOGO_H = 70;
/** タイトルのロゴを続けてこの回数押すと、デバッグモードになる。 */
const DEBUG_TAPS = 5;
const DEBUG_TAP_GAP = 1000;
/** 敵AIが動く前に、どの部隊かを見せる時間。 */
const AI_PAUSE_MS = 250;
const BANNER_MS = 1100;
const TUTOR_LABEL = 'チュートリアル';
/** 説明の小窓の、画面の左右からのすき間。 */
const TIP_X = 2;
const tipHeight = (tip: Shown): number => tip.lines.length * 12 + 8;
/** 全滅した部隊が、地図の上で点滅してから爆発し、消えるまで。 */
const DOOM = { blink: 360, blast: 800, gap: 160 } as const;

export type Button = 'confirm' | 'cancel' | 'up' | 'down' | 'left' | 'right' | 'next' | 'end' | 'debug' | 'tip';

interface Selection {
  unit: Unit;
  reach: Map<string, Reach>;
  targets: Unit[];
  /** reach が積荷の降ろし先のとき。 */
  unloading?: boolean;
}

interface Anim {
  start: number;
  ms: number;
  fullScreen: boolean;
  draw: (ctx: Ctx, t: number) => void;
  /** 地図を描く前に、カメラを動かす。 */
  follow?: (t: number) => void;
  /** まだ鳴らしていない効果音。時刻の順。 */
  cues: Cue[];
  done: () => void;
}

/** 遊ぶ人が指で操作する端末か。 */
const TOUCH = matchMedia('(pointer: coarse)').matches;
/** 始めた瞬間に白く光り、タイトルが現れるまでの長さ（ミリ秒）。 */
const OPENING = 450;

const exp = (u: Unit): string => expText(u.exp);

const rangeText = (w: Weapon): string => (w.range[0] === w.range[1] ? `${w.range[1]}` : `${w.range[0]}-${w.range[1]}`);

export class App {
  readonly sound = new Sound();
  state: GameState;
  cursor: Hex;
  camera = { x: 0, y: 0 };
  private terrain: HTMLCanvasElement;
  /** boot は「クリックしてスタート」。ブラウザは操作の前に音を鳴らせないので、ここで最初の操作を待つ。 */
  private scene: 'boot' | 'title' | 'game' | 'story' = 'boot';
  /** タイトルを開いた時刻。 */
  private opened = -OPENING;
  /** scene が story のときに映す、物語か全体マップ。 */
  private story: Story | OperationMap | null = null;
  private selection: Selection | null = null;
  /** 敵や行動済みユニットの移動範囲を眺めているとき。 */
  private inspect: Selection | null = null;
  private menu: Menu | null = null;
  /** 攻撃の予想の小窓と、その相手の場所。 */
  private forecast: { menu: Menu; target: Hex; matchup: Matchup } | null = null;
  /** 移動のあとなど、1つの部隊について尋ねる小窓。 */
  private unitMenu: { menu: Menu; unit: Unit } | null = null;
  /** 中を見せている工場の小窓。 */
  private factoryMenu: { menu: Menu; factory: Factory } | null = null;
  /** この戦いの説明の進み具合。付けるかを選ぶまでは null。 */
  private tutor: TutorState | null = null;
  /** 今見せている説明と、そのときの場面。場面が変わるまで使い回す。 */
  private guide: { key: readonly unknown[]; shown: Shown | null; y: number } = { key: [], shown: null, y: 0 };
  /** 光っている場所ではない所を選んだ時刻。 */
  private missed = -Infinity;
  private anim: Anim | null = null;
  /** アニメーション中に地図から隠すユニット。 */
  private hidden = -1;
  /** 戦闘で全滅し、まだ地図の上で爆発していない部隊。state からはもう消えている。 */
  private doomed: readonly Unit[] = [];
  private undo: GameState | null = null;
  private pointer: { x: number; y: number } | null = null;
  private now = 0;
  /** AIが動かす軍。2人対戦なら null。 */
  private ai: Side | null = null;
  /** AIが続けて行う操作の残り。 */
  private aiQueue: Action[] = [];
  /** 遊んでいるマップの id。 */
  private map = MAPS[0].id;
  /** 戦いの途中。面の進み具合など別の保存は、別の名前の Slot にする。 */
  readonly saved = new Slot<Battle>('battle', decodeBattle, browserStorage());
  /** 物語でどの面まで勝ったか。 */
  private readonly savedProgress = new Slot<Progress>('campaign', decodeProgress, browserStorage());
  private progress: Progress = this.savedProgress.value ?? NO_PROGRESS;
  /** 遊んでいる間に、別の端末で進めた続きが届いた。選ぶまで上書きしない。 */
  private newer = false;
  /** 開いている「遊び方を選ぶ」。続きの有無が変わったら開き直す。 */
  private modeMenu: Menu | null = null;
  /** 開いている「面を選ぶ」。進み具合が届いたら開き直す。 */
  private stageMenu: Menu | null = null;
  /** デバッグモードか。「遊び方を選ぶ」に、全マップから選ぶ項目が増える。 */
  private debug = false;
  /** デバッグで選んだ戦いか。途中の戦いにも物語の進み具合にも、何も書かない。 */
  private trial = false;
  /** タイトルのロゴを続けて押した回数と、最後に押した時刻。 */
  private logoTaps = { count: 0, at: 0 };

  constructor() {
    this.state = createGame(MAPS[0], Date.now() | 0);
    this.terrain = renderTerrain(this.state);
    this.cursor = this.state.camps[0];
    this.focus(this.cursor);
    this.saved.onChange = (received) => {
      if (this.scene === 'game') this.newer ||= received && !this.trial && this.saved.value !== null;
      else if (this.menu && this.menu === this.modeMenu) this.openModeMenu(this.menu.index);
    };
    this.savedProgress.onChange = (received) => {
      if (received) {
        this.progress = mergeProgress(this.progress, this.savedProgress.value ?? NO_PROGRESS);
        // 届いた記録に、この端末だけの分が足りなければ送り返す
        if (!sameProgress(this.progress, this.savedProgress.value ?? NO_PROGRESS)) this.savedProgress.save(this.progress);
      }
      if (!this.menu || this.scene !== 'title') return;
      if (this.menu === this.modeMenu) this.openModeMenu(this.menu.index);
      else if (this.menu === this.stageMenu) this.openStageMenu();
    };
    const cloud = openCloud();
    void this.saved.connect(cloud);
    void this.savedProgress.connect(cloud);
  }

  // ---- 入力 ----

  /** 最初の操作を待っているか。 */
  get waiting(): boolean {
    return this.scene === 'boot';
  }

  /** 最初の操作で、曲の一撃と同時にタイトルを出す。 */
  start(): void {
    this.scene = 'title';
    this.opened = this.now;
    this.sound.bgm('title');
  }

  /** まだ送っていない保存をすぐ送る。ページが隠れるときに呼ぶ。 */
  flush(): void {
    this.saved.flush();
    this.savedProgress.flush();
  }

  /** touch なら、指を離したあとも端のスクロールが続かないように、位置を覚えない。 */
  pointerMove(x: number, y: number, touch = false): void {
    this.pointer = touch ? null : { x, y };
    if (this.onTip(x, y)) { this.pointer = null; return; } // × を狙う間に地図が動かないようにする
    if (this.menu) {
      const i = this.menu.itemAt(x, y);
      if (i >= 0 && i !== this.menu.index) {
        this.menu.index = i;
        if (!touch) this.sound.play('cursor');
      }
      return;
    }
    const h = this.scene === 'game' ? this.hexAtScreen(x, y) : null;
    if (h && !this.anim) this.cursor = h;
  }

  pointerLeave(): void {
    this.pointer = null;
  }

  click(x: number, y: number, touch = false): void {
    if (this.waiting) return this.start();
    if (this.scene === 'story') {
      this.sound.play('cursor');
      return this.story!.click(x, y);
    }
    if (this.skipAnim()) return;
    if (this.onTip(x, y)) return this.closeTip();
    this.pointerMove(x, y, touch);
    if (this.tapLogo(x, y)) return;
    if (this.menu) {
      if (this.menu.itemAt(x, y) >= 0) this.runItem();
      else if (this.onTarget(x, y)) { this.menu.select(0); this.runItem(); }
      else this.menu.scroll(this.menu.arrowAt(x, y));
      return;
    }
    if (this.aiTurn) return;
    if (this.scene === 'title') {
      this.sound.play('ok');
      return this.openModeMenu();
    }
    if (y >= BUTTON_HIT.top && y < BUTTON_HIT.bottom) {
      const on = (b: { x: number; w: number }) => x >= b.x - 2 && x < b.x + b.w + 2;
      if (on(BUTTONS.menu)) return this.openSystemMenu();
      if (on(BUTTONS.back) && this.canGoBack) return this.cancel();
    }
    if (this.hexAtScreen(x, y)) this.confirm();
  }

  press(b: Button): void {
    if (this.scene === 'story') {
      if (b !== 'confirm' && b !== 'cancel') return;
      this.sound.play('cursor');
      return b === 'confirm' ? this.story!.next() : this.story!.skip();
    }
    this.pointer = null; // キー操作中はマウスの位置で地図を動かさない
    if (this.anim) {
      if (b === 'confirm' || b === 'cancel') this.skipAnim();
      return;
    }
    if (b === 'tip') {
      if (this.tip) this.closeTip();
      return;
    }
    if (b === 'debug') {
      if (this.scene === 'title') this.startDebug();
      return;
    }
    if (this.menu) {
      if (b === 'up') this.menu.move(-1);
      if (b === 'down') this.menu.move(1);
      if (b === 'up' || b === 'down') this.sound.play('cursor');
      if (b === 'confirm') this.runItem();
      if (b === 'cancel') this.cancel();
      return;
    }
    if (this.scene === 'title') {
      if (b === 'confirm') {
        this.sound.play('ok');
        this.openModeMenu();
      }
      return;
    }
    if (this.aiTurn) return;
    const { c, r } = this.cursor;
    switch (b) {
      case 'confirm': return this.confirm();
      case 'cancel': return this.cancel();
      case 'up': return this.moveCursor({ c, r: r - 1 }, true);
      case 'down': return this.moveCursor({ c, r: r + 1 }, true);
      case 'left': return this.moveCursor({ c: c - 1, r }, true);
      case 'right': return this.moveCursor({ c: c + 1, r }, true);
      case 'next': return this.nextUnit();
      case 'end': return this.confirmEndPhase();
    }
  }

  /** ロゴを続けて押した回数を数え、足りたらデバッグモードにする。 */
  private tapLogo(x: number, y: number): boolean {
    if (this.scene !== 'title' || y < LOGO_Y || y >= LOGO_Y + LOGO_H || this.menu?.contains(x, y)) return false;
    const { count, at } = this.logoTaps;
    this.logoTaps = { count: this.now - at < DEBUG_TAP_GAP ? count + 1 : 1, at: this.now };
    if (this.logoTaps.count < DEBUG_TAPS) return false;
    this.logoTaps.count = 0;
    this.startDebug();
    return true;
  }

  private startDebug(): void {
    this.debug = true;
    this.sound.play('capture');
    this.openDebugMenu();
  }

  /** 攻撃の予想を出している間に、その相手の上か。小窓に隠れた所は含まない。 */
  private onTarget(x: number, y: number): boolean {
    const h = this.hexAtScreen(x, y);
    return Boolean(this.forecast && this.menu === this.forecast.menu && !this.menu.contains(x, y) && h && sameHex(h, this.forecast.target));
  }

  private runItem(): void {
    this.sound.play('ok');
    this.menu!.items[this.menu!.index].run();
  }

  /** 「戻す」で取り消せるものがあるか。 */
  private get canGoBack(): boolean {
    return !this.aiTurn && !this.menu && Boolean(this.selection || this.inspect || this.undo);
  }

  cancel(): void {
    if (this.anim || this.scene === 'story') return; // 右クリックの誤操作で物語をとばさない
    if (this.menu) {
      if (this.menu.onCancel) this.sound.play('cancel');
      return this.menu.onCancel?.();
    }
    if (this.waiting || this.scene === 'title' || this.aiTurn) return;
    this.sound.play('cancel');
    if (this.stopAfterAttack()) return;
    if (this.selection || this.inspect) {
      this.clearSelection();
    } else if (this.undo) {
      this.setState(this.undo);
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

  private moveCursor(h: Hex, sound = false): void {
    if (!inMap(this.state, h)) return;
    if (sound) this.sound.play('cursor');
    this.cursor = h;
    this.focus(h);
  }

  private confirm(): void {
    const h = this.cursor;
    const here = unitAt(this.state, h);
    const sel = this.selection;
    const { tip } = this;
    if (tip?.strict && !tip.at.some((x) => sameHex(x, h))) {
      this.sound.play('cancel');
      this.missed = this.now;
      return;
    }
    if (sel) {
      const target = sel.targets.find((t) => sameHex(t.pos, h));
      if (target) return this.openForecast(sel.unit, target);
      const reach = sel.reach.get(hexKey(h));
      if (reach) return sel.unloading ? this.unload(sel.unit, reach) : this.moveUnit(sel.unit, reach);
      if (here?.id === sel.unit.id && this.stopAfterAttack()) return;
      this.clearSelection();
      if (!here || here.id === sel.unit.id) return;
    }
    this.inspect = null;
    const factory = factoryAt(this.state, h);
    if (factory) {
      this.sound.play('select');
      return this.openFactory(factory);
    }
    if (!here) return; // 空いた場所では何も開かない。メニューはボタンか取消で開く
    if (here.side === this.state.side && this.isActive(here)) return this.choose(here);
    const fresh: Unit = { ...here, spent: 0, moved: false };
    this.inspect = { unit: here, reach: here.side === this.state.side ? new Map() : reachable(this.state, fresh), targets: [] };
  }

  // ---- ユニットの操作 ----

  private canGo(u: Unit): boolean {
    return canMove(this.state, u) && reachable(this.state, u).size > 0;
  }

  private isActive(u: Unit): boolean {
    return this.canGo(u) || attackTargets(this.state, u).length > 0 || unloadHexes(this.state, u).length > 0;
  }

  /** 積荷を降ろせる輸送ユニットは、先に何をするかを尋ねる。 */
  private choose(u: Unit): void {
    if (unloadHexes(this.state, u).length === 0) return this.select(u);
    const targets = attackTargets(this.state, u);
    if (!this.canGo(u) && targets.length === 0) return this.selectUnload(u);
    const close = () => { this.menu = null; };
    this.menu = new Menu([], [
      { label: this.canGo(u) ? '移動・攻撃' : '攻撃', run: () => { close(); this.select(u); } },
      { label: '積荷を降ろす', run: () => { close(); this.selectUnload(u); } },
      { label: '閉じる', run: close },
    ], close, this.beside(u.pos));
    this.unitMenu = { menu: this.menu, unit: u };
  }

  /** 攻撃後の再移動を選んでいるバギーを、その場で行動終了にする。 */
  private stopAfterAttack(): boolean {
    const sel = this.selection;
    if (!sel?.unit.attacked || sel.unloading) return false;
    this.clearSelection();
    this.dispatch({ type: 'wait', unit: sel.unit.id });
    return true;
  }

  private selectUnload(u: Unit): void {
    const reach = unloadHexes(this.state, u).map((hex): [string, Reach] => [hexKey(hex), { hex, cost: 0, path: [u.pos, hex] }]);
    this.inspect = null;
    this.selection = { unit: u, reach: new Map(reach), targets: [], unloading: true };
  }

  private openFactory(f: Factory): void {
    const close = () => { this.menu = null; };
    const owner = f.owner === null ? '中立の工場' : `${SIDE_NAMES[f.owner]}の工場`;
    const mine = f.owner === this.state.side;
    const can = (u: Unit) => mine && this.canGo(u);
    const note = f.units.length === 0 ? '格納中の部隊はない'
      : f.units.some(can) ? '工場の隣に配置する部隊を選ぶ'
        : mine ? '今は配置できる部隊がない' : '歩兵で占領すると、中の部隊が手に入る';
    this.menu = new Menu([owner, note], [
      ...f.units.map((u): MenuItem => {
        const d = defOf(u);
        const ready = can(u);
        return {
          label: `${d.kind} ${exp(u)}`,
          detail: `地${d.ground?.power ?? '-'} 空${d.air?.power ?? '-'} 防${d.defense} 移${d.move}`,
          icon: sprite(u.type, f.owner ?? this.state.side, ready || !mine ? 'normal' : 'done'),
          run: () => { if (ready) { close(); this.select(u); } },
        };
      }),
      { label: '閉じる', run: close },
    ], close);
    this.factoryMenu = { menu: this.menu, factory: f };
  }

  private select(u: Unit): void {
    this.inspect = null;
    this.sound.play('select');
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
    const ready = this.state.factories.filter((f) => f.owner === this.state.side && f.units.some((u) => this.canGo(u)));
    const stops = [...mine.filter((u) => this.isActive(u)).map((u) => u.pos), ...ready.map((f) => f.pos)];
    // 今の場所の次から探し、最後まで行ったら先頭に戻る
    const next = stops[(stops.findIndex((h) => sameHex(h, this.cursor)) + 1) % stops.length];
    if (!next) return;
    this.clearSelection();
    this.moveCursor(next);
    const unit = unitAt(this.state, next);
    if (unit) this.select(unit);
  }

  private dispatch(action: Action): GameEvent[] {
    const before = this.state;
    const out = apply(before, action);
    // 待機は移動の続きなので、見せたばかりの説明を終わりにしない
    if (this.tutor && before.side !== this.ai && action.type !== 'wait') this.tutor = learn(this.map, this.tutor, this.guide.shown?.tip ?? null, out.events, before);
    this.setState(out.state);
    return out.events;
  }

  /** 状態を変えるたびに保存し、いつ閉じても続きから遊べるようにする。 */
  private setState(state: GameState): void {
    this.state = state;
    this.keepBattle();
    // 結果の画面を見る前に閉じても、勝った記録が残るようにする
    if (state.result?.winner === 0 && this.stage) this.recordWin(this.stage.map.id, state.turn);
  }

  private keepBattle(): void {
    this.store({ map: this.map, ai: this.ai, state: this.state, ...(this.tutor && { tutor: this.tutor }) });
  }

  /** 途中の戦いを保存する。null なら消す。 */
  private store(battle: Battle | null): void {
    if (!this.newer && !this.trial) this.saved.save(battle);
  }

  private recordWin(id: string, turn: number): void {
    if (this.trial) return;
    const next = mergeProgress(this.progress, { cleared: { [id]: turn } });
    if (sameProgress(next, this.progress)) return;
    this.progress = next;
    this.savedProgress.save(next);
  }

  private moveUnit(u: Unit, reach: Reach): void {
    const before = this.state;
    this.clearSelection();
    this.animateMove(u, reach.path, () => {
      const events = this.dispatch({ type: 'move', unit: u.id, to: reach.hex });
      this.focus(reach.hex);
      if (events.some((e) => e.type === 'over')) return this.showResult();
      this.undo = before;
      const captured = events.find((e) => e.type === 'factoryCaptured');
      if (captured) {
        this.sound.play('capture');
        return this.openCaptured(reach.hex, captured.gained);
      }
      if (events.some((e) => e.type === 'loaded' || e.type === 'stored')) this.sound.play('load');
      this.openMoveMenu(reach.hex, u.id, before);
    });
  }

  /** follow なら、動く部隊をカメラで追う。 */
  private animateMove(u: Unit, path: readonly Hex[], done: () => void, pause = 0, follow = false): void {
    this.hidden = u.id;
    const { moveClass } = defOf(u);
    const sfx: Sfx = moveClass === 'air' ? 'jet' : moveClass === 'foot' ? 'walk' : 'engine';
    const at = (t: number): { x: number; y: number } => {
      const f = Math.max(0, Math.min(path.length - 1.001, (t - pause) / STEP_MS));
      const i = Math.floor(f);
      const k = f - i;
      return { x: hexX(path[i]) * (1 - k) + hexX(path[i + 1]) * k, y: hexY(path[i]) * (1 - k) + hexY(path[i + 1]) * k };
    };
    this.play((path.length - 1) * STEP_MS + pause, false, (ctx, t) => {
      const { x, y } = at(t);
      this.drawUnitAt(ctx, u, Math.round(x - this.camera.x), Math.round(y - this.camera.y));
    }, () => {
      this.hidden = -1;
      done();
    }, follow ? (t) => { const { x, y } = at(t); this.focusPoint(x, y); } : undefined, [{ t: pause, sfx, pan: 0 }]);
  }

  private unload(transport: Unit, reach: Reach): void {
    const before = this.state;
    const cargo = transport.cargo!;
    this.clearSelection();
    this.dispatch({ type: 'unload', unit: transport.id, to: reach.hex });
    this.sound.play('load');
    this.undo = before;
    this.moveCursor(reach.hex);
    this.openMoveMenu(reach.hex, cargo.id, before);
  }

  private openCaptured(at: Hex, gained: readonly Unit[]): void {
    const close = () => { this.menu = null; };
    const names = gained.map((u) => defOf(u).name);
    const rows = Array.from({ length: Math.ceil(names.length / 3) }, (_, i) => names.slice(i * 3, i * 3 + 3).join('、'));
    this.menu = new Menu(['工場を占領した！', ...(rows.length > 0 ? ['今すぐ配置できる部隊:', ...rows] : []), '占領した歩兵は格納され、★+4'], [
      ...(gained.length > 0 ? [{ label: '工場を開く', run: () => this.openFactory(factoryAt(this.state, at)!) }] : []),
      { label: '閉じる', run: close },
    ], close);
  }

  /** 動いたあとにできることがあれば尋ねる。搭載や格納で地図から消えていれば何もしない。 */
  private openMoveMenu(at: Hex, id: number, before: GameState): void {
    const u = unitAt(this.state, at);
    if (u?.id !== id) return;
    const targets = attackTargets(this.state, u);
    const unloadable = unloadHexes(this.state, u).length > 0;
    if (targets.length === 0 && !unloadable) return;
    const close = () => { this.menu = null; };
    const revert = () => {
      close();
      this.setState(before);
      this.undo = null;
      // 降ろす前に戻したときは、積荷に戻っていて地図にいない
      if (!before.units.some((x) => x.cargo?.id === id)) this.select(getUnit(before, id));
    };
    const items: MenuItem[] = [
      { label: '待機', run: () => { close(); this.dispatch({ type: 'wait', unit: id }); } },
      { label: '戻す', run: revert },
    ];
    if (unloadable) items.unshift({ label: '積荷を降ろす', run: () => { close(); this.selectUnload(u); } });
    if (targets.length > 0) {
      items.unshift({ label: '攻撃', run: () => { close(); if (targets.length === 1) this.openForecast(u, targets[0]); else this.select(u); } });
    }
    this.menu = new Menu([], items, revert, this.beside(u.pos));
    this.unitMenu = { menu: this.menu, unit: u };
  }

  private openForecast(a: Unit, d: Unit): void {
    const m = matchup(this.state, a, d);
    const [aLeft, dLeft] = resolve(m, a, d, 10, 10);
    const name = (u: Unit) => defOf(u).name + exp(u);
    const notes = [m.indirect && '間接攻撃（反撃なし）', m.surrounded && '包囲！', m.attacker.support > 0 && `攻撃支援+${m.attacker.support}`, m.defender.support > 0 && `敵の防御支援+${m.defender.support}`].filter((x): x is string => Boolean(x));
    this.clearSelection();
    this.moveCursor(d.pos);
    const close = () => { this.menu = null; };
    const top = hexY(d.pos) - this.camera.y + VIEW.y;
    const menu = new Menu([
      `${name(a)}  対  ${name(d)}`,
      `自軍 攻${m.attacker.attack} 防${m.attacker.defense}  ${a.count}機 → およそ${aLeft}機`,
      `敵軍 攻${m.defender.attack} 防${m.defender.defense}  ${d.count}機 → およそ${dLeft}機`,
      ...(notes.length > 0 ? [notes.join(' ')] : []), // 1行にまとめ、小窓が相手に重ならない高さに抑える
    ], [
      { label: '攻撃する', run: () => { close(); this.attack(a, d); } },
      { label: 'やめる', run: close },
    ], close, (_, h) => ({ x: (SCREEN_W - 190) / 2, y: top - h - 3 >= 2 ? Math.max(2, Math.min(18, top - h - 3)) : Math.max(108, top + HEX_H + 3) }));
    this.menu = menu;
    this.forecast = { menu, target: d.pos, matchup: m };
  }

  private attack(a: Unit, d: Unit): void {
    this.playBattle(a, d, () => {
      const again = this.state.units.find((u) => u.id === a.id);
      if (again && this.isActive(again)) {
        this.moveCursor(again.pos);
        this.select(again);
      }
    });
  }

  private playBattle(a: Unit, d: Unit, done: () => void): void {
    const before = this.state;
    this.undo = null;
    const events = this.dispatch({ type: 'attack', unit: a.id, target: d.id });
    const battle = events.find((e) => e.type === 'battle')!;
    const scene = new BattleScene(before, battle.attacker, battle.defender, battle.matchup, battle.left, this.stage?.farSide);
    // 戦闘画面が閉じていく間も地図に見えるよう、ここから描いておく
    this.doomed = [battle.defender, battle.attacker].filter((u) => !this.state.units.some((x) => x.id === u.id));
    this.sound.setBattle(true);
    this.play(scene.ms, true, (ctx, t) => scene.draw(ctx, t), () => {
      this.sound.setBattle(false);
      this.explodeDoomed(() => {
        if (this.state.result) this.showResult();
        else done();
      });
    }, undefined, scene.cues);
  }

  /** 全滅した部隊を地図の上で爆発させて消す。相打ちなら少しずらして続ける。 */
  private explodeDoomed(done: () => void): void {
    const units = this.doomed;
    if (units.length === 0) return done();
    const blastAt = (i: number): number => DOOM.blink + i * DOOM.gap;
    this.play(blastAt(units.length - 1) + DOOM.blast, false, (ctx, t) => {
      this.doomed = units.filter((_, i) => t < blastAt(i) + 60); // 閃光に隠れてから消す
      units.forEach((u, i) => {
        const x = hexX(u.pos) - this.camera.x;
        const y = hexY(u.pos) - this.camera.y + VIEW.y;
        if (t >= blastAt(i)) explosion(ctx, x + HEX_W / 2, y + HEX_H / 2, t - blastAt(i), u.id);
        else if (Math.floor(t / 60) % 2) ctx.drawImage(sprite(u.type, u.side, 'flash'), x + 1, y + 1);
      });
    }, () => {
      this.doomed = [];
      done();
    }, undefined, units.map((_, i) => ({ t: blastAt(i), sfx: 'boom', pan: 0 })));
  }

  // ---- 敵AIの番 ----

  private get aiTurn(): boolean {
    return this.scene === 'game' && this.ai === this.state.side && !this.state.result;
  }

  /** AIの操作を1つ進める。アニメーションが終わるたびに呼ばれる。 */
  private aiStep(): void {
    if (this.aiQueue.length === 0) this.aiQueue = nextActions(this.state);
    const action = this.aiQueue.shift()!;
    const wait = (ms: number, done: () => void = () => {}) => this.play(ms, false, () => {}, done);
    switch (action.type) {
      case 'move': {
        const u = getUnit(this.state, action.unit);
        const { path } = reachable(this.state, u).get(hexKey(action.to))!;
        this.moveCursor(u.pos);
        return this.animateMove(u, path, () => {
          const events = this.dispatch(action);
          this.moveCursor(action.to);
          if (events.some((e) => e.type === 'over')) return this.showResult();
          if (events.some((e) => e.type === 'factoryCaptured')) this.banner('敵が工場を占領した！', 'capture');
        }, AI_PAUSE_MS, true);
      }
      case 'unload':
        this.dispatch(action);
        this.sound.play('load');
        this.moveCursor(action.to);
        return wait(AI_PAUSE_MS * 2);
      case 'attack': {
        const a = getUnit(this.state, action.unit);
        const d = getUnit(this.state, action.target);
        this.moveCursor(a.pos);
        this.moveCursor(d.pos);
        this.inspect = { unit: a, reach: new Map(), targets: [d] };
        return wait(AI_PAUSE_MS * 2, () => {
          this.clearSelection();
          this.playBattle(a, d, () => {});
        });
      }
      case 'endPhase':
        return this.endPhase();
      default:
        this.dispatch(action);
    }
  }

  private banner(message: string, sfx: Sfx): void {
    this.sound.play(sfx);
    const w = textWidth(message) + 24;
    this.play(BANNER_MS, false, (ctx) => {
      panel(ctx, Math.round((SCREEN_W - w) / 2), 88, w, 24);
      text(ctx, message, SCREEN_W / 2, 94, '770', 'center');
    }, () => {});
  }

  // ---- フェイズとメニュー ----

  private openModeMenu(index?: number): void {
    const { value } = this.saved;
    const start = (ai: Side | null) => () => { this.ai = ai; this.openMapMenu(); };
    this.menu = this.modeMenu = new Menu(['遊び方を選ぶ'], [
      { label: '続きから', detail: value ? this.describe(value) : this.saved.checking ? '確認中' : 'なし', run: () => this.resume() },
      { label: '物語で遊ぶ', detail: this.nextUp < STAGES.length ? `第${this.nextUp + 1}面から` : '全面クリア', run: () => this.openStageMenu() },
      { label: '1人で自由に遊ぶ', detail: `敵は${SIDE_NAMES[1]}`, run: start(1) },
      { label: '2人で対戦', detail: '1台を交代で使う', run: start(null) },
      { label: '音の設定', run: () => this.openSound(() => this.openModeMenu()) },
      ...(this.debug ? [{ label: 'デバッグ', detail: '全マップから選ぶ', run: () => this.openDebugMenu() }] : []),
    ], () => { this.menu = null; }, { x: 40, y: 104 });
    this.menu.index = index ?? (value ? 0 : 1);
  }

  private describe({ map, state }: Battle): string {
    const i = STAGES.findIndex((x) => x.map.id === map);
    const name = i >= 0 ? `第${i + 1}面 ${STAGES[i].map.name}` : MAPS.find((m) => m.id === map)?.name ?? '';
    return `${name} ${state.result ? '決着' : `第${state.turn}ターン`}`;
  }

  private resume(): void {
    const battle = this.saved.value;
    if (!battle) return;
    this.ai = battle.ai;
    this.map = battle.map;
    this.state = battle.state;
    this.tutor = battle.tutor ?? null;
    this.enterGame();
    if (this.state.result) this.showResult();
    else this.beginPhase();
  }

  /** 別の端末で進めた続きが届いたとき、どちらで遊ぶかを尋ねる。 */
  private openNewer(): void {
    const value = this.saved.value!;
    this.clearSelection();
    const keep = () => { this.menu = null; this.newer = false; this.setState(this.state); };
    this.menu = new Menu(['別の端末で進めた続きがあります', this.describe(value)], [
      { label: 'その続きから遊ぶ', run: () => this.resume() },
      { label: 'この画面のまま遊ぶ', detail: '上の続きは消える', run: keep },
    ], null);
  }

  private toTitle(): void {
    this.menu = null;
    this.undo = null;
    this.newer = false;
    this.trial = false;
    this.clearSelection();
    this.scene = 'title';
    this.sound.bgm('title');
  }

  private openMapMenu(): void {
    const close = () => this.openModeMenu();
    this.menu = new Menu(['戦場を選ぶ'], MAPS.map((map) => ({
      label: map.name, detail: map.stock ? '全部隊・工場あり' : '小さな戦場・工場なし', run: () => this.confirmStart(() => this.startGame(map), () => this.openMapMenu()),
    })), close, { x: 40, y: 104 });
  }

  /** 進み具合に関わらず、全部の面と自由対戦の戦場から選ぶ。 */
  private openDebugMenu(): void {
    const item = (label: string, detail: string, start: () => void): MenuItem => ({ label, detail, run: () => { this.trial = true; start(); } });
    this.menu = new Menu(['デバッグ: マップを選ぶ', '勝敗も途中の戦いも保存しません'], [
      ...STAGES.map(({ map }, i) => item(`第${i + 1}面 ${map.name}`, '', () => this.playStage(i))),
      ...MAPS.map((map) => item(map.name, '自由対戦', () => this.startStage(map))),
    ], () => this.openModeMenu(), { x: 40, y: 104 });
  }

  /** 途中の戦いがあれば、消してよいかを確かめてから start を呼ぶ。 */
  private confirmStart(start: () => void, back: () => void): void {
    const { value } = this.saved;
    if (this.trial || !value || value.state.result) return start();
    this.menu = new Menu(['新しく始めますか？', '途中の戦いは消えます', this.describe(value)], [
      { label: 'やめる', run: back },
      { label: '新しく始める', run: start },
    ], back);
  }

  // ---- 物語 ----

  /** いま戦っている面。自由に遊ぶ戦いなら undefined。 */
  private get stage(): Stage | undefined {
    return STAGES.find((x) => x.map.id === this.map);
  }

  /** 次に挑む面の番号。 */
  private get nextUp(): number {
    return nextStage(this.progress, STAGES.map((x) => x.map.id));
  }

  private openStageMenu(): void {
    const close = () => this.openModeMenu();
    const { nextUp } = this;
    this.menu = this.stageMenu = new Menu(['面を選ぶ', ...(nextUp >= STAGES.length ? ['全16面を勝ち抜きました！'] : [])], STAGES.map(({ map }, i) => {
      const best = this.progress.cleared[map.id];
      const open = i <= nextUp || best !== undefined;
      return {
        label: `第${i + 1}面 ${open ? map.name : '？？？'}`,
        detail: best !== undefined ? `勝利 ${best}ターン` : open ? '挑戦できる' : '',
        run: () => { if (open) this.confirmStart(() => this.playStage(i), () => this.openStageMenu()); },
      };
    }), close, { x: 40, y: 104 });
    this.menu.select(Math.min(nextUp, STAGES.length - 1));
  }

  /** 物語があれば見せ、全体マップで場所を示してから、面を始める。 */
  private playStage(i: number): void {
    const { before, map } = STAGES[i];
    this.sound.bgm('briefing');
    const showMap = (): void => this.show(new OperationMap(i, () => this.startStage(map)));
    if (before) this.tell(STAGES[i], before, showMap);
    else showMap();
  }

  private show(story: Story | OperationMap): void {
    this.menu = null;
    this.scene = 'story';
    this.story = story;
  }

  private startStage(map: MapDef): void {
    this.ai = 1;
    this.startGame(map);
  }

  private tell(stage: Stage, pages: readonly StoryPage[], done: () => void): void {
    this.show(new Story(`第${STAGES.indexOf(stage) + 1}面 ${stage.map.name}`, pages, done));
  }

  /** 次の面へそのまま進む。最後の面なら、結末を見せてタイトルで締めくくる。 */
  private finishStage(stage: Stage): void {
    const i = STAGES.indexOf(stage);
    const { trial } = this;
    this.toTitle();
    this.trial = trial; // デバッグなら、次の面もデバッグのまま続ける
    // 別の端末の続きが残っているときだけ、消してよいかを尋ねる
    if (i + 1 < STAGES.length) return this.confirmStart(() => this.playStage(i + 1), () => { this.menu = null; });
    const finish = (): void => {
      this.scene = 'title';
      this.trial = false;
      const close = () => { this.menu = null; };
      this.menu = new Menu(['月の戦い 完', '遊んでくれて、ありがとう！', '勝った面は、いつでも遊び直せます'], [{ label: 'タイトルへ', run: close }], close, { x: 40, y: 112 });
    };
    if (stage.after) this.tell(stage, stage.after, finish);
    else finish();
  }

  private openPlan(stage: Stage): void {
    const close = () => { this.menu = null; };
    this.menu = new Menu([`第${STAGES.indexOf(stage) + 1}面 ${stage.map.name}`, ...stage.plan], [{ label: '閉じる', run: close }], close);
  }

  private startGame(map: MapDef): void {
    this.map = map.id;
    this.tutor = null;
    this.setState(createGame(map, Date.now() | 0));
    this.enterGame();
    this.beginPhase();
  }

  /** this.state の戦いの画面に切り替える。 */
  private enterGame(): void {
    this.terrain = renderTerrain(this.state);
    this.newer = false;
    this.scene = 'game';
    this.menu = null;
    this.undo = null;
    this.aiQueue = [];
    this.clearSelection();
  }

  private beginPhase(): void {
    const { side, turn } = this.state;
    this.sound.bgm(side === 0 ? 'liberation' : 'terra');
    const first = this.state.units.find((u) => u.side === side);
    // 部隊がすべて工場の中にいるときは、その工場から始める
    const base = this.state.factories.find((f) => f.owner === side && f.units.length > 0);
    this.cursor = first?.pos ?? base?.pos ?? this.state.camps[side];
    this.focus(this.cursor);
    if (this.aiTurn) return this.banner(`第${turn}ターン  ${SIDE_NAMES[side]}の番`, 'phase');
    this.sound.play('phase');
    const close = () => { this.menu = null; };
    if (turn === 1 && !this.tutor && this.teachable) return this.askTutor();
    this.menu = new Menu([`第${turn}ターン`, `${SIDE_NAMES[side]}の番です`], [{ label: '開始', run: close }], close);
  }

  // ---- 説明（チュートリアル） ----

  /** 説明のある面を、敵AIと戦っているか。 */
  private get teachable(): boolean {
    return this.ai === 1 && hasLessons(this.map);
  }

  /** 面の始まりに、説明を付けるかを選んでもらう。勝ったことのある面では「付けない」を先に選んでおく。 */
  private askTutor(): void {
    const start = (on: boolean) => () => {
      this.menu = null;
      this.tutor = { on, seen: [] };
      this.keepBattle();
    };
    const won = this.progress.cleared[this.map] !== undefined;
    this.menu = new Menu(['第1ターン', 'チュートリアルを付けますか？'], [
      { label: '付ける', detail: '説明を見ながら戦う', run: start(true) },
      { label: '付けない', detail: 'すぐに戦う', run: start(false) },
    ], start(!won));
    this.menu.index = won ? 1 : 0;
  }

  /** 戦いの途中で切り替える。付け直したら、初めから見せる。 */
  private toggleTutor(): void {
    this.tutor = { on: !this.tutor?.on, seen: [] };
    this.keepBattle();
    this.openSystemMenu();
    this.menu!.select(this.menu!.items.findIndex((x) => x.label === TUTOR_LABEL));
  }

  /** 今の場面に合う説明。 */
  private get tip(): Shown | null {
    if (!this.tutor?.on || !this.teachable || this.scene !== 'game' || this.anim || this.aiTurn || this.state.result) return null;
    const { menu, selection, state, tutor } = this;
    const asked = menu && this.unitMenu?.menu === menu ? this.unitMenu.unit : null;
    const factory = menu && this.factoryMenu?.menu === menu ? this.factoryMenu.factory : null;
    const aim = menu && this.forecast?.menu === menu ? this.forecast : null;
    if (menu && !asked && !factory && !aim) return null; // ほかの小窓とは重ねない
    const key = [state, selection, menu, tutor];
    if (key.some((x, i) => x !== this.guide.key[i])) {
      const look: Look = {
        state, factory, side: 0,
        picked: asked ?? selection?.unit ?? null,
        asking: asked !== null,
        forecast: aim && { target: unitAt(state, aim.target)!, matchup: aim.matchup },
        ready: state.units.filter((u) => u.side === 0 && this.isActive(u)).length,
      };
      const shown = currentTip(this.map, tutor, look);
      if (shown?.strict) this.focus(shown.at[0]);
      this.guide = { key, shown, y: shown ? this.tipY(shown) : 0 };
    }
    return this.guide.shown;
  }

  /** 説明を置く高さ。地図の上端、下端、小窓のすぐ上か下のうち、小窓や選ぶ場所に重ならない所。 */
  private tipY(shown: Shown): number {
    const h = tipHeight(shown);
    const { menu, selection } = this;
    const [top, bottom] = [VIEW.y + 1, VIEW.y + VIEW.h - h - 1];
    const spots = [bottom, top, ...(menu ? [menu.y + menu.h + 1, menu.y - h - 1].filter((y) => y >= top && y <= bottom) : [])];
    const hexes = [this.cursor, ...shown.at, ...(selection ? [selection.unit.pos, ...selection.targets.map((t) => t.pos)] : [])];
    const cost = (y: number): number => {
      const over = menu ? Math.max(0, Math.min(y + h, menu.y + menu.h) - Math.max(y, menu.y)) * 100 : 0;
      return over + hexes.filter((x) => {
        const at = hexY(x) - this.camera.y + VIEW.y;
        return at < y + h && at + HEX_H > y;
      }).length;
    };
    return spots.reduce((best, y) => (cost(y) < cost(best) ? y : best));
  }

  private onTip(x: number, y: number): boolean {
    const { tip } = this;
    return tip !== null && !this.menu?.contains(x, y) && x >= TIP_X && x < SCREEN_W - TIP_X && y >= this.guide.y && y < this.guide.y + tipHeight(tip);
  }

  /** 今の説明をとばす。 */
  private closeTip(): void {
    this.sound.play('cancel');
    this.tutor = { on: true, seen: [...this.tutor!.seen, this.tip!.tip.id] };
    this.keepBattle();
  }

  private drawTip(ctx: Ctx): void {
    const { tip } = this;
    if (!tip) return;
    const { y } = this.guide;
    const h = tipHeight(tip);
    panel(ctx, TIP_X, y, SCREEN_W - TIP_X * 2, h);
    frame(ctx, this.now - this.missed < 400 ? '777' : '770', TIP_X, y, SCREEN_W - TIP_X * 2, h);
    tip.lines.forEach((l, i) => text(ctx, l, TIP_X + 7, y + 4 + i * 12, '777'));
    text(ctx, '×', SCREEN_W - TIP_X - 5, y + 2, '770', 'right');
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
    this.menu = new Menu(['ターンを終了しますか？', ...(idle > 0 ? [`まだ動いていない部隊: ${idle}`] : [])], [
      { label: 'ターン終了', run: () => this.endPhase() },
      { label: '続ける', run: close },
    ], close);
  }

  private openSystemMenu(): void {
    this.clearSelection();
    const close = () => { this.menu = null; };
    const { stage } = this;
    const items: MenuItem[] = [
      { label: 'ターン終了', run: () => this.confirmEndPhase() },
      { label: '次の部隊へ', run: () => { close(); this.nextUnit(); } },
      ...(stage ? [{ label: '作戦', run: () => this.openPlan(stage) }] : []),
      ...(this.teachable ? [{ label: TUTOR_LABEL, detail: this.tutor?.on ? '入' : '切', run: () => this.toggleTutor() }] : []),
      { label: '遊び方', run: () => this.openHelp() },
      { label: '音の設定', run: () => this.openSound(() => this.openSystemMenu()) },
      { label: '中断', detail: this.trial ? '保存しない' : 'タイトルへ', run: () => this.suspend() },
      { label: '降伏', run: () => this.confirmSurrender() },
      { label: '閉じる', run: close },
    ];
    this.menu = new Menu([], items, close, { x: SCREEN_W, y: VIEW.y + 2 });
  }

  private suspend(): void {
    if (this.trial || this.saved.durable) return this.toTitle();
    const close = () => { this.menu = null; };
    this.menu = new Menu(['中断しますか？', 'このブラウザでは保存できないため、', 'ページを閉じると続きは消えます'], [
      { label: 'いいえ', run: close },
      { label: '中断する', run: () => this.toTitle() },
    ], close);
  }

  private openSound(back: () => void, index = 0): void {
    const { settings } = this.sound;
    const item = (label: string, key: 'bgm' | 'sfx', i: number): MenuItem => ({
      label, detail: settings[key] ? '入' : '切', run: () => { this.sound.toggle(key); this.openSound(back, i); },
    });
    this.menu = new Menu(['音の設定', 'iPhoneは消音モードを切ると鳴ります'], [item('曲', 'bgm', 0), item('効果音', 'sfx', 1), { label: '閉じる', run: back }], back);
    this.menu.index = index;
  }

  private confirmSurrender(): void {
    const close = () => { this.menu = null; };
    this.menu = new Menu(['降伏しますか？'], [
      { label: 'いいえ', run: close },
      { label: '降伏する', run: () => { this.dispatch({ type: 'surrender' }); this.showResult(); } },
    ], close);
  }

  private openHelp(page = 0): void {
    const close = () => { this.menu = null; };
    const pages = [
      ['勝利条件と戦い方',
        '敵の司令塔を歩兵で占領するか、',
        '敵の攻撃できる部隊をなくせば勝ち',
        '敵の隣（ZOC）に入ると必ず止まる',
        '両側から挟むと包囲。敵の攻防が半減',
        '目標の隣に味方がいると攻撃支援',
        '自走砲や固定砲は、動かずに離れた敵を撃つ',
        '移動後に攻撃しなければ、その番は終了',
        'バギーは攻撃後に残りの移動力で動ける',
        '砲撃バギーは、移動後も2マス先を撃てる',
        '戦うほど★が増え、与える損害が増える'],
      ['工場と輸送',
        '歩兵系は工場を占領でき、中の部隊も得る',
        '自軍の工場に入ると格納され、全回復する',
        '配置できるのは工場の隣だけ。その番は終了',
        '占領で得た部隊はその番、他は次の番から',
        '味方の輸送車か輸送機に重なると搭載',
        '輸送車は歩兵系・地雷・固定砲だけを運ぶ',
        '降ろせるのは次の番から。隣の道路・橋・',
        '平地か、隣の自軍工場へ降ろす',
        '降ろした番は、移動も攻撃もできない',
        '地雷と固定砲は、一度置くと動かせない'],
      ['操作',
        '部隊を選ぶ → 行き先か赤い敵を選ぶ',
        '工場を選ぶ → 部隊と配置する場所を選ぶ',
        '決定: 左クリック / Z・Enter',
        '戻す: 右クリック / X・Esc / 右上のボタン',
        'メニュー: 右上のボタン / 右クリック',
        '地図の移動: 指2本でスワイプ / ホイール',
        '矢印: カーソル  N: 次の部隊  E: 終了',
        '敵の番: クリックか決定で早送り',
        '保存: 自動。「続きから」で再開できる'],
    ];
    this.menu = new Menu(pages[page], [
      ...(page + 1 < pages.length ? [{ label: '次へ', run: () => this.openHelp(page + 1) }] : []),
      { label: '閉じる', run: close },
    ], close);
  }

  private showResult(): void {
    const { winner, reason } = this.state.result!;
    this.undo = null;
    this.clearSelection();
    const lost = this.ai !== null && winner === this.ai;
    this.sound.bgm(lost || winner === null ? 'lose' : 'win');
    const why = { capture: lost ? '司令塔を占領された' : '司令塔を占領した', annihilation: lost ? '部隊が全滅した' : '敵部隊を全滅させた', surrender: this.ai === null ? '相手が降伏した' : '降伏した', timeout: `${TURN_LIMIT}ターンが過ぎた` }[reason];
    // 結果を見る前に閉じても、次に開いたときに見られるよう、ここで初めて消す
    const back = () => {
      this.store(null);
      this.toTitle();
    };
    const { stage } = this;
    const onward = () => {
      this.store(null);
      this.recordWin(stage!.map.id, this.state.turn); // 別の端末で勝った戦いを、ここで見届けたとき
      this.finishStage(stage!);
    };
    this.menu = new Menu(
      [winner === null ? '引き分け' : lost ? '敗北' : this.ai === null ? `${SIDE_NAMES[winner]}の勝利！` : '勝利！', winner === null && reason === 'annihilation' ? '両軍とも全滅した' : why, `第${this.state.turn}ターン`],
      stage && winner === 0 ? [{ label: '次へ', run: onward }]
        : [...(stage ? [{ label: 'もう一度挑む', run: () => (this.newer ? back() : this.startStage(stage.map)) }] : []), { label: 'タイトルへ', run: back }],
      stage && winner === 0 ? onward : back);
  }

  // ---- 描画 ----

  private play(ms: number, fullScreen: boolean, draw: Anim['draw'], done: () => void, follow?: Anim['follow'], cues: readonly Cue[] = []): void {
    this.anim = { start: this.now, ms, fullScreen, draw, done, follow, cues: [...cues] };
  }

  private finishAnim(): void {
    const a = this.anim!;
    this.anim = null;
    a.done();
  }

  private playCues(): void {
    const t = this.anim ? this.now - this.anim.start : 0;
    while (this.anim?.cues.length && this.anim.cues[0].t <= t) {
      const cue = this.anim.cues.shift()!;
      if (t - cue.t < 200) this.sound.play(cue.sfx, cue.pan); // 裏に回っていた間の音は捨てる
    }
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

  /** 1ドットに満たない動きをためておく。 */
  private panRest = { x: 0, y: 0 };

  /** ホイールや2本指の動きで、地図か長いメニューを送る。 */
  pan(dx: number, dy: number): void {
    const rest = this.panRest;
    rest.x += dx;
    rest.y += dy;
    const unit = this.menu ? 12 : 1;
    const x = Math.trunc(rest.x / unit);
    const y = Math.trunc(rest.y / unit);
    rest.x -= x * unit;
    rest.y -= y * unit;
    if (this.menu) this.menu.scroll(Math.sign(y));
    else this.scrollBy(x, y);
  }

  /** h が画面の端に寄りすぎないように地図を動かす。 */
  private focus(h: Hex): void {
    this.focusPoint(hexX(h), hexY(h));
  }

  private focusPoint(x: number, y: number): void {
    const margin = 24;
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
    this.playCues();
    if (this.scene === 'story') return this.story!.draw(ctx, now);
    if (this.waiting) return this.drawBoot(ctx);
    if (this.scene === 'title') {
      this.drawTitle(ctx);
      const flash = 1 - (now - this.opened) / OPENING;
      if (flash > 0) {
        ctx.globalAlpha = Math.ceil(flash * 6) / 6;
        rect(ctx, '777', 0, 0, SCREEN_W, SCREEN_H);
        ctx.globalAlpha = 1;
      }
      this.menu?.draw(ctx);
      return;
    }
    if (this.newer && !this.anim && !this.menu) this.openNewer();
    if (this.aiTurn && !this.anim && !this.menu) this.aiStep();
    this.anim?.follow?.(now - this.anim.start);
    this.edgeScroll();
    this.drawMap(ctx);
    if (!this.anim?.fullScreen) this.anim?.draw(ctx, now - this.anim.start);
    this.drawBars(ctx);
    if (this.anim?.fullScreen) this.anim.draw(ctx, now - this.anim.start);
    this.drawTip(ctx);
    this.menu?.draw(ctx);
  }

  private drawMap(ctx: Ctx): void {
    rect(ctx, '000', 0, VIEW.y, SCREEN_W, VIEW.h);
    ctx.drawImage(this.terrain, -this.camera.x, VIEW.y - this.camera.y);
    const at = (img: HTMLCanvasElement, h: Hex) =>
      ctx.drawImage(img, hexX(h) - this.camera.x, hexY(h) - this.camera.y + VIEW.y);

    for (const f of this.state.factories) {
      at(factoryImage(f.owner), f.pos);
      if (f.units.length > 0) smallDigit(ctx, Math.min(9, f.units.length), hexX(f.pos) - this.camera.x + 17, hexY(f.pos) - this.camera.y + 12 + VIEW.y, '770');
    }
    const sel = this.selection ?? this.inspect;
    if (sel) {
      const color = this.selection ? '477' : '745';
      for (const r of sel.reach.values()) at(hexOverlay(color, true), r.hex);
    }
    for (const u of this.state.units) {
      if (u.id === this.hidden) continue;
      this.drawUnitAt(ctx, u, hexX(u.pos) - this.camera.x, hexY(u.pos) - this.camera.y);
    }
    for (const u of this.doomed) ctx.drawImage(sprite(u.type, u.side), hexX(u.pos) - this.camera.x + 1, hexY(u.pos) - this.camera.y + 1 + VIEW.y);
    if (sel) at(hexOverlay('770', false, true), sel.unit.pos);
    const blink = Math.floor(this.now / 250) % 2 === 0;
    for (const t of sel?.targets ?? []) at(hexOverlay(blink ? '711' : '733', false, true), t.pos);
    if (!blink) for (const h of this.tip?.at ?? []) at(hexOverlay('770', false, true), h);
    // 到達できる場所にカーソルを置くと通り道を示す
    const path = this.selection?.reach.get(hexKey(this.cursor))?.path ?? [];
    for (const h of path.slice(1)) rect(ctx, '777', hexX(h) - this.camera.x + 11, hexY(h) - this.camera.y + VIEW.y + 9, 2, 2);
    if (!this.anim) at(hexOverlay(blink ? '777' : '557', false), this.cursor);
  }

  private drawUnitAt(ctx: Ctx, u: Unit, x: number, y: number): void {
    const spent = defOf(u).moveClass === 'fixed' ? u.attacked : !this.isActive(u);
    const done = u.side === this.state.side && !this.state.result && u.id !== this.hidden && spent;
    ctx.drawImage(sprite(u.type, u.side, done ? 'done' : 'normal'), x + 1, y + 1 + VIEW.y);
    if (u.count < MAX_COUNT) smallDigit(ctx, u.count, x + 17, y + 12 + VIEW.y, u.count <= 3 ? '744' : '777');
    if (u.cargo) {
      rect(ctx, '000', x + 3, y + 13 + VIEW.y, 6, 5);
      rect(ctx, '770', x + 4, y + 14 + VIEW.y, 4, 3);
    }
  }

  private drawBars(ctx: Ctx): void {
    const s = this.state;
    rect(ctx, '001', 0, 0, SCREEN_W, VIEW.y);
    rect(ctx, SIDE_COLORS[s.side].m, 0, VIEW.y - 1, SCREEN_W, 1);
    text(ctx, `TURN ${s.turn}`, 4, 0, '770');
    text(ctx, SIDE_NAMES[s.side], 80, 0, SIDE_COLORS[s.side].l, 'center');
    const count = (side: 0 | 1) => forces(s, side).length;
    const right = `${count(1)}`;
    text(ctx, right, 156, 0, SIDE_COLORS[1].l, 'right');
    text(ctx, `${count(0)} -`, 152 - textWidth(right), 0, SIDE_COLORS[0].l, 'right');
    const button = (b: { x: number; w: number }, label: string, enabled: boolean) => {
      rect(ctx, enabled ? '135' : '112', b.x, 0, b.w, VIEW.y - 1);
      frame(ctx, enabled ? '357' : '223', b.x, 0, b.w, VIEW.y - 1);
      text(ctx, label, b.x + b.w / 2, 0, enabled ? '777' : '334', 'center');
    };
    button(BUTTONS.back, '戻す', this.canGoBack);
    button(BUTTONS.menu, 'メニュー', !this.aiTurn && !this.menu);

    const y = VIEW.y + VIEW.h;
    panel(ctx, 0, y, SCREEN_W, SCREEN_H - y);
    const ter = TERRAIN[terrainAt(s, this.cursor)];
    text(ctx, ter.name, SCREEN_W - 6, y + 1, '777', 'right');
    text(ctx, `防御+${ter.defense}`, SCREEN_W - 6, y + 12, '566', 'right');
    const u = unitAt(s, this.cursor);
    if (u) {
      const d = defOf(u);
      const head = `${d.kind} ${d.name}`;
      const num = `×${u.count}`;
      text(ctx, head, 6, y + 1, SIDE_COLORS[u.side].l);
      text(ctx, num, 10 + textWidth(head), y + 1, '777');
      text(ctx, exp(u), 15 + textWidth(head + num), y + 1, '770');
      const w = (x: Weapon | null) => (x ? `${x.power}(${rangeText(x)})` : '-');
      text(ctx, `対地${w(d.ground)} 対空${w(d.air)} 防${d.defense} 移${d.move}`, 6, y + 12, '777');
    }
    const c = u?.cargo;
    if (c && !this.selection && !this.menu) text(ctx, `積荷: ${defOf(c).kind} ${defOf(c).name} ×${c.count}${exp(c)}`, 6, y + 23, '770');
    else text(ctx, this.hint(u), 6, y + 23, '355');
  }

  private hint(u: Unit | undefined): string {
    if (this.aiTurn) return '敵の番です  クリック/Z: 早送り';
    if (this.menu && this.menu === this.forecast?.menu) return `敵をもう一度${TOUCH ? 'タップ' : 'クリック'}しても攻撃`;
    if (this.menu || this.anim) return '';
    const sel = this.selection;
    if (sel) {
      if (factoryAt(this.state, sel.unit.pos)) return '配置する場所を選ぶ  戻す/X: 取消';
      if (sel.unloading) return '降ろす場所を選ぶ  戻す/X: 取消';
      if (sel.unit.attacked) return '残りの移動力で動けます  戻す/X: 停止';
      if (sel.targets.length > 0 && sel.reach.size > 0) return '行き先か、赤い敵を選ぶ  戻す/X: 取消';
      return sel.targets.length > 0 ? '攻撃する敵を選ぶ  戻す/X: 取消' : '行き先を選ぶ  戻す/X: 取消';
    }
    if (this.undo) return '戻す/X: 移動を取り消す';
    const factory = factoryAt(this.state, this.cursor);
    if (factory) return factory.owner === this.state.side ? '決定で工場を開く' : '決定で中を見る  歩兵で占領できる';
    if (u && defOf(u).moveClass === 'fixed' && u.side === this.state.side && !this.isActive(u)) return '動かせない部隊';
    if (u?.side === this.state.side) return this.isActive(u) ? '決定で部隊を選ぶ' : '行動済み';
    return u ? '決定で敵の移動範囲を見る' : '2本指/ホイール: 地図を動かす  N: 次の部隊';
  }

  /** ロゴはタイトルと同じ位置に置き、始めた瞬間に動かないようにする。 */
  private drawBoot(ctx: Ctx): void {
    this.drawStars(ctx);
    ctx.drawImage(logoImage(), 0, LOGO_Y);
    if (Math.floor(this.now / 600) % 2 === 0) text(ctx, TOUCH ? 'タップしてスタート' : 'クリックしてスタート', 128, 112, '770', 'center');
    if (this.sound.settings.bgm || this.sound.settings.sfx) text(ctx, '音が出ます', 128, 136, '446', 'center');
  }

  private drawStars(ctx: Ctx): void {
    rect(ctx, '000', 0, 0, SCREEN_W, SCREEN_H);
    ctx.fillStyle = css('446');
    for (let i = 0; i < 90; i++) {
      if (Math.floor(this.now / 300 + i) % 17 !== 0) ctx.fillRect(Math.floor(noise(i, 0, 51) * 256), Math.floor(noise(i, 1, 51) * 150), 1, 1);
    }
  }

  private drawTitle(ctx: Ctx): void {
    this.drawStars(ctx);
    ctx.drawImage(logoImage(), 0, LOGO_Y);
    drawMoonscape(ctx, this.now);
    if (this.menu) return;
    if (Math.floor(this.now / 500) % 2 === 0) text(ctx, 'クリックか Enter で開始', 128, 112, '770', 'center');
  }
}
