import { renderSfx, type Sfx } from './sfx';
import { introOf, renderSong, SONGS, type SongName } from './songs';
import { RATE } from './synth';

const STORE_KEY = 'lunawars-sound';
/** 同じ効果音が重なりすぎないようにあける間隔（秒）。 */
const GAP = 0.05;

interface Track { source: AudioBufferSourceNode; gain: GainNode }

/**
 * ブラウザで音を出す。iPhone では最初のタップのなかで unlock を呼ぶまで鳴らせない。
 * 音が使えない環境でもゲームは続けられるよう、失敗しても例外を外に出さない。
 */
export class Sound {
  settings = { bgm: true, sfx: true };
  private ctx: AudioContext | null = null;
  private failed = false;
  private master: GainNode | null = null;
  private readonly effects = new Map<Sfx, AudioBuffer>();
  private readonly lastPlayed = new Map<Sfx, number>();
  /** 作り終えた曲。初めて流すときに buffers へ移す。 */
  private readonly songs = new Map<SongName, readonly Float32Array[]>();
  private readonly buffers = new Map<SongName, AudioBuffer>();
  private rendering: { name: SongName; steps: ReturnType<typeof renderSong> } | null = null;
  private wanted: SongName | null = null;
  private current: { name: SongName; track: Track } | null = null;
  private battle: Track | null = null;
  private inBattle = false;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
      for (const key of ['bgm', 'sfx'] as const) if (typeof saved[key] === 'boolean') this.settings[key] = saved[key];
    } catch { /* 保存が使えなければ、いつも入りで始める */ }
    this.pump();
  }

  toggle(key: 'bgm' | 'sfx'): void {
    this.settings[key] = !this.settings[key];
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.settings)); } catch { /* 保存できなくても、この回は効く */ }
    this.refresh();
  }

  /** タップやキー操作のたびに呼ぶ。着信などで止まった音も、次の操作で戻る。 */
  unlock(): void {
    if (this.failed) return;
    try {
      if (!this.ctx) this.open();
      if (this.ctx!.state !== 'running') this.ctx!.resume().catch(() => {});
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  private open(): void {
    const ctx = new AudioContext();
    const squash = ctx.createDynamicsCompressor();
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(squash).connect(ctx.destination);
    this.ctx = ctx;
    this.refresh();
  }

  /** 画面が隠れたら止め、戻ったら続ける。 */
  setVisible(visible: boolean): void {
    if (!this.ctx) return;
    (visible ? this.ctx.resume() : this.ctx.suspend()).catch(() => {});
  }

  play(name: Sfx, pan = 0): void {
    const { ctx } = this;
    if (!ctx || !this.settings.sfx || ctx.state !== 'running') return;
    if (ctx.currentTime - (this.lastPlayed.get(name) ?? -1) < GAP) return;
    this.lastPlayed.set(name, ctx.currentTime);
    let buffer = this.effects.get(name);
    if (!buffer) {
      const data = renderSfx(name);
      buffer = ctx.createBuffer(1, data.length, RATE);
      buffer.getChannelData(0).set(data);
      this.effects.set(name, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    source.connect(side).connect(this.master!);
    source.start();
  }

  /** 流したい曲を決める。同じ曲なら続ける。 */
  bgm(name: SongName): void {
    this.wanted = name;
    this.refresh();
  }

  /** 戦闘画面のあいだだけ、地図の曲に替えて戦闘の曲を頭から流す。 */
  setBattle(on: boolean): void {
    this.inBattle = on;
    this.refresh();
  }

  private refresh(): void {
    const { ctx } = this;
    if (!ctx) return;
    const name = this.settings.bgm ? this.wanted : null;
    if (this.current && this.current.name !== name) {
      this.stop(this.current.track);
      this.current = null;
    }
    if (name && !this.current && this.ready(name)) this.current = { name, track: this.start(name) };
    const fight = this.inBattle && this.settings.bgm && this.ready('battle');
    if (fight && !this.battle) this.battle = this.start('battle');
    if (!fight && this.battle) {
      this.stop(this.battle);
      this.battle = null;
    }
    this.current?.track.gain.gain.setTargetAtTime(this.battle ? 0 : 1, ctx.currentTime, this.battle ? 0.04 : 0.2);
  }

  private ready(name: SongName): boolean {
    return this.songs.has(name) || this.buffers.has(name);
  }

  private bufferOf(name: SongName): AudioBuffer {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      const data = this.songs.get(name)!;
      buffer = this.ctx!.createBuffer(data.length, data[0].length, RATE);
      data.forEach((side, i) => buffer!.getChannelData(i).set(side));
      this.buffers.set(name, buffer);
      this.songs.delete(name);
    }
    return buffer;
  }

  private start(name: SongName): Track {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.bufferOf(name);
    source.loop = SONGS[name].loop;
    source.loopStart = introOf(SONGS[name]);
    source.loopEnd = source.buffer.duration;
    const gain = ctx.createGain();
    source.connect(gain).connect(this.master!);
    source.start();
    return { source, gain };
  }

  private stop({ source, gain }: Track): void {
    const now = this.ctx!.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.08);
    source.stop(now + 0.5);
  }

  /**
   * 曲を少しずつ作る。いま流したい曲を先にし、画面が止まらないよう短く区切る。
   * 最初の操作と同時に鳴らせるよう、待っている間から、先頭のタイトル曲から順に作る。
   */
  private pump(): void {
    const names = Object.keys(SONGS) as SongName[];
    if (!this.rendering) {
      const name = [this.wanted, ...names].find((n) => n && !this.ready(n));
      if (!name) return;
      this.rendering = { name, steps: renderSong(SONGS[name]) };
    }
    const until = performance.now() + 6;
    while (this.rendering && performance.now() < until) {
      const r = this.rendering.steps.next();
      if (!r.done) continue;
      this.songs.set(this.rendering.name, r.value);
      this.rendering = null;
      this.refresh();
    }
    setTimeout(() => this.pump(), 8);
  }
}
