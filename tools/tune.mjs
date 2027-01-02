// 「強」の数値を、AI同士の対戦で学習させる。数値を少しずつ変えたAIを普通のAIと戦わせ、よく勝つものを次の世代の土台にする。
// 使い方: node tools/tune.mjs [世代の数] [始める数値のJSON]
// 学習に使わないマップ（HELD_OUT）は、あとで duel.mjs で実力を確かめるために残しておく。
import { bundle, jobsFor, play } from './duel.mjs';

export const HELD_OUT = [3, 7, 9, 12, 14, 18];
const TRAIN = Array.from({ length: 18 }, (_, i) => i + 1).filter((m) => !HELD_OUT.includes(m));
/** 各回戦で残す数と、1組あたりの乱数の数。成績のよいものほど、たくさん戦わせて確かめる。 */
const ROUNDS = [{ keep: 12, seeds: 1 }, { keep: 6, seeds: 2 }, { keep: 3, seeds: 4 }];
const START = { progress: 3.35, caution: 0.36, selfLoss: 0.96, attackBar: 1, effort: 0.45, setup: 0.3, wall: 1, encircled: 0.82 };
/** 上限。setup が高いと、囲む前に攻撃してしまい、包囲を使わない戦い方になる。 */
const MAX = { setup: 0.5 };

const [generations = '5', from = '{}'] = process.argv.slice(2);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const mutate = (w, size) => Object.fromEntries(Object.entries(w).map(([k, v]) =>
  [k, Number(Math.min(MAX[k] ?? Infinity, Math.random() < 0.5 ? v : Math.max(0.02, v) * Math.exp(gauss() * size)).toFixed(3))]));

const core = await bundle();
let best = { ...START, ...JSON.parse(from) };
let seed = 200_000;
for (let g = 1; g <= Number(generations); g++) {
  let field = [best, ...Array.from({ length: ROUNDS[0].keep - 1 }, () => mutate(best, 0.6 / Math.sqrt(g)))]
    .map((w, i) => ({ w, name: `strong:${JSON.stringify(w)}`, parent: i === 0, points: 0, games: 0 }));
  for (const { keep, seeds } of ROUNDS) {
    // 親は最後まで残し、同じ条件で子と比べる
    field = [field.find((x) => x.parent), ...field.filter((x) => !x.parent).sort((a, b) => b.points / b.games - a.points / a.games)].slice(0, keep);
    await play(core, field.flatMap((x) => jobsFor([x.name, 'normal'], TRAIN, seeds, seed)), (r) => {
      const x = field.find((f) => f.name === r.players[0]);
      x.points += r.won === null ? 0.5 : Number(r.won);
      x.games++;
    });
    seed += seeds;
  }
  field.sort((a, b) => b.points / b.games - a.points / a.games);
  best = field[0].w;
  for (const x of field) console.log(`第${g}世代 ${((100 * x.points) / x.games).toFixed(1)}%（${x.games}戦）${x.parent ? '親' : '子'} ${JSON.stringify(x.w)}`);
}
