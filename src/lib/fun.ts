// 재미 기능: MBTI 팀 짜기, 생년월일 사주(일간) 음양오행 추천.
// 오락용이며 과학적 근거가 없음을 화면에 함께 표시한다. 결과는 시드로 재현 가능(다시 섞기 = 시드 변경).

export interface FunPlayer { id: string; name: string; mbti?: string; birth?: string }

/** 결정적 난수(시드 문자열 → 0~1) */
export function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5; let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(rnd: () => number, a: T[]) => a[Math.floor(rnd() * a.length)];

/** 4명을 2:2로 나누는 3가지 방법 */
export function pairings<T>(p: T[]): [[T, T], [T, T]][] {
  if (p.length !== 4) return [];
  return [[[p[0], p[1]], [p[2], p[3]]], [[p[0], p[2]], [p[1], p[3]]], [[p[0], p[3]], [p[1], p[2]]]];
}

// ───────── MBTI ─────────
export const MBTI_TYPES = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'];
export const isMbti = (s?: string) => !!s && MBTI_TYPES.includes(s.toUpperCase());

export const MBTI_GOLF: Record<string, string> = {
  ISTJ: '스코어카드 검산왕', ISFJ: '동반자 공 찾아주는 천사', INFJ: '그린 라인 읽는 예언가', INTJ: '18홀 전략 설계자',
  ISTP: '말없이 버디 잡는 장인', ISFP: '풍경 감상하다 티샷 늦는 예술가', INFP: '보기 해도 행복한 낭만파', INTP: '스윙 궤도 분석 박사',
  ESTP: '원 온 도전하는 승부사', ESFP: '그늘집 분위기 메이커', ENFP: '“나이스 샷!” 응원단장', ENTP: '새 내기 룰 제안하는 발명가',
  ESTJ: '진행 속도 관리하는 경기위원', ESFJ: '간식 챙기는 총무', ENFJ: '동반자 멘탈 코치', ENTJ: '판돈 키우는 CEO',
};

const diff = (a: string, b: string) => [...a].filter((c, i) => c !== b[i]).length;

export interface FunTeams { theme: string; teams: [string[], string[]]; lines: string[] }

/** MBTI로 재미있는 2:2 편성. 테마는 무작위(케미·거울·E vs I·T vs F), 같은 시드면 같은 결과 */
export function mbtiTeams(players: FunPlayer[], seed: string): FunTeams | null {
  const ps = players.filter((p) => isMbti(p.mbti)).map((p) => ({ ...p, mbti: p.mbti!.toUpperCase() }));
  if (ps.length !== 4 || players.length !== 4) return null;
  const rnd = seeded('mbti|' + seed);
  const opts = pairings(ps);
  const themes: { name: string; why: string; score: (t: [[typeof ps[0], typeof ps[0]], [typeof ps[0], typeof ps[0]]]) => number }[] = [
    { name: '🧩 정반대 케미 팀', why: '성향이 다를수록 서로 빈틈을 메워 줘요', score: (t) => diff(t[0][0].mbti, t[0][1].mbti) + diff(t[1][0].mbti, t[1][1].mbti) },
    { name: '🪞 거울 팀', why: '닮은 사람끼리 뭉쳐 팀 색깔이 확실해요', score: (t) => -(diff(t[0][0].mbti, t[0][1].mbti) + diff(t[1][0].mbti, t[1][1].mbti)) },
    { name: '🗣 수다(E) vs 집중(I) 대결', why: '말 많은 팀과 조용한 팀, 누가 이길까요?', score: (t) => Math.abs(t[0].filter((p) => p.mbti[0] === 'E').length - t[1].filter((p) => p.mbti[0] === 'E').length) },
    { name: '🧠 계산(T) vs 감성(F) 대결', why: '거리 계산파와 느낌파의 한판 승부', score: (t) => Math.abs(t[0].filter((p) => p.mbti[2] === 'T').length - t[1].filter((p) => p.mbti[2] === 'T').length) },
  ];
  // 무작위 테마, 그 테마에서 가장 점수 높은 편성(동점이면 무작위)
  const order = themes.map((t) => ({ t, r: rnd() })).sort((a, b) => a.r - b.r).map((x) => x.t);
  for (const th of order) {
    const scored = opts.map((o) => ({ o, s: th.score(o), r: rnd() }));
    const best = Math.max(...scored.map((x) => x.s));
    if (th.name.includes('대결') && best === 0) continue; // 대결 구도가 안 나오면 다음 테마
    const top = scored.filter((x) => x.s === best).sort((a, b) => a.r - b.r)[0].o;
    const lines = [th.why, ...ps.map((p) => `${p.name}(${p.mbti}) — ${MBTI_GOLF[p.mbti]}`)];
    lines.push(pick(rnd, ['오늘의 관전 포인트: 첫 홀 티샷 순서를 MBTI 알파벳 순으로!', '진 팀은 19번 홀에서 서로의 MBTI 성대모사 하기', '같은 팀끼리 “나이스 샷” 최소 5번 외치기', 'T는 거리 계산, F는 응원 담당으로 역할 분담!']));
    return { theme: th.name, teams: [top[0].map((p) => p.id), top[1].map((p) => p.id)], lines };
  }
  return null;
}

// ───────── 사주(일간) 음양오행 ─────────
export const STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
export const BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
export type Element = '목' | '화' | '토' | '금' | '수';
const STEM_EL: Element[] = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
export const EL_HANJA: Record<Element, string> = { 목: '木', 화: '火', 토: '土', 금: '金', 수: '水' };
export const EL_EMOJI: Record<Element, string> = { 목: '🌳', 화: '🔥', 토: '⛰️', 금: '⚙️', 수: '💧' };

/** 생년월일(양력) → 일주(60갑자). 기준: 2000-01-01 = 무오일(戊午, 54번째). 태어난 시각은 고려하지 않음 */
export function dayPillar(birth: string): { stem: string; branch: string; element: Element; yang: boolean; idx: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? '');
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (Number.isNaN(t) || +m[1] < 1900 || +m[1] > 2100) return null;
  const days = Math.round((t - Date.UTC(2000, 0, 1)) / 86400000);
  const idx = (((54 + days) % 60) + 60) % 60;
  const s = idx % 10;
  return { stem: STEMS[s], branch: BRANCHES[idx % 12], element: STEM_EL[s], yang: s % 2 === 0, idx };
}

const GEN: Record<Element, Element> = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' }; // 상생: 목생화…
const CTRL: Record<Element, Element> = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' }; // 상극: 목극토…
export function relation(a: Element, b: Element): '같음' | '상생' | '상극' {
  if (a === b) return '같음';
  if (GEN[a] === b || GEN[b] === a) return '상생';
  return '상극';
}

const EL_GOLF: Record<Element, { trait: string; club: string[]; tip: string[] }> = {
  목: { trait: '쭉쭉 뻗는 나무 기운 — 비거리형', club: ['드라이버', '3번 우드', '하이브리드'], tip: ['오르막 홀에서 한 클럽 길게', '페어웨이 왼쪽 나무 조심'] },
  화: { trait: '뜨거운 불 기운 — 승부사형', club: ['드라이버', '웨지', '7번 아이언'], tip: ['파5에서 무리한 투온 금지', '흥분하면 그립을 살짝 짧게'] },
  토: { trait: '묵직한 흙 기운 — 안정형', club: ['퍼터', '8번 아이언', '하이브리드'], tip: ['벙커샷은 자신 있게 끝까지', '보기를 파처럼 지키는 날'] },
  금: { trait: '날카로운 쇠 기운 — 정확도형', club: ['아이언 전체', '피칭 웨지', '퍼터'], tip: ['핀보다 그린 중앙 공략', '3퍼트만 조심하면 베스트'] },
  수: { trait: '유연한 물 기운 — 감각형', club: ['퍼터', '56도 웨지', '5번 우드'], tip: ['물 해저드는 오늘 친구가 아님', '롱퍼트는 홀 지나가게'] },
};

export interface SajuInfo { id: string; name: string; pillar: string; element: Element; yang: boolean; trait: string; luckyClub: string; luckyHole: number; tip: string }
export interface SajuResult { people: SajuInfo[]; teams: [string[], string[]] | null; teamWhy: string[]; lines: string[] }

/** 생년월일 → 일간 오행·음양, 오늘의 행운(시드 기반 무작위), 4명이면 상생이 많은 2:2 추천 */
export function sajuRecommend(players: FunPlayer[], seed: string): SajuResult | null {
  const ok = players.map((p) => ({ p, d: dayPillar(p.birth ?? '') })).filter((x) => x.d) as { p: FunPlayer; d: NonNullable<ReturnType<typeof dayPillar>> }[];
  if (ok.length < 2) return null;
  const rnd = seeded('saju|' + seed);
  const people: SajuInfo[] = ok.map(({ p, d }) => {
    const g = EL_GOLF[d.element];
    return { id: p.id, name: p.name, pillar: `${d.stem}${d.branch}`, element: d.element, yang: d.yang, trait: g.trait, luckyClub: pick(rnd, g.club), luckyHole: 1 + Math.floor(rnd() * 18), tip: pick(rnd, g.tip) };
  });
  let teams: [string[], string[]] | null = null; const teamWhy: string[] = [];
  if (ok.length === 4 && players.length === 4) {
    const score = (a: SajuInfo, b: SajuInfo) => { const r = relation(a.element, b.element); return (r === '상생' ? 2 : r === '같음' ? 1 : 0) + (a.yang !== b.yang ? 1 : 0); };
    const opts = pairings(people).map((t) => ({ t, s: score(t[0][0], t[0][1]) + score(t[1][0], t[1][1]), r: rnd() }));
    const best = Math.max(...opts.map((o) => o.s));
    const top = opts.filter((o) => o.s === best).sort((a, b) => a.r - b.r)[0].t;
    teams = [top[0].map((x) => x.id), top[1].map((x) => x.id)];
    for (const [a, b] of top) {
      const r = relation(a.element, b.element);
      teamWhy.push(`${a.name}(${a.element}) + ${b.name}(${b.element}) — ${r === '상생' ? `${GEN[a.element] === b.element ? a.element : b.element}생${GEN[a.element] === b.element ? b.element : a.element}, 서로 살려 주는 상생 궁합` : r === '같음' ? '같은 기운끼리 똘똘 뭉치는 팀' : `${CTRL[a.element] === b.element ? a.element : b.element}극${CTRL[a.element] === b.element ? b.element : a.element}, 티격태격하며 크는 팀`}${a.yang !== b.yang ? ' · 음양 조화' : ''}`);
    }
  }
  const lines = [pick(rnd, ['오늘 상생 기운이 가장 센 팀이 19번 홀 메뉴 결정권!', '같은 오행끼리는 첫 홀 동시 티샷 금지(기운 충돌 주의 😄)', '상극 팀은 서로 “나이스 샷” 3번씩 해 주기'])];
  return { people, teams, teamWhy, lines };
}

// ───────── 찰떡궁합: 핸디·성별·MBTI·오행을 함께 보는 최적 2:2 ─────────
export interface MatchPlayer extends FunPlayer { handicap: number; gender?: 'M' | 'F' | null }
export interface BestTeams { teams: [string[], string[]]; reasons: string[]; hcp: [number, number]; used: string[] }

/** 4명을 3가지 2:2 조합 중 점수가 가장 높은 것으로 배정. 입력 안 한 항목은 점수에서 빠진다.
 *  점수 = −2×(팀 핸디 합 차이) + 혼성 팀 6점(남2·여2일 때) + MBTI 다른 글자 1점 + 오행 상생 3·같음 1·음양 조화 1 */
export function bestTeams(players: MatchPlayer[]): BestTeams | null {
  if (players.length !== 4) return null;
  const sumH = (t: MatchPlayer[]) => t.reduce((s, p) => s + (Number.isFinite(p.handicap) ? p.handicap : 0), 0);
  const genders = players.map((p) => p.gender).filter((g) => g === 'M' || g === 'F');
  const useGender = genders.length === 4 && genders.filter((g) => g === 'M').length === 2;
  const mb = (p: MatchPlayer) => (isMbti(p.mbti) ? p.mbti!.toUpperCase() : null);
  const dp = (p: MatchPlayer) => dayPillar(p.birth ?? '');
  const pairScore = (a: MatchPlayer, b: MatchPlayer) => {
    let s = 0; const why: string[] = [];
    if (useGender && a.gender !== b.gender) { s += 6; why.push('남녀 혼성'); }
    const ma = mb(a), mbb = mb(b);
    if (ma && mbb) { const d = diff(ma, mbb); s += d; why.push(d >= 3 ? `MBTI 정반대 케미(${ma}·${mbb})` : d === 0 ? `MBTI 쌍둥이(${ma})` : `MBTI ${d}글자 보완(${ma}·${mbb})`); }
    const da = dp(a), db = dp(b);
    if (da && db) {
      const r = relation(da.element, db.element);
      s += r === '상생' ? 3 : r === '같음' ? 1 : 0;
      if (da.yang !== db.yang) s += 1;
      why.push(`오행 ${da.element}·${db.element} ${r}${da.yang !== db.yang ? '·음양 조화' : ''}`);
    }
    return { s, why };
  };
  const scored = pairings(players).map((t) => {
    const hd = Math.abs(sumH(t[0]) - sumH(t[1]));
    const a = pairScore(t[0][0], t[0][1]), b = pairScore(t[1][0], t[1][1]);
    return { t, hd, total: -2 * hd + a.s + b.s, why: [a.why, b.why] };
  });
  const best = scored.reduce((x, y) => (y.total > x.total ? y : x));
  const [A, B] = best.t;
  const used = ['핸디'];
  if (useGender) used.push('성별');
  if (players.some((p) => mb(p))) used.push('MBTI');
  if (players.some((p) => dp(p))) used.push('음양오행');
  const reasons = [`핸디 합 ${sumH(A)} 대 ${sumH(B)}${best.hd === 0 ? ' — 완벽한 균형' : best.hd <= 3 ? ' — 박빙' : ''}`];
  [A, B].forEach((t, i) => { if (best.why[i].length) reasons.push(`${t[0].name}·${t[1].name}: ${best.why[i].join(', ')}`); });
  return { teams: [A.map((p) => p.id), B.map((p) => p.id)], reasons, hcp: [sumH(A), sumH(B)], used };
}
