import { TURN_LIMIT } from '../core/state';

/** 物語の進み具合。MapDef の id ごとの、いちばん早く勝ったターン数。 */
export interface Progress {
  readonly cleared: Readonly<Record<string, number>>;
}

export const NO_PROGRESS: Progress = { cleared: {} };

/** 保存された値を確かめる。今はない面の記録も、あとで困らないよう残す。 */
export function decodeProgress(x: unknown): Progress | null {
  const cleared = (x as { cleared?: unknown } | null | undefined)?.cleared;
  if (typeof cleared !== 'object' || cleared === null || Array.isArray(cleared)) return null;
  const ok = Object.values(cleared).every((t) => Number.isInteger(t) && t >= 1 && t <= TURN_LIMIT);
  return ok ? { cleared: cleared as Record<string, number> } : null;
}

/** 両方の記録を合わせる。別々の端末で進めても、勝った面は消えない。 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const cleared = { ...a.cleared };
  for (const [id, turn] of Object.entries(b.cleared)) cleared[id] = Math.min(turn, cleared[id] ?? Infinity);
  return { cleared };
}

/** 記録の中身が同じか。 */
export const sameProgress = (a: Progress, b: Progress): boolean =>
  Object.keys(a.cleared).length === Object.keys(b.cleared).length
  && Object.entries(a.cleared).every(([id, turn]) => b.cleared[id] === turn);

/** 次に挑む面の番号（0から）。すべて勝っていれば ids.length。 */
export function nextStage(p: Progress, ids: readonly string[]): number {
  const i = ids.findIndex((id) => p.cleared[id] === undefined);
  return i < 0 ? ids.length : i;
}
