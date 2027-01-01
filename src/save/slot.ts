/** 保存する1件。data が null なら「続きはない」という記録で、別の端末の古い続きを消すために残す。 */
interface Entry<T> {
  savedAt: number;
  /** 書いたページ。自分の書き込みが戻ってきたのを見分ける。 */
  writer: string;
  data: T | null;
}

/** 端末をまたいで残る保存先。失敗したら write は例外にする。 */
export interface Cloud {
  /** raw は保存がなければ undefined。confirmed でない値は、古い控えかもしれない。 */
  watch(name: string, next: (raw: unknown, confirmed: boolean) => void, fail: () => void): void;
  write(name: string, entry: Record<string, unknown>): Promise<void>;
}

const FORMAT = 1;
/** 敵の番などで続けて保存しても、端末の外へはこの間隔をあけてまとめて送る。 */
const GAP_MS = 2000;
const RETRY_MS = 10_000;
/** 端末の外の返事を待つ時間。過ぎたら、この端末の保存だけで始める。 */
const WAIT_MS = 10_000;

/**
 * 名前のついた保存場所1つ。ブラウザの保存領域にすぐ書き、cloud があれば追いかけて送る。
 * どちらも使えない環境でもゲームは続けられるよう、失敗しても例外を外に出さない。
 */
export class Slot<T> {
  /** 別の端末の新しい保存を受け取ったか、確認が終わったときに呼ぶ。 */
  onChange: (received: boolean) => void = () => {};
  /** 端末の外の保存を確認している間。 */
  checking = false;
  private readonly writer = Math.random().toString(36).slice(2);
  private entry: Entry<T> | null;
  /** 端末の外と食い違いがないとわかっている時刻。これより新しい他の端末の保存は、まだ見ていないもの。 */
  private synced: number;
  private localOk = false;
  private cloud: Cloud | null = null;
  private answered = false;
  private writing = false;
  /** 続けて送れなかった回数。 */
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly name: string,
    /** 保存された値を確かめる。読めなければ null。 */
    private readonly decode: (raw: unknown) => T | null,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  ) {
    let raw: unknown;
    try {
      const json = storage?.getItem(this.key) ?? 'null';
      storage?.setItem(this.key, json); // 書けるかを試す。読めない値でも消さない
      this.localOk = storage !== null;
      raw = JSON.parse(json);
    } catch { /* 使えないか壊れていれば、ないものとする */ }
    this.entry = this.read(raw);
    this.synced = this.entry?.savedAt ?? 0;
  }

  get value(): T | null {
    return this.entry?.data ?? null;
  }

  /** ページを閉じても残るか。 */
  get durable(): boolean {
    return this.localOk || (this.cloud !== null && this.answered && this.failures === 0);
  }

  save(data: T | null): void {
    // 端末の時計がずれていても、あとから保存したほうが新しくなるようにする
    this.entry = { savedAt: Math.max(Date.now(), (this.entry?.savedAt ?? 0) + 1), writer: this.writer, data };
    this.writeLocal();
    this.schedule(GAP_MS);
  }

  async connect(opening: Promise<Cloud | null>): Promise<void> {
    this.checking = true;
    const done = () => {
      clearTimeout(timer);
      if (!this.checking) return;
      this.checking = false;
      this.onChange(false);
    };
    const timer = setTimeout(done, WAIT_MS);
    const cloud = await opening.catch(() => null);
    if (!cloud) return done();
    this.cloud = cloud;
    cloud.watch(this.name, (raw, confirmed) => {
      this.receive(this.read(raw));
      if (!confirmed) return;
      this.answered = true;
      done();
      if (this.entry && this.entry.savedAt > this.synced) this.schedule(0);
    }, () => {
      this.cloud = null;
      done();
    });
  }

  /** 待たずに送る。ページが隠れるときに呼ぶ。 */
  flush(): void {
    if (this.timer !== undefined) void this.send();
  }

  private get key(): string {
    return `lunawars-${this.name}`;
  }

  private read(raw: unknown): Entry<T> | null {
    const e = raw as { format?: unknown; savedAt?: unknown; writer?: unknown; data?: unknown } | null | undefined;
    if (typeof e !== 'object' || e === null || e.format !== FORMAT || !Number.isFinite(e.savedAt)) return null;
    const data = e.data === null ? null : this.decode(e.data);
    if (data === null && e.data !== null) return null;
    return { savedAt: e.savedAt as number, writer: String(e.writer), data };
  }

  private receive(other: Entry<T> | null): void {
    if (!other || other.writer === this.writer || other.savedAt <= this.synced) return;
    const mine = this.entry;
    const ahead = mine !== null && mine.savedAt > this.synced;
    this.synced = other.savedAt;
    if (other.data === null && ahead && mine.data !== null) {
      // 別の端末で戦いが終わっていても、ここでまだ送っていない分があれば残す
      this.save(mine.data);
      return;
    }
    this.entry = other;
    this.writeLocal();
    this.onChange(true);
  }

  private writeLocal(): void {
    try {
      if (!this.storage) return;
      this.storage.setItem(this.key, JSON.stringify(this.entry && { format: FORMAT, ...this.entry }));
      this.localOk = true;
    } catch {
      this.localOk = false;
    }
  }

  private schedule(ms: number): void {
    this.timer ??= setTimeout(() => void this.send(), ms);
  }

  /** 同じ場所への書き込みは1つずつ。送っている間に進んだ分は、終わってから送る。 */
  private async send(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { cloud, entry } = this;
    if (!cloud || !this.answered || this.writing || !entry || entry.savedAt <= this.synced) return;
    this.writing = true;
    let wait = GAP_MS;
    try {
      await cloud.write(this.name, { format: FORMAT, ...entry });
      this.synced = Math.max(this.synced, entry.savedAt);
      this.failures = 0;
    } catch {
      wait = RETRY_MS * 2 ** Math.min(5, this.failures++);
    }
    this.writing = false;
    if (this.entry && this.entry.savedAt > this.synced) this.schedule(wait);
  }
}

/** 使えない環境では、触るだけで例外になることがある。 */
export function browserStorage(): Storage | null {
  try { return localStorage; } catch { return null; }
}
