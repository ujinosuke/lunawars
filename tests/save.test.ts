import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextActions } from '../src/core/ai';
import { apply } from '../src/core/game';
import { createGame } from '../src/core/state';
import { MAPS } from '../src/data/maps';
import { STAGES } from '../src/data/stages';
import { decodeBattle } from '../src/save/battle';
import { decodeProgress, mergeProgress, nextStage, NO_PROGRESS, sameProgress } from '../src/save/progress';
import { Slot, type Cloud } from '../src/save/slot';

describe('戦いの保存', () => {
  it('敵の強さを残し、強さのない古い保存も読む', () => {
    const state = createGame(MAPS[0], 7);
    const load = (extra: object) => decodeBattle(JSON.parse(JSON.stringify({ map: MAPS[0].id, ai: 1, state, ...extra })));
    expect(load({ level: 'strong' })?.level).toBe('strong');
    expect(load({})).not.toBeNull();
    expect(load({ level: '最強' })).toBeNull();
  });

  it('何手か進めた状態を保存しても、続きが同じになる', () => {
    for (const map of MAPS) {
      let s = createGame(map, 7);
      for (let i = 0; i < 60 && !s.result; i++) {
        const json = JSON.stringify({ map: map.id, ai: 1, state: s });
        const back = decodeBattle(JSON.parse(json));
        expect(back).toEqual({ map: map.id, ai: 1, state: s });
        const [action] = nextActions(s);
        expect(apply(back!.state, action)).toEqual(apply(s, action));
        s = apply(s, action).state;
      }
    }
  });
  it('壊れた値は読まない', () => {
    const good = { map: 'x', ai: null, state: createGame(MAPS[0], 1) };
    const state = (over: object) => ({ ...good, state: { ...good.state, ...over } });
    const unit = (over: object) => state({ units: [{ ...good.state.units[0], ...over }] });
    expect(decodeBattle(good)).not.toBeNull();
    for (const bad of [
      null, 3, {}, { ...good, ai: 2 }, { ...good, map: 1 }, state({ terrain: [] }), state({ turn: 0 }), state({ camps: [] }),
      state({ result: {} }), state({ units: [good.state.units[0], good.state.units[0]] }),
      unit({ type: 'toString' }), unit({ pos: { c: 99, r: 0 } }), unit({ count: 0 }), unit({ cargo: {} }), unit({ cargo: undefined }),
    ]) expect(decodeBattle(bad)).toBeNull();
  });
  it('マップの id は重ならない', () => {
    const ids = [...MAPS, ...STAGES.map((x) => x.map)].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('物語の進み具合', () => {
  const ids = ['a', 'b', 'c'];
  it('勝っていない最初の面が次の面になる', () => {
    expect(nextStage(NO_PROGRESS, ids)).toBe(0);
    expect(nextStage({ cleared: { a: 3 } }, ids)).toBe(1);
    expect(nextStage({ cleared: { a: 3, b: 4, c: 5 } }, ids)).toBe(3);
  });
  it('両方の端末で勝った面が残り、早いほうのターン数になる', () => {
    const a = { cleared: { a: 9, b: 4 } };
    const b = { cleared: { a: 5, c: 7 } };
    expect(mergeProgress(a, b)).toEqual({ cleared: { a: 5, b: 4, c: 7 } });
    expect(sameProgress(mergeProgress(a, b), mergeProgress(b, a))).toBe(true);
    expect(sameProgress(a, b)).toBe(false);
  });
  it('壊れた値は読まない', () => {
    expect(decodeProgress({ cleared: { a: 9 } })).toEqual({ cleared: { a: 9 } });
    for (const bad of [null, 3, {}, { cleared: [] }, { cleared: { a: 0 } }, { cleared: { a: 'x' } }]) expect(decodeProgress(bad)).toBeNull();
  });
});

/** 端末1台分のブラウザの保存領域。 */
const device = () => {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
};
/** 全端末に届く保存先。 */
const server = () => {
  let stored: unknown;
  const watchers: ((raw: unknown, confirmed: boolean) => void)[] = [];
  const cloud: Cloud & { writes: number; fail: boolean } = {
    writes: 0,
    fail: false,
    watch: (_, next) => { watchers.push(next); next(stored, true); },
    write: async (_, entry) => {
      if (cloud.fail) throw new Error('unavailable');
      cloud.writes++;
      stored = JSON.parse(JSON.stringify(entry));
      watchers.forEach((w) => w(stored, true));
    },
  };
  return cloud;
};
const text = (x: unknown) => (typeof x === 'string' ? x : null);
const open = async (storage: ReturnType<typeof device> | null, cloud: Cloud | null) => {
  const slot = new Slot('t', text, storage);
  const received = vi.fn();
  slot.onChange = received;
  await slot.connect(Promise.resolve(cloud));
  return { slot, received };
};

describe('保存場所', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const later = (ms = 30_000) => vi.advanceTimersByTimeAsync(ms);

  it('ブラウザだけでも、開き直すと残っている', async () => {
    const pc = device();
    (await open(pc, null)).slot.save('a');
    expect((await open(pc, null)).slot.value).toBe('a');
    (await open(pc, null)).slot.save(null);
    expect((await open(pc, null)).slot.value).toBeNull();
  });
  it('保存領域が使えなくても止まらず、残らないとわかる', async () => {
    const broken = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
    for (const storage of [null, broken]) {
      const { slot } = await open(storage, null);
      slot.save('a');
      expect([slot.value, slot.durable]).toEqual(['a', false]);
    }
  });
  it('別の端末で続きから遊べて、どちらも最新になる', async () => {
    const cloud = server();
    const pc = await open(device(), cloud);
    pc.slot.save('pc1');
    await later();
    const phone = await open(device(), cloud);
    expect(phone.slot.value).toBe('pc1');
    phone.slot.save('phone2');
    await later();
    expect(pc.slot.value).toBe('phone2');
    expect(pc.received).toHaveBeenLastCalledWith(true);
  });
  it('続けて保存したらまとめて送り、隠れるときはすぐ送る', async () => {
    const cloud = server();
    const { slot } = await open(device(), cloud);
    for (let i = 0; i < 20; i++) slot.save(`${i}`);
    slot.flush();
    await later(0);
    expect(cloud.writes).toBe(1);
    await later();
    expect(cloud.writes).toBe(1);
    expect((await open(device(), cloud)).slot.value).toBe('19');
  });
  it('送れなくても、あとで送り直す', async () => {
    const cloud = server();
    const { slot } = await open(device(), cloud);
    cloud.fail = true;
    slot.save('a');
    await later(5000);
    cloud.fail = false;
    await later();
    expect((await open(device(), cloud)).slot.value).toBe('a');
  });
  it('返事が来る前に進めても、別の端末の新しい続きを黙って消さない', async () => {
    const cloud = server();
    (await open(device(), cloud)).slot.save('phone');
    await later();
    const slot = new Slot('t', text, device());
    const received = vi.fn();
    slot.onChange = received;
    let arrive!: (c: Cloud) => void;
    const connected = slot.connect(new Promise((ok) => { arrive = ok; }));
    await later(1000);
    slot.save('pc');
    arrive(cloud);
    await connected;
    expect(slot.value).toBe('phone');
    expect(received).toHaveBeenCalledWith(true);
  });
  it('別の端末で戦いが終わったら続きは消え、まだ送っていない分があれば残る', async () => {
    const cloud = server();
    const pc = await open(device(), cloud);
    const phone = await open(device(), cloud);
    pc.slot.save('pc');
    await later();
    phone.slot.save(null);
    await later();
    expect(pc.slot.value).toBeNull();
    pc.slot.save('pc2');
    phone.slot.save(null);
    phone.slot.flush();
    await later();
    expect(pc.slot.value).toBe('pc2');
    expect(phone.slot.value).toBe('pc2');
  });
  it('読めない保存があっても、開いただけでは消さない', async () => {
    const pc = device();
    pc.setItem('lunawars-t', '{"format":99}');
    expect((await open(pc, null)).slot.value).toBeNull();
    expect(pc.getItem('lunawars-t')).toBe('{"format":99}');
  });
  it('返事がなければ、待つのをやめて始める', async () => {
    const slot = new Slot('t', text, device());
    void slot.connect(new Promise(() => {}));
    expect(slot.checking).toBe(true);
    await later();
    expect(slot.checking).toBe(false);
  });
});
