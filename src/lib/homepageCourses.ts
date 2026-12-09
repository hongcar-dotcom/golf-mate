// 골프장 홈페이지 '코스 소개'에서 모은 기본 홀 정보(파·화이트 티 거리).
// 원칙: 출처(페이지 주소)와 확인 날짜를 함께 저장하고, 화면에 "홈페이지 기준"임을 표시한다.
// 사용자 합의(2026-12-09): 단위 표기가 없으면 미터로 가정, 야드는 미터로 변환, 좌·우 그린은 좌그린,
// '화이트' 표기가 없으면 레귤러(R/T) 등 화이트에 해당하는 티를 사용.
import type { HoleInfo } from '../engine/types';
import type { Nine } from './courses';

export interface HpNine { name: string; par: number[]; white: (number | null)[] }
export interface HpCourse {
  /** 근거 페이지 주소 */
  url: string;
  /** 확인 날짜 YYYY-MM-DD */
  at: string;
  /** 원래 단위: m(표기됨) · m?(표기 없어 미터로 가정) · yd(미터로 변환함) */
  unit: 'm' | 'm?' | 'yd';
  /** 사용한 티 이름(예: White, R/T, 레귤러) */
  tee: string;
  /** 판독 방법: 글자(text) 또는 이미지 판독(image) */
  how: 'text' | 'image';
  nines: HpNine[];
}

export const YD_TO_M = 0.9144;
export const ydToM = (yd: number) => Math.round(yd * YD_TO_M);

export function hpToNines(c: HpCourse): Nine[] {
  return c.nines.map((n) => ({
    name: n.name,
    holes: n.par.map((p, i): HoleInfo => ({ number: i + 1, par: p, si: null, white: n.white[i] ?? null })),
  }));
}

/** 데이터 검증: 9홀, 파 3~6, 거리 50~700m, 파와 거리의 상식 범위 */
export function hpProblems(c: HpCourse): string[] {
  const out: string[] = [];
  if (!c.nines.length) out.push('코스 없음');
  for (const n of c.nines) {
    if (n.par.length !== 9 || n.white.length !== 9) out.push(`${n.name}: 9홀 아님`);
    n.par.forEach((p, i) => {
      if (p < 3 || p > 6) out.push(`${n.name} ${i + 1}번 파 ${p}`);
      const w = n.white[i];
      if (w == null) return;
      if (w < 50 || w > 700) out.push(`${n.name} ${i + 1}번 거리 ${w}`);
      else if ((p === 3 && w > 260) || (p === 4 && (w < 200 || w > 500)) || (p === 5 && w < 380)) out.push(`${n.name} ${i + 1}번 파${p} ${w}m 이상`);
    });
  }
  return out;
}
