// 골프장 검색(초성)·가까운 골프장·코스(9홀 단위) 조합.
// 원칙: 골프장·홀 정보는 사용자가 직접 입력·저장한 데이터만 사용(출처 없는 데이터 생성 금지).
import type { HoleInfo } from '../engine/types';

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 한글 → 초성 문자열(한글 외 문자는 그대로) */
export function chosung(s: string): string {
  return Array.from(s).map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }).join('');
}
// 휴대폰 키보드가 자음을 겹자음으로 합치는 경우(ㄱ+ㅅ→ㄳ) 다시 나눔
const SPLIT: Record<string, string> = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' };
const norm = (q: string) => q.replace(/\s/g, '').toLowerCase().replace(/[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/g, (c) => SPLIT[c]);
const isJamoOnly = (q: string) => /^[ㄱ-ㅎ\s]+$/.test(q);

/** 검색어가 이름에 맞는지: 초성만 입력하면 초성 비교, 아니면 부분 일치(공백 무시) */
export function matchName(query: string, name: string): boolean {
  const q = norm(query);
  if (!q) return true;
  const n = name.replace(/\s/g, '').toLowerCase();
  if (isJamoOnly(q)) return chosung(n).includes(q);
  if (n.includes(q)) return true;
  // 섞어 쓴 경우(예: '스카ㅇ') — 글자별로 초성 또는 완성자 비교
  const cn = chosung(n);
  outer: for (let i = 0; i + q.length <= n.length; i++) {
    for (let j = 0; j < q.length; j++) {
      const qc = q[j];
      if (!(n[i + j] === qc || (isJamoOnly(qc) && cn[i + j] === qc))) continue outer;
    }
    return true;
  }
  return false;
}

/** 정렬용: 앞부분부터 맞으면 0, 중간에 맞으면 1 */
export function matchRank(query: string, name: string): number {
  const q = norm(query), n = name.replace(/\s/g, '').toLowerCase();
  if (!q) return 1;
  return (isJamoOnly(q) ? chosung(n) : n).startsWith(q) ? 0 : 1;
}

/** 두 좌표 사이 거리(km, 하버사인) */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export interface Locatable { lat?: number | null; lng?: number | null }
/** 위치가 저장된 골프장 중 maxKm 안에서 가장 가까운 곳 */
export function nearest<T extends Locatable>(here: { lat: number; lng: number }, list: T[], maxKm = 5): { item: T; km: number } | null {
  let best: { item: T; km: number } | null = null;
  for (const it of list) {
    if (it.lat == null || it.lng == null) continue;
    const km = distanceKm(here, { lat: it.lat, lng: it.lng });
    if (km <= maxKm && (!best || km < best.km)) best = { item: it, km };
  }
  return best;
}

export interface Nine { name: string; holes: HoleInfo[] } // holes: 1~9 번호
export interface CourseLike { holes: HoleInfo[]; nines?: Nine[] }

const renum = (hs: HoleInfo[], start: number) => hs.map((h, i) => ({ ...h, number: start + i }));

/** 저장된 골프장의 9홀 코스 목록(예전 기록은 18홀을 OUT/IN으로 나눠 변환) */
export function ninesOf(c: CourseLike): Nine[] {
  if (c.nines?.length) return c.nines;
  return [
    { name: 'OUT', holes: renum(c.holes.slice(0, 9), 1) },
    ...(c.holes.length > 9 ? [{ name: 'IN', holes: renum(c.holes.slice(9, 18), 1) }] : []),
  ];
}

/** 전반·후반 코스를 골라 라운드용 18홀 만들기 */
export function composeHoles(nines: Nine[], front: string, back: string): HoleInfo[] {
  const f = nines.find((n) => n.name === front) ?? nines[0];
  const b = nines.find((n) => n.name === back) ?? nines[1] ?? nines[0];
  return [...renum(f.holes, 1), ...renum(b.holes, 10)];
}

/** 라운드에서 고친 18홀을 코스 목록에 되돌려 저장 */
export function mergeNines(nines: Nine[], holes: HoleInfo[], front: string, back: string): Nine[] {
  const put = (list: Nine[], name: string, hs: HoleInfo[]) => {
    const nh = renum(hs, 1);
    return list.some((n) => n.name === name) ? list.map((n) => (n.name === name ? { name, holes: nh } : n)) : [...list, { name, holes: nh }];
  };
  let out = put(nines, front, holes.slice(0, 9));
  if (holes.length > 9 && back !== front) out = put(out, back, holes.slice(9, 18));
  return out;
}

/** 파 버튼: 3 → 4 → 5 → 6 → 3 */
export const nextPar = (p: number) => (p >= 6 ? 3 : p + 1);
