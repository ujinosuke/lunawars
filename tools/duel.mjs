// 敵AIの強さを比べる。2つのAIを、先攻と後攻を入れ替えて戦わせ、片方の勝率を出す。CPUの数だけ並行に進める。
// 使い方: node tools/duel.mjs <強さ> <相手の強さ> [回数] [最初の乱数の番号] [マップの番号...]
// 強さは weak・normal・strong。strong:{"wall":1} のように書くと、その数値だけを変える。
// マップの番号は、1〜16が物語の面、17から先が自由対戦の戦場。
import { availableParallelism, tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const root = resolve(fileURLToPath(import.meta.url), '../..');

/** ゲームのルールと敵AIを、1つのファイルにまとめる。 */
export async function bundle() {
  const { build } = await import('vite');
  const dir = mkdtempSync(join(tmpdir(), 'lunawars-'));
  const from = (path) => JSON.stringify(join(root, 'src', path));
  writeFileSync(join(dir, 'entry.ts'), `
    export { STAGES } from ${from('data/stages.ts')};
    export { MAPS } from ${from('data/maps.ts')};
    export { nextActionsAt } from ${from('core/aiLevel.ts')};
    export { apply } from ${from('core/game.ts')};
    export { createGame, defOf, getUnit } from ${from('core/state.ts')};
    export { canMove, reachable } from ${from('core/movement.ts')};
    export { matchup, weaponAgainst } from ${from('core/combat.ts')};`);
  await build({
    configFile: false, logLevel: 'error', root: dir,
    build: { outDir: 'out', minify: false, lib: { entry: join(dir, 'entry.ts'), formats: ['es'], fileName: () => 'core.mjs' } },
  });
  return pathToFileURL(join(dir, 'out/core.mjs')).href;
}

/** jobs を並行に進める。job は { map, seed, side, players: [強さ, 相手] }。side は players[0] が動かす軍。 */
export async function play(core, jobs, onResult = () => {}) {
  const queue = [...jobs];
  const out = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { core } });
    const next = () => {
      const job = queue.shift();
      if (job) worker.postMessage(job);
      else void worker.terminate().then(done);
    };
    worker.on('message', (r) => { out.push(r); onResult(r); next(); });
    worker.on('error', fail);
    next();
  })));
  return out;
}

export function jobsFor(players, maps, count, first = 1) {
  const jobs = [];
  for (let seed = first; seed < first + count; seed++) for (const map of maps) for (const side of [0, 1]) jobs.push({ map, seed, side, players });
  return jobs;
}

const parse = (text) => {
  const at = text.indexOf(':');
  return at < 0 ? [text] : [text.slice(0, at), JSON.parse(text.slice(at + 1))];
};

const percent = (n, of) => `${((100 * n) / Math.max(1, of)).toFixed(0)}%`;

if (!isMainThread && workerData?.core) {
  const { STAGES, MAPS, nextActionsAt, apply, createGame, getUnit, matchup } = await import(workerData.core);
  const maps = [...STAGES.map((x) => x.map), ...MAPS];
  parentPort.on('message', ({ map, seed, side, players }) => {
    const r = { map, seed, side, players, melee: [0, 0], surrounds: [0, 0], ms: [0, 0], slowest: [0, 0], phases: [0, 0] };
    const spec = players.map(parse);
    let s = createGame(maps[map - 1], seed * 7919);
    let spent = 0;
    while (!s.result) {
      const who = s.side === side ? 0 : 1;
      const start = performance.now();
      const actions = nextActionsAt(s, ...spec[who]);
      spent += performance.now() - start;
      for (const a of actions) {
        if (s.result) break;
        if (a.type === 'attack') {
          const m = matchup(s, getUnit(s, a.unit), getUnit(s, a.target));
          if (!m.indirect) { r.melee[who]++; if (m.surrounded) r.surrounds[who]++; }
        }
        if (a.type === 'endPhase') {
          r.ms[who] += spent; r.phases[who]++; r.slowest[who] = Math.max(r.slowest[who], spent); spent = 0;
        }
        s = apply(s, a).state;
      }
    }
    parentPort.postMessage({ ...r, winner: s.result.winner, won: s.result.winner === null ? null : s.result.winner === side, reason: s.result.reason, turn: s.turn });
  });
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a = 'strong', b = 'normal', count = '10', first = '1', ...picks] = process.argv.slice(2);
  const maps = picks.length > 0 ? picks.map(Number) : Array.from({ length: 18 }, (_, i) => i + 1);
  const results = await play(await bundle(), jobsFor([a, b], maps, Number(count), Number(first)));
  const show = (label, rs) => {
    const won = rs.filter((r) => r.won).length;
    console.log(`${label} ${percent(won, rs.length)}（${rs.length}戦 ${won}勝 ${rs.filter((r) => r.won === false).length}敗 ${rs.filter((r) => r.won === null).length}分）`);
  };
  for (const map of maps) show(`マップ${map}`, results.filter((r) => r.map === map));
  show('全体', results);
  const sum = (key, i) => results.reduce((n, r) => n + r[key][i], 0);
  [a, b].forEach((name, i) => console.log(`${name.slice(0, 20)}: 近接攻撃のうち包囲 ${percent(sum('surrounds', i), sum('melee', i))}  1つの番 平均${(sum('ms', i) / sum('phases', i)).toFixed(0)}ミリ秒 最長${Math.max(...results.map((r) => r.slowest[i])).toFixed(0)}ミリ秒`));
}
