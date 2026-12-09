import type { HoleInfo, TeamCompare } from './types';

/** 실제 코스 SI가 없을 때 쓰는 임시 배분(실제 코스 데이터 아님 — UI에 표시) */
export const FALLBACK_SI = [7, 15, 1, 11, 3, 13, 5, 17, 9, 8, 16, 2, 12, 4, 14, 6, 18, 10];

/** 핸디캡 hc 타를 18홀에 SI 순으로 배분했을 때 이 홀에서 받는 타수 */
export function strokesReceived(hc: number, hole: HoleInfo, nHoles = 18): number {
  const h = Math.max(0, Math.round(hc));
  const si = hole.si ?? FALLBACK_SI[(hole.number - 1) % 18];
  const base = Math.floor(h / nHoles);
  const rem = h % nHoles;
  return base + (si <= rem ? 1 : 0);
}

export function cappedStrokes(strokes: number, par: number, rule: 'none' | 'doublePar' | 'tripleBogey'): number {
  if (rule === 'doublePar') return Math.min(strokes, par * 2);
  if (rule === 'tripleBogey') return Math.min(strokes, par + 3);
  return strokes;
}

export function stablefordPoints(score: number, par: number): number {
  const d = score - par;
  return Math.max(0, 2 - d);
}

/** 수정 스테이블포드(PGA 투어 방식으로 널리 알려진 배점) */
export function modStablefordPoints(score: number, par: number): number {
  const d = score - par;
  if (d <= -3) return 8;
  if (d === -2) return 5;
  if (d === -1) return 2;
  if (d === 0) return 0;
  if (d === 1) return -1;
  return -3;
}

/** 시카고(쿼터) 포인트: 보기1 파2 버디4 이글8, 그 외 0 */
export function chicagoPoints(score: number, par: number): number {
  const d = score - par;
  if (d <= -2) return 8;
  if (d === -1) return 4;
  if (d === 0) return 2;
  if (d === 1) return 1;
  return 0;
}

/** 페리오/신페리오 핸디캡: (숨김홀 합 × (18/숨김홀수) − 코스 파) × 0.8, 상한 cap */
export function peoriaHandicap(hiddenSum: number, hiddenCount: number, coursePar: number, cap: number): number {
  const raw = (hiddenSum * (18 / hiddenCount) - coursePar) * 0.8;
  return Math.round(Math.min(cap, Math.max(0, raw)) * 10) / 10;
}

/** 라스베이거스 숫자: 낮은 타수를 앞자리로. flip이면 높은 타수를 앞자리로 */
export function vegasNumber(a: number, b: number, flip = false): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const [first, second] = flip ? [hi, lo] : [lo, hi];
  return second >= 10 ? first * 100 + second : first * 10 + second;
}

export function teamScore(compare: Exclude<TeamCompare, 'vegas' | 'bestWorst'>, s: number[]): number {
  if (compare === 'sum') return s.reduce((x, y) => x + y, 0);
  if (compare === 'best') return Math.min(...s);
  return Math.max(...s);
}

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return '홀인원';
  const d = strokes - par;
  const map: Record<number, string> = { [-3]: '알바트로스', [-2]: '이글', [-1]: '버디', 0: '파', 1: '보기', 2: '더블보기', 3: '트리플보기' };
  if (d in map) return map[d];
  if (d < -3) return '콘도르';
  return `+${d}`;
}
