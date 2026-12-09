// 멀리건 개수 관리: 참가자별 전반·후반 개수, 첫 홀 자유 사용
import type { HoleInfo, HoleInput } from '../engine/types';

export interface MulliganCfg { front: Record<string, number>; back: Record<string, number>; firstHoleFree: boolean; specialPrice: number }

export const defaultMulligan = (ids: string[], front = 1, back = 1): MulliganCfg => ({
  front: Object.fromEntries(ids.map((id) => [id, front])), back: Object.fromEntries(ids.map((id) => [id, back])), firstHoleFree: false, specialPrice: 0,
});

/** 해당 홀 기준 남은 멀리건. 첫 홀 자유면 1번째 홀 사용분은 개수에서 빼지 않음 */
export function mulliganStatus(cfg: MulliganCfg, pid: string, holeNumber: number, holes: HoleInfo[], inputs: Record<number, HoleInput>) {
  const idx = holes.findIndex((h) => h.number === holeNumber);
  const back = idx >= 9;
  const allowed = (back ? cfg.back : cfg.front)[pid] ?? 0;
  const half = back ? holes.slice(9) : holes.slice(0, 9);
  let used = 0;
  for (const h of half) {
    if (cfg.firstHoleFree && h.number === holes[0].number) continue;
    used += inputs[h.number]?.scores[pid]?.events?.MULLIGAN ?? 0;
  }
  const free = cfg.firstHoleFree && idx === 0;
  return { allowed, used, left: Math.max(0, allowed - used), free, half: back ? '후반' : '전반' };
}

/** 룰 계약서 분류용: 멀리건이 하나라도 있으면 친목 특례 */
export const mulliganChoice = (cfg: MulliganCfg) =>
  cfg.firstHoleFree || Object.values(cfg.front).some((n) => n > 0) || Object.values(cfg.back).some((n) => n > 0) || cfg.specialPrice > 0 ? 'perPlayer' : 'none';
