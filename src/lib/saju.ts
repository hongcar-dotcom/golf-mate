// 사주팔자(년·월·일·시주) 계산 + 오행 분포 + 십신 + 연운(2027 등) + 두 사람 궁합.
// 재미로 보는 기능이며 과학적 근거가 없음을 화면에 함께 표시한다.
//
// 계산 기준(양력 생년월일 입력):
//  - 년주: 입춘(태양 황경 315°) 기준으로 해가 바뀜
//  - 월주: 12절기(황경 315°부터 30°마다) 기준, 월간은 연간에 따라(갑기년 → 병인월 …)
//  - 일주: 60갑자 순환(2000-01-01 = 무오일). 자시(밤 11시, 서울 평균태양시) 시작부터 다음 날로 봄
//  - 시주: 서울(동경 126.98°) 평균태양시 기준 2시간 간격(자시 23~01시), 시간은 일간에 따라(갑기일 → 갑자시 …)
//  - 한국 표준시 변경(1908~1911·1954~1961 UTC+8:30)과 서머타임(1948~51·1955~60·1987~88) 반영
//  - 태양 황경: VSOP87 주요 항(절기 시각 오차 약 1~2분) → 절기 경계 근처 출생은 "경계" 표시
export const STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
export const BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
export type Element = '목' | '화' | '토' | '금' | '수';

export const STEM_HANJA = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
export const BRANCH_HANJA = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
export const STEM_EL: Element[] = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
export const BRANCH_EL: Element[] = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
/** 지지 속 본기(지장간의 주된 천간) — 십신 판단용 */
const BRANCH_MAIN_STEM = [9, 5, 0, 1, 4, 2, 3, 5, 6, 7, 4, 8];
export const ZODIAC = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];
export const EL_COLOR: Record<Element, string> = { 목: '#2e9d4f', 화: '#e0483e', 토: '#c48a1c', 금: '#8a949b', 수: '#2b5c9e' };

/** 천간·지지 이름: 경금(庚金), 오화(午火) */
export const stemName = (s: number) => `${STEMS[s]}${STEM_EL[s]}`;
export const branchName = (b: number) => `${BRANCHES[b]}${BRANCH_EL[b]}`;

export interface Pillar { stem: number; branch: number }
export const pillarText = (p: Pillar) => `${STEMS[p.stem]}${BRANCHES[p.branch]}`;
export const pillarHanja = (p: Pillar) => `${STEM_HANJA[p.stem]}${BRANCH_HANJA[p.branch]}`;
const mod = (a: number, n: number) => ((a % n) + n) % n;

// ───────── 천문: 태양 겉보기 황경(VSOP87 주요 항, Meeus 「Astronomical Algorithms」 32·25장) ─────────
const RAD = Math.PI / 180;
type Terms = [number, number, number][];
const L0: Terms = [[175347046, 0, 0], [3341656, 4.6692568, 6283.07585], [34894, 4.6261, 12566.1517], [3497, 2.7441, 5753.3849], [3418, 2.8289, 3.5231],
  [3136, 3.6277, 77713.7715], [2676, 4.4181, 7860.4194], [2343, 6.1352, 3930.2097], [1324, 0.7425, 11506.7698], [1273, 2.0371, 529.691],
  [1199, 1.1096, 1577.3435], [990, 5.233, 5884.927], [902, 2.045, 26.298], [857, 3.508, 398.149], [780, 1.179, 5223.694], [753, 2.533, 5507.553],
  [505, 4.583, 18849.228], [492, 4.205, 775.523], [357, 2.92, 0.067], [317, 5.849, 11790.629], [284, 1.899, 796.298], [271, 0.315, 10977.079],
  [243, 0.345, 5486.778], [206, 4.806, 2544.314], [205, 1.869, 5573.143], [202, 2.458, 6069.777], [156, 0.833, 213.299], [132, 3.411, 2942.463],
  [126, 1.083, 20.775], [115, 0.645, 0.98], [103, 0.636, 4694.003], [102, 0.976, 15720.839], [102, 4.267, 7.114], [99, 6.21, 2146.17],
  [98, 0.68, 155.42], [86, 5.98, 161000.69], [85, 1.3, 6275.96], [85, 3.67, 71430.7], [80, 1.81, 17260.15], [79, 3.04, 12036.46],
  [75, 1.76, 5088.63], [74, 3.5, 3154.69], [74, 4.68, 801.82], [70, 0.83, 9437.76], [62, 3.98, 8827.39], [61, 1.82, 7084.9],
  [57, 2.78, 6286.6], [56, 4.39, 14143.5], [56, 3.47, 6279.55], [52, 0.19, 12139.55], [52, 1.33, 1748.02], [51, 0.28, 5856.48],
  [49, 0.49, 1194.45], [41, 5.37, 8429.24], [41, 2.4, 19651.05], [39, 6.17, 10447.39], [37, 6.04, 10213.29], [37, 2.57, 1059.38],
  [36, 1.71, 2352.87], [36, 1.78, 6812.77], [33, 0.59, 17789.85], [30, 0.44, 83996.85], [30, 2.74, 1349.87], [25, 3.16, 4690.48]];
const L1: Terms = [[628331966747, 0, 0], [206059, 2.678235, 6283.07585], [4303, 2.6351, 12566.1517], [425, 1.59, 3.523], [119, 5.796, 26.298],
  [109, 2.966, 1577.344], [93, 2.59, 18849.23], [72, 1.14, 529.69], [68, 1.87, 398.15], [67, 4.41, 5507.55], [59, 2.89, 5223.69],
  [56, 2.17, 155.42], [45, 0.4, 796.3], [36, 0.47, 775.52], [29, 2.65, 7.11], [21, 5.34, 0.98], [19, 1.85, 5486.78], [19, 4.97, 213.3],
  [17, 2.99, 6275.96], [16, 0.03, 2544.31], [16, 1.43, 2146.17], [15, 1.21, 10977.08], [12, 2.83, 1748.02], [12, 3.26, 5088.63],
  [12, 5.27, 1194.45], [12, 2.08, 4694], [11, 0.77, 553.57], [10, 1.3, 6286.6], [10, 4.24, 1349.87], [9, 2.7, 242.73], [9, 5.64, 951.72],
  [8, 5.3, 2352.87], [6, 2.65, 9437.76], [6, 4.67, 4690.48]];
const L2: Terms = [[52919, 0, 0], [8720, 1.0721, 6283.0758], [309, 0.867, 12566.152], [27, 0.05, 3.52], [16, 5.19, 26.3], [16, 3.68, 155.42],
  [10, 0.76, 18849.23], [9, 2.06, 77713.77], [7, 0.83, 775.52], [5, 4.66, 1577.34], [4, 1.03, 7.11], [4, 3.44, 5573.14], [3, 5.14, 796.3],
  [3, 6.05, 5507.55], [3, 1.19, 242.73], [3, 6.12, 529.69], [3, 0.31, 398.15], [3, 2.28, 553.57], [2, 4.38, 5223.69], [2, 3.75, 0.98]];
const L3: Terms = [[289, 5.844, 6283.076], [35, 0, 0], [17, 5.49, 12566.15], [3, 5.2, 155.42], [1, 4.72, 3.52], [1, 5.3, 18849.23], [1, 5.97, 242.73]];
const L4: Terms = [[114, 3.142, 0], [8, 4.13, 6283.08], [1, 3.84, 12566.15]];
const L5: Terms = [[1, 3.14, 0]];
const series = (t: Terms, tau: number) => t.reduce((s, [a, b, c]) => s + a * Math.cos(b + c * tau), 0);
/** ΔT(TT−UT, 초) 근사 */
const deltaT = (year: number) => (year >= 2005 ? 64.7 + 0.25 * (year - 2005) : year >= 1950 ? 29 + 0.9 * (year - 1950) : 24);
export function sunLongitude(utcMs: number): number {
  const year = 1970 + utcMs / 31556952000;
  const jde = utcMs / 86400000 + 2440587.5 + deltaT(year) / 86400;
  const tau = (jde - 2451545.0) / 365250;
  const L = (series(L0, tau) + series(L1, tau) * tau + series(L2, tau) * tau ** 2 + series(L3, tau) * tau ** 3 + series(L4, tau) * tau ** 4 + series(L5, tau) * tau ** 5) / 1e8;
  let lon = L / RAD + 180 - 0.09033 / 3600; // 지구 중심 → 태양, FK5 보정
  const T = tau * 10;
  const om = (125.04452 - 1934.136261 * T) * RAD;
  const Ls = (280.4665 + 36000.7698 * T) * RAD, Lm = (218.3165 + 481267.8813 * T) * RAD;
  const dpsi = (-17.2 * Math.sin(om) - 1.32 * Math.sin(2 * Ls) - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * om)) / 3600; // 장동
  lon += dpsi - 20.4898 / 3600; // 광행차
  return mod(lon, 360);
}
/** 태양 황경이 target°가 되는 시각(UTC ms), 기준 시각 근처에서 탐색 */
export function solarTermTime(target: number, nearUtcMs: number): number {
  let t = nearUtcMs;
  for (let i = 0; i < 8; i++) {
    const d = mod(target - sunLongitude(t) + 180, 360) - 180;
    t += (d / 360) * 365.2422 * 86400000;
    if (Math.abs(d) < 1e-6) break;
  }
  return t;
}

// ───────── 한국 시각 → UTC ─────────
const DST: [string, string][] = [
  ['1948-06-01', '1948-09-13'], ['1949-04-03', '1949-09-11'], ['1950-04-01', '1950-09-10'], ['1951-05-06', '1951-09-09'],
  ['1955-05-05', '1955-09-09'], ['1956-05-20', '1956-09-30'], ['1957-05-05', '1957-09-22'], ['1958-05-04', '1958-09-21'],
  ['1959-05-03', '1959-09-20'], ['1960-05-01', '1960-09-18'], ['1987-05-10', '1987-10-11'], ['1988-05-08', '1988-10-09'],
];
/** 그 날짜의 한국 시계 시각과 UTC 차이(분) */
export function koreaOffsetMin(date: string): number {
  const base = (date >= '1908-04-01' && date < '1912-01-01') || (date >= '1954-03-21' && date < '1961-08-10') ? 510 : 540;
  const dst = DST.some(([a, b]) => date >= a && date < b) ? 60 : 0;
  return base + dst;
}
const SEOUL_LON = 126.98;

export interface SajuChart {
  year: Pillar; month: Pillar; day: Pillar; hour: Pillar | null;
  /** 일간(나): 0~9 */ me: number;
  counts: Record<Element, number>;
  boundary: string | null; // 절기·자시 경계 근처 안내
  zodiac: string;
  solarTime: string | null; // 서울 평균태양시(시 입력 시)
}

/** 양력 생년월일(YYYY-MM-DD) + 태어난 시각(HH:MM, 선택) → 사주팔자 */
export function sajuChart(birth: string, time?: string | null): SajuChart | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? '');
  if (!m) return null;
  const Y = +m[1], Mo = +m[2], D = +m[3];
  if (Y < 1900 || Y > 2100) return null;
  const tm = time ? /^(\d{1,2}):(\d{2})$/.exec(time) : null;
  const hh = tm ? +tm[1] : 12, mm = tm ? +tm[2] : 0; // 시각 모르면 정오 기준(년·월 판정용)
  const utc = Date.UTC(Y, Mo - 1, D, hh, mm) - koreaOffsetMin(birth) * 60000;
  if (Number.isNaN(utc)) return null;
  // 서울 평균태양시
  const solar = new Date(utc + (SEOUL_LON / 15) * 3600000);
  const sH = solar.getUTCHours() + solar.getUTCMinutes() / 60;

  // 년·월: 태양 황경
  const lon = sunLongitude(utc);
  const sinceIpchun = mod(lon - 315, 360); // 입춘 후 경과 각도
  const mi = Math.floor(sinceIpchun / 30); // 0 = 인월
  let sy = Y;
  if (Mo <= 2 && lon >= 255 && lon < 315) sy = Y - 1; // 입춘 전이면 전년
  const ys = mod(sy - 4, 10), yb = mod(sy - 4, 12);
  const month: Pillar = { stem: mod((ys % 5) * 2 + 2 + mi, 10), branch: mod(mi + 2, 12) };
  const edge = Math.min(sinceIpchun % 30, 30 - (sinceIpchun % 30)); // 가까운 절기까지 각도
  let boundary: string | null = edge < (tm ? 0.01 : 0.5) ? (tm ? '절기가 바뀌는 시각 근처라 월주(또는 년주)가 달라질 수 있어요' : '이날 절기가 바뀌어요 — 태어난 시간을 넣으면 월주가 정확해져요') : null;

  // 일: 평균태양시 날짜, 23시(자시) 이후는 다음 날
  const dayStart = Date.UTC(solar.getUTCFullYear(), solar.getUTCMonth(), solar.getUTCDate());
  const days = Math.round((dayStart - Date.UTC(2000, 0, 1)) / 86400000) + (tm && sH >= 23 ? 1 : 0);
  const di = mod(54 + days, 60);
  const day: Pillar = { stem: di % 10, branch: di % 12 };

  let hour: Pillar | null = null;
  if (tm) {
    const hb = Math.floor(mod(sH + 1, 24) / 2);
    hour = { stem: mod((day.stem % 5) * 2 + hb, 10), branch: hb };
    const toEdge = Math.min(mod(sH + 1, 2), 2 - mod(sH + 1, 2)) * 60;
    if (toEdge < 8 && !boundary) boundary = '시(時)가 바뀌는 경계 근처라 시주가 달라질 수 있어요';
  }
  const counts: Record<Element, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const p of [{ stem: ys, branch: yb }, month, day, ...(hour ? [hour] : [])]) { counts[STEM_EL[p.stem]]++; counts[BRANCH_EL[p.branch]]++; }
  return {
    year: { stem: ys, branch: yb }, month, day, hour, me: day.stem, counts, boundary, zodiac: ZODIAC[yb],
    solarTime: tm ? `${String(solar.getUTCHours()).padStart(2, '0')}:${String(solar.getUTCMinutes()).padStart(2, '0')}` : null,
  };
}

// ───────── 십신 ─────────
const GEN: Record<Element, Element> = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
const CTRL: Record<Element, Element> = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' };
export type TenGod = '비견' | '겁재' | '식신' | '상관' | '편재' | '정재' | '편관' | '정관' | '편인' | '정인';
export function tenGod(me: number, other: number): TenGod {
  const a = STEM_EL[me], b = STEM_EL[other], same = me % 2 === other % 2;
  if (a === b) return same ? '비견' : '겁재';
  if (GEN[a] === b) return same ? '식신' : '상관';
  if (CTRL[a] === b) return same ? '편재' : '정재';
  if (CTRL[b] === a) return same ? '편관' : '정관';
  return same ? '편인' : '정인';
}
export const branchGod = (me: number, branch: number) => tenGod(me, BRANCH_MAIN_STEM[branch]);
type Group = '비겁' | '식상' | '재성' | '관성' | '인성';
const groupOf = (g: TenGod): Group => (g === '비견' || g === '겁재' ? '비겁' : g === '식신' || g === '상관' ? '식상' : g === '편재' || g === '정재' ? '재성' : g === '편관' || g === '정관' ? '관성' : '인성');

// ───────── 일간 성향 ─────────
export const DAY_MASTER: { title: string; nature: string; golf: string }[] = [
  { title: '갑목(甲木) · 큰 나무', nature: '곧고 듬직한 리더형, 한번 정하면 밀고 나가요', golf: '시원한 드라이버 장타형 — 정면 승부를 즐겨요' },
  { title: '을목(乙木) · 꽃과 덩굴', nature: '유연하고 친화력 좋은 협상가', golf: '상황 따라 클럽을 바꾸는 코스 매니지먼트형' },
  { title: '병화(丙火) · 태양', nature: '밝고 화끈한 분위기 메이커', golf: '“나이스 샷!” 제일 크게 외치는 응원단장, 몰아치기 버디형' },
  { title: '정화(丁火) · 촛불', nature: '섬세하고 따뜻한 집중형', golf: '퍼팅 라인을 끝까지 읽는 그린 위의 장인' },
  { title: '무토(戊土) · 큰 산', nature: '묵직하고 믿음직한 버팀목', golf: '보기를 파처럼 지키는 안정형, 위기에 강해요' },
  { title: '기토(己土) · 논밭', nature: '꼼꼼하고 실속 있는 살림꾼', golf: '스코어카드 검산왕, 내기 정산은 이분께' },
  { title: '경금(庚金) · 바위와 쇠', nature: '결단력 있고 의리 있는 승부사', golf: '아이언 샷이 칼 같은 정확도형, 승부욕 최강' },
  { title: '신금(辛金) · 보석', nature: '깔끔하고 감각적인 완벽주의자', golf: '숏게임 감각이 보석처럼 빛나는 웨지 장인' },
  { title: '임수(壬水) · 큰 바다', nature: '스케일 크고 자유로운 전략가', golf: '파5에서 투온을 노리는 대범한 공략형' },
  { title: '계수(癸水) · 이슬비', nature: '조용하지만 영리한 지략가', golf: '바람·경사를 읽는 감각형, 롱퍼트 귀신' },
];

// ───────── 연운(예: 2027 정미년) ─────────
const GROUP_TEXT: Record<Group, { theme: string; good: string; care: string; golf: string }> = {
  비겁: { theme: '동료·경쟁', good: '든든한 동반자가 늘고 함께하는 일이 잘 풀려요', care: '고집 대결과 지출(경조사·모임비)이 늘 수 있어요', golf: '라이벌이 생겨 실력이 쑥 — 내기는 박빙' },
  식상: { theme: '표현·활동', good: '아이디어와 재능이 빛나고 새 취미·도전이 잘 맞아요', care: '말이 앞서면 오해가 생길 수 있어요', golf: '비거리·샷 메이킹이 살아나는 해 — 레슨 효과 최고' },
  재성: { theme: '재물·실속', good: '실속 있는 성과와 돈의 흐름이 좋아져요', care: '욕심이 과하면 무리수 — 분산이 답', golf: '내기 GOLD 운 상승! 다만 무리한 투온은 금물' },
  관성: { theme: '명예·책임', good: '인정받고 자리·직함이 따라오는 해', care: '책임과 압박이 커지니 건강·휴식 챙기기', golf: '스코어 관리가 잘 되는 해 — 규칙 지키면 베스트 경신' },
  인성: { theme: '배움·도움', good: '귀인의 도움과 문서·계약운이 좋아요', care: '생각만 많고 실행이 늦어질 수 있어요', golf: '레슨·연습장 효과가 바로 나타나는 해 — 멘탈 안정' },
};
const CHUNG = [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]; // 자오·축미·인신·묘유·진술·사해 충
const YUKHAP = [1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]; // 자축·인해·묘술·진유·사신·오미 합
const SAMHAP = (a: number, b: number) => a !== b && mod(a - b, 4) === 0; // 신자진·해묘미·인오술·사유축
const STEM_HAP = (a: number, b: number) => mod(a - b, 10) === 5; // 갑기·을경·병신·정임·무계

export interface YearFortune { year: number; pillar: Pillar; first: { god: TenGod; group: Group }; second: { god: TenGod; group: Group }; lines: string[]; lucky: { element: Element; color: string; number: number; item: string } }
const EL_LUCKY: Record<Element, { color: string; number: number; item: string }> = {
  목: { color: '초록', number: 3, item: '초록 볼마커' }, 화: { color: '빨강', number: 7, item: '빨간 티(tee)' },
  토: { color: '노랑·베이지', number: 5, item: '베이지 캡' }, 금: { color: '흰색·은색', number: 9, item: '흰 장갑 새것' }, 수: { color: '검정·남색', number: 1, item: '남색 골프공' },
};
export function yearPillar(year: number): Pillar { return { stem: mod(year - 4, 10), branch: mod(year - 4, 12) }; }

export function yearFortune(c: SajuChart, year = 2027): YearFortune {
  const yp = yearPillar(year);
  const g1 = tenGod(c.me, yp.stem), g2 = branchGod(c.me, yp.branch);
  const t1 = GROUP_TEXT[groupOf(g1)], t2 = GROUP_TEXT[groupOf(g2)];
  const lines = [
    `상반기(${STEMS[yp.stem]}${STEM_EL[yp.stem]} · ${g1}) — ${t1.theme}: ${t1.good}.`,
    `하반기(${BRANCHES[yp.branch]}${BRANCH_EL[yp.branch]} · ${g2}) — ${t2.theme}: ${t2.good}. 다만 ${t2.care}.`,
    `⛳ ${year} 골프운: ${t1.golf}${groupOf(g1) !== groupOf(g2) ? ` / 하반기엔 ${t2.golf.split(' — ')[0]}` : ''}`,
  ];
  const yb = yp.branch;
  if (CHUNG[c.day.branch] === yb || CHUNG[c.year.branch] === yb) lines.push(`🔄 ${BRANCHES[yb]}${BRANCHES[CHUNG[yb]]}충 — 이사·이직·장비 교체 같은 변화가 생기기 쉬운 해. 새 클럽은 충분히 시타 후에!`);
  else if (YUKHAP[c.day.branch] === yb || YUKHAP[c.year.branch] === yb) lines.push('🤝 띠·일지와 합이 드는 해 — 좋은 인연, 새 골프 모임이 잘 맞아요');
  else if (SAMHAP(c.year.branch, yb) || SAMHAP(c.day.branch, yb)) lines.push('🌀 삼합 기운 — 여럿이 함께하는 일(팀전·모임 운영)에서 성과가 나요');
  // 부족한 오행을 행운 오행으로
  const weak = (Object.entries(c.counts) as [Element, number][]).sort((a, b) => a[1] - b[1])[0][0];
  return { year, pillar: yp, first: { god: g1, group: groupOf(g1) }, second: { god: g2, group: groupOf(g2) }, lines, lucky: { element: weak, ...EL_LUCKY[weak] } };
}

// ───────── 두 사람 궁합 ─────────
export interface PairMatch { score: number; why: string[]; clash: boolean }
export function sajuMatch(a: SajuChart, b: SajuChart): PairMatch {
  let score = 0; const why: string[] = [];
  const ea = STEM_EL[a.me], eb = STEM_EL[b.me];
  if (STEM_HAP(a.me, b.me)) { score += 4; why.push(`${STEMS[a.me]}${STEMS[b.me]}합 — 천간합 찰떡`); }
  let clash = false;
  if (ea === eb) { score += 1; why.push(`같은 ${ea} 기운 — 손발이 척척`); }
  else if (GEN[ea] === eb || GEN[eb] === ea) { score += 3; const [x, y] = GEN[ea] === eb ? [ea, eb] : [eb, ea]; why.push(`${x}생${y} 상생 — 서로 살려 줘요`); }
  else { clash = !STEM_HAP(a.me, b.me); score -= clash ? 4 : 0; const [x, y] = CTRL[ea] === eb ? [ea, eb] : [eb, ea]; why.push(`${x}극${y} 상극${clash ? ' — 같은 팀은 피하기' : '이지만 천간합으로 상쇄'}`); }
  if (YUKHAP[a.day.branch] === b.day.branch) { score += 2; why.push(`일지 ${BRANCHES[a.day.branch]}${BRANCHES[b.day.branch]}합`); }
  if (CHUNG[a.day.branch] === b.day.branch) { score -= 3; clash = true; why.push(`일지 ${BRANCHES[a.day.branch]}${BRANCHES[b.day.branch]}충 — 부딪히기 쉬움`); }
  if (SAMHAP(a.year.branch, b.year.branch)) { score += 1; why.push(`띠 삼합(${ZODIAC[a.year.branch]}·${ZODIAC[b.year.branch]})`); }
  if (CHUNG[a.year.branch] === b.year.branch) { score -= 1; why.push(`띠 충(${ZODIAC[a.year.branch]}·${ZODIAC[b.year.branch]})`); }
  return { score, why, clash };
}

/** 4명 사주 궁합 2:2 — 같은 팀 안의 상극·충을 피하고 궁합 점수 합이 가장 높은 편성(동점이면 핸디 균형) */
export function sajuTeams<T extends { id: string; name: string; handicap?: number; chart: SajuChart }>(ps: T[]) {
  if (ps.length !== 4) return null;
  const opts: [[T, T], [T, T]][] = [[[ps[0], ps[1]], [ps[2], ps[3]]], [[ps[0], ps[2]], [ps[1], ps[3]]], [[ps[0], ps[3]], [ps[1], ps[2]]]];
  const h = (t: T[]) => t.reduce((s, p) => s + (p.handicap ?? 0), 0);
  const scored = opts.map((t) => {
    const m = [sajuMatch(t[0][0].chart, t[0][1].chart), sajuMatch(t[1][0].chart, t[1][1].chart)];
    const clashes = m.filter((x) => x.clash).length;
    return { t, m, clashes, score: m[0].score + m[1].score, hd: Math.abs(h(t[0]) - h(t[1])) };
  });
  scored.sort((a, b) => a.clashes - b.clashes || b.score - a.score || a.hd - b.hd);
  const best = scored[0];
  return {
    teams: [best.t[0].map((p) => p.id), best.t[1].map((p) => p.id)] as [string[], string[]],
    why: best.t.map((t, i) => `${t[0].name}·${t[1].name}: ${best.m[i].why.join(', ')}`),
    clashFree: best.clashes === 0,
  };
}
