// 敵AI同士で面を戦わせ、難しさの目安を出す。人間側（月面解放軍）の勝率が低いほど難しい。
// 使い方: node tools/balance.mjs [回数] [面の番号...]
// CAREFUL=1 を付けると、人間側が損害を嫌って慎重に戦う。
import { createServer } from 'vite';

const [count = '20', ...picks] = process.argv.slice(2);
const careful = process.env.CAREFUL ? { progress: 1, caution: 1, selfLoss: 1, attackBar: 0.6 } : undefined;
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { STAGES } = await server.ssrLoadModule('/src/data/stages.ts');
const { nextActions } = await server.ssrLoadModule('/src/core/ai.ts');
const { apply } = await server.ssrLoadModule('/src/core/game.ts');
const { createGame, forces } = await server.ssrLoadModule('/src/core/state.ts');

for (const [i, { map }] of STAGES.entries()) {
  if (picks.length > 0 && !picks.includes(`${i + 1}`)) continue;
  const tally = {};
  const turns = [];
  const left = [0, 0];
  for (let seed = 1; seed <= Number(count); seed++) {
    let s = createGame(map, seed * 7919);
    while (!s.result) for (const a of nextActions(s, s.side === 0 ? careful : undefined)) if (!s.result) s = apply(s, a).state;
    const key = `${s.result.winner === null ? '引き分け' : ['解放軍', 'テラ社'][s.result.winner]}:${s.result.reason}`;
    tally[key] = (tally[key] ?? 0) + 1;
    turns.push(s.turn);
    for (const side of [0, 1]) left[side] += forces(s, side).length / count;
  }
  turns.sort((a, b) => a - b);
  console.log(`第${i + 1}面 ${map.name}`, tally, `ターン 中央${turns[turns.length >> 1]} 最長${turns.at(-1)}`, `残り部隊 ${left.map((x) => x.toFixed(1)).join(' 対 ')}`);
}
await server.close();
