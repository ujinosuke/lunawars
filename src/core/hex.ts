/** 平らな辺が上にくるヘックス。奇数列が半マス下にずれる（odd-q 配置）。 */
export interface Hex {
  readonly c: number;
  readonly r: number;
}

const EVEN = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 0], [-1, -1]] as const;
const ODD = [[0, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] as const;

export const sameHex = (a: Hex, b: Hex): boolean => a.c === b.c && a.r === b.r;

/** 周囲6ヘックス。上から時計回り。マップ外も含む。 */
export function neighbors(h: Hex): Hex[] {
  return (h.c & 1 ? ODD : EVEN).map(([dc, dr]) => ({ c: h.c + dc, r: h.r + dr }));
}

export function distance(a: Hex, b: Hex): number {
  const az = a.r - (a.c - (a.c & 1)) / 2;
  const bz = b.r - (b.c - (b.c & 1)) / 2;
  const dq = a.c - b.c;
  const dz = az - bz;
  return Math.max(Math.abs(dq), Math.abs(dz), Math.abs(dq + dz));
}
