import { noise } from './gfx';

/** どの機体がいつ撃ち、どの機体がいつ撃破されるか。0 が攻撃側、1 が防御側。時刻は撃ち始めからの ms。 */
export interface Shot {
  team: 0 | 1;
  from: number;
  to: number;
  start: number;
  hit: number;
  kills: boolean;
}

export interface BattlePlan {
  shots: Shot[];
  /** 機体ごとの撃破される時刻。生き残るなら null。 */
  deaths: [(number | null)[], (number | null)[]];
  end: number;
}

const ROUNDS = 3;
const ROUND_MS = 600;
/** 防御側が撃ち返しはじめるまでの遅れ。 */
const REPLY_MS = 150;
export const FLIGHT_MS = { direct: 380, indirect: 950 } as const;

/**
 * 計算ずみの結果（残り機数）に合わせて、撃ち合いの段取りを作る。
 * 撃破された機体はそのあと撃たない。全滅する側も、最後の1機は3巡目まで残る。
 */
export function planBattle(
  count: readonly [number, number], left: readonly [number, number],
  fires: readonly [boolean, boolean], indirect: boolean, seed: number,
): BattlePlan {
  const deaths: BattlePlan['deaths'] = [Array(count[0]).fill(null), Array(count[1]).fill(null)];
  const shots: Shot[] = [];
  const flight = indirect ? FLIGHT_MS.indirect : FLIGHT_MS.direct;
  const order = ([0, 1] as const).map((team) => [...Array(count[team]).keys()]
    .sort((a, b) => noise(a, team, seed) - noise(b, team, seed)));
  const victims = order.map((o, team) => o.slice(0, count[team] - left[team]));
  const survivors = order.map((o, team) => o.slice(count[team] - left[team]));

  for (let round = 0; round < ROUNDS; round++) {
    const volleys = ([0, 1] as const).map((team) => [...Array(fires[team] ? count[team] : 0).keys()].map((from) => ({
      from, start: round * ROUND_MS + team * REPLY_MS + from * 22 + Math.floor(noise(from, round, seed + team + 7) * 40),
    })).filter(({ from, start }) => (deaths[team][from] ?? Infinity) > start));
    volleys.forEach((volley, i) => {
      const team = i as 0 | 1;
      const foe = (1 - team) as 0 | 1;
      if (volley.length === 0) return;
      const rest = victims[foe].length;
      const last = round === ROUNDS - 1;
      const quota = last ? rest : Math.min(Math.ceil(rest / (ROUNDS - round)), left[foe] === 0 ? rest - 1 : rest);
      const fallen = victims[foe].splice(0, quota);
      volley.forEach(({ from, start }, k) => {
        const spare = survivors[foe].length > 0 ? survivors[foe] : victims[foe].length > 0 ? victims[foe] : fallen;
        const to = fallen[k] ?? spare[Math.floor(noise(from, round, seed + 11) * spare.length)];
        shots.push({ team, from, to, start, hit: start + flight, kills: k < fallen.length });
      });
      // 弾より撃破が多いときは、同じ弾の巻き添えにする
      fallen.forEach((to, k) => {
        deaths[foe][to] = volley[k % volley.length].start + flight + Math.floor(k / volley.length) * 60;
      });
    });
  }
  const times = [...shots.map((s) => s.hit), ...deaths.flat().filter((d) => d !== null)];
  return { shots, deaths, end: Math.max(0, ...times) };
}
