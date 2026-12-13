// 골프 게임 데이터베이스. 이름만 있는 게임과 실제 계산 엔진이 작동하는 게임을 구분한다.
// verification:
//  - 'sourced'      : 이번 조사에서 공개 출처로 규칙을 확인
//  - 'official'     : R&A/USGA 규칙서의 공식 경기 방식(조문 번호 기준, 원문 대조 권장)
//  - 'common'       : 해외에서 널리 통용되는 친목 게임(복수 출처 대조 필요)
//  - 'kr-unverified': 국내 통용 명칭이나 공개 출처로 계산식을 확인하지 못함 → 모임별 설정 우선
//  - 'original'     : GOLF MATE 자체 창작
import type { ComponentSlot, GameConfig, HoleInfo, PenaltyItem, Player, TeamCompare, TeamScheme } from './types';
import { pickHiddenHoles, slot } from './composer';

export type Verification = 'sourced' | 'official' | 'common' | 'kr-unverified' | 'original';
export interface Source { title: string; url: string; checkedOn: string }

export interface BuildCtx { players: Player[]; holes: HoleInfo[]; seed: string }
export interface Preset { slots: ComponentSlot[]; patch?: Partial<GameConfig> }

export interface GameDef {
  id: string;
  nameKo: string;
  nameEn: string;
  aliases?: string[];
  origin: string;
  category: '개인전' | '2:2 팀전' | '특수 게임' | '페널티' | '보너스' | '카드' | '자체 창작';
  players: string;
  teamMethod: string;
  winCondition: string;
  holeFormula: string;
  roundFormula: string;
  handicap: string;
  tie: string;
  bonusCompat: string;
  penaltyCompat: string;
  carry: string;
  maxChange: string;
  example: string;
  recommendedFor: string;
  fun: string;
  complexity: 1 | 2 | 3 | 4 | 5;
  skillGapFit: '좋음' | '보통' | '낮음';
  sources: Source[];
  verification: Verification;
  implementation: 'engine' | 'description';
  minPlayers: number;
  maxPlayers: number;
  build?: (ctx: BuildCtx) => Preset;
}

const D = '2026-12-09';
const SRC = {
  skins: { title: 'The Golf News Net — How to play a Skins game', url: 'https://thegolfnewsnet.com/ryan_ballengee/2026/03/13/golf-betting-games-how-to-play-skins-game-rules-format-45992/', checkedOn: D },
  skinsKr: { title: '매일신문 — 국내 내기골프 스킨스 선호(2012)', url: 'https://www.imaeil.com/page/view/2012071607540525957', checkedOn: D },
  vegas: { title: 'GOLF.com — Las Vegas: The golf game', url: 'https://golf.com/travel/las-vegas-golf-gambling-game/', checkedOn: D },
  golf13: { title: 'GOLF.com — The 13 best golf gambling games (원문 대조 필요)', url: 'https://golf.com/lifestyle/best-golf-gambling-games-how-to-play/', checkedOn: D },
  newPeoria: { title: '아주경제 — 시상식 때 필요한 신페리오 방식(2011)', url: 'https://www.ajunews.com/view/20111107000467', checkedOn: D },
  newPeoriaJp: { title: 'Honda Golf 칼럼 — 新ペリア方式', url: 'https://www.honda.co.jp/golf/column/20100610/', checkedOn: D },
  randa: { title: 'R&A Rules of Golf (한국어) — 규칙 3·21·22·23 (원문 대조 필요)', url: 'https://www.randa.org/ko-KR/rules/rules-of-golf-home', checkedOn: D },
  kga: { title: '대한골프협회 WHS 가이드북', url: 'https://www.kgagolf.or.kr/infor/infor_data/230324_WHS%EA%B0%80%EC%9D%B4%EB%93%9C%EB%B6%81.pdf', checkedOn: D },
};

const ids = (c: BuildCtx) => c.players.map((p) => p.id);
const holeNos = (c: BuildCtx) => c.holes.map((h) => h.number);
const chunk = (arr: number[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const POOL = (eventReserve = 40): Partial<GameConfig> => ({ poolFunding: 'contribute', eventReserve, startGold: 100 });

/** 실력차 균형 팀: 핸디캡 1위+4위 vs 2위+3위 */
function balancedA(c: BuildCtx): string[] {
  const s = c.players.slice().sort((a, b) => a.handicap - b.handicap);
  return [s[0].id, s[3].id];
}
function genderA(c: BuildCtx): string[] | undefined {
  const m = c.players.filter((p) => p.gender === 'M');
  return m.length === 2 ? m.map((p) => p.id) : undefined;
}

function team(id: string, label: string, scheme: TeamScheme, compare: TeamCompare, opts: { every?: number; basis?: 'gross' | 'net'; value?: number; fixedA?: (c: BuildCtx) => string[] | undefined; flip?: boolean } = {}) {
  return (c: BuildCtx): Preset => ({
    slots: [slot(id, label, {
      kind: 'teamMatch', team: { scheme, every: opts.every, fixedA: opts.fixedA?.(c) }, compare, value: opts.value ?? (compare === 'vegas' ? 1 : 3),
      mode: 'transfer', tie: compare === 'vegas' ? 'void' : 'carry', maxCarry: 3, vegasBirdieFlip: opts.flip, perHoleCap: compare === 'vegas' ? 20 : undefined,
      basis: opts.basis ?? 'gross',
    }, 'main')],
  });
}

export const OPPA33H: PenaltyItem[] = [
  { code: 'OB', value: 2, label: '오(OB)' },
  { code: 'BUNKER', value: 1, label: '빠(벙커)' },
  { code: 'THREE_PUTT', value: 1, label: '삼(3퍼트)' },
  { code: 'TRIPLE_PLUS', value: 2, label: '삼(트리플)' },
  { code: 'HAZARD', value: 2, label: '해(해저드)' },
];
export const G7: PenaltyItem[] = [
  ...OPPA33H.slice(0, 2),
  { code: 'TREE', value: 1, label: '나(나무)' },
  { code: 'CARTPATH', value: 1, label: '도(카트도로)' },
  ...OPPA33H.slice(2),
];
export const PENALTY_PRESETS: Record<string, { name: string; items: PenaltyItem[]; note?: string }> = {
  oppa33h: { name: '오빠삼삼해', items: OPPA33H },
  g7: { name: 'G7 (오빠나도삼삼해)', items: G7 },
  oppaGa: { name: '오빠가삼삼해', items: [...OPPA33H.slice(0, 2), { code: 'PRACTICE_SWING', value: 1, label: '가(연습스윙)' }, ...OPPA33H.slice(2)], note: '연습스윙 이벤트는 전원 동의한 친목 게임에서만' },
  oppaDo: { name: '오빠도삼삼해', items: [...OPPA33H.slice(0, 2), { code: 'CARTPATH', value: 1, label: '도(카트도로)' }, ...OPPA33H.slice(2)] },
  oppaEng: { name: '오빠나도삼삼해영', items: [...G7, { code: 'ENGLISH', value: 1, label: '영(영어 사용)' }], note: '발언 관련 이벤트는 전원 동의한 친목 게임에서만' },
  oppaIsang: { name: '오빠이상해', items: [OPPA33H[0], OPPA33H[1], { code: 'DOUBLE_BOGEY', value: 1, label: '이(더블보기)' }, { code: 'TRIPLE_PLUS', value: 2, label: '상(트리플 이상)' }, OPPA33H[4]] },
  oppaBossam: { name: '오빠보쌈해', items: [OPPA33H[0], OPPA33H[1], { code: 'BOGEY', value: 1, label: '보(보기)' }, OPPA33H[2], OPPA33H[4]] },
  yangpa: { name: '양파 페널티', items: [{ code: 'DOUBLE_PAR', value: 3, label: '양파(더블파)' }, { code: 'TRIPLE_PLUS', value: 1, label: '트리플 이상' }] },
  extended: { name: '한국식 확장 페널티', items: [
    { code: 'FOUR_PUTT', value: 2 }, { code: 'DOUBLE_PAR', value: 3 }, { code: 'WHIFF', value: 1 }, { code: 'MULLIGAN', value: 1 },
    { code: 'LOST_BALL', value: 2 }, { code: 'UNPLAYABLE', value: 1 }, { code: 'BUNKER_FAIL', value: 1 }, { code: 'BUNKER_TWICE', value: 1 },
    { code: 'FAT', value: 1 }, { code: 'TOP', value: 1 }, { code: 'GREEN_OVER', value: 1 }, { code: 'MISSION_FAIL', value: 1 }, { code: 'SLOW_PLAY', value: 1 },
  ] },
};

const penalty = (id: string, preset: keyof typeof PENALTY_PRESETS, target: 'all' | 'aboveStart' = 'all') => (_c: BuildCtx): Preset => ({
  slots: [slot(id, PENALTY_PRESETS[preset].name + (target === 'aboveStart' ? ' + OECD' : ''), {
    kind: 'penalty', preset, items: PENALTY_PRESETS[preset].items.map((i) => ({ ...i })), perHoleFirstOnly: false, countRepeats: false,
    mostSevereOnly: false, perHoleCap: 5, roundCap: 30, destination: 'pool', target: { type: target },
  })],
});

const base = {
  bonusCompat: '버디·이글·니어리스트 등 대부분', penaltyCompat: '오빠삼삼해·G7·OECD', maxChange: '홀당·라운드 차감 상한 설정 가능',
};

function g(d: Partial<GameDef> & Pick<GameDef, 'id' | 'nameKo' | 'nameEn' | 'category' | 'verification' | 'implementation'>): GameDef {
  return {
    origin: '국내', players: '4명', teamMethod: '개인', winCondition: '', holeFormula: '', roundFormula: '', handicap: '선택',
    tie: '설정', carry: '없음', example: '', recommendedFor: '', fun: '', complexity: 2, skillGapFit: '보통', sources: [],
    minPlayers: 2, maxPlayers: 4, ...base, ...d,
  } as GameDef;
}

export const GAMES: GameDef[] = [
  // ───────── A. 개인전 ─────────
  g({ id: 'skins', nameKo: '스킨스', nameEn: 'Skins', origin: '미국·국제 통용, 국내 선호', category: '개인전', verification: 'sourced', implementation: 'engine',
    winCondition: '홀 최저타 단독 1명이 스킨 획득', holeFormula: '단독 최저타 → 다른 참가자 각 홀값 이동', roundFormula: '홀별 합계', tie: '동점 시 다음 홀 이월(기본)',
    carry: '이월(최대 3회)', example: '4번 홀 A 4타, 나머지 5타 → A +15G(5G×3명)', recommendedFor: '모든 모임', fun: '이월로 큰 홀이 생김', complexity: 1, skillGapFit: '보통',
    sources: [SRC.skins, SRC.skinsKr], minPlayers: 2,
    build: () => ({ slots: [slot('skins', '스킨스', { kind: 'skins', mode: 'perOpponent', holeValue: 5, tie: 'carry', maxCarry: 3, lastHole: 'split', basis: 'gross' }, 'main')] }) }),
  g({ id: 'skins_pool', nameKo: '공동 GOLD 풀 스킨스 (프리셋 A 한국 클래식)', nameEn: 'Pooled Skins', aliases: ['한국 클래식 스킨스'], category: '개인전', verification: 'sourced', implementation: 'engine',
    winCondition: '홀 단독 승자가 공동 풀에서 홀 시상', holeFormula: '홀값 20G(+이월) → 승자', roundFormula: '18×20=360G + 이벤트 40G', tie: '이월, 마지막 홀 동점자 공동 시상',
    carry: '이월', example: '4명×100G=400G, 3번 홀 동점 → 4번 홀 40G', recommendedFor: '친구·동호회', fun: '풀 잔액이 줄어드는 긴장감', complexity: 1, sources: [SRC.skins, SRC.skinsKr],
    build: () => ({ patch: POOL(40), slots: [
      slot('skins_pool', '공동 풀 스킨스', { kind: 'skins', mode: 'pool', holeValue: 20, tie: 'carry', lastHole: 'split', basis: 'gross' }, 'main'),
      slot('nearest', '니어리스트(이벤트 풀)', { kind: 'bonus', items: [{ code: 'NEAREST', value: 10 }], source: 'eventPool' }),
    ] }) }),
  g({ id: 'skins_points', nameKo: '개별 포인트 스킨스', nameEn: 'Individual-point Skins', category: '개인전', verification: 'sourced', implementation: 'engine',
    winCondition: '홀 단독 승자', holeFormula: '패자 각자 → 승자 홀값', roundFormula: '합계', tie: '이월', carry: '이월', complexity: 1, sources: [SRC.skins],
    build: () => ({ slots: [slot('skins_points', '개별 포인트 스킨스', { kind: 'skins', mode: 'perOpponent', holeValue: 3, tie: 'carry', lastHole: 'split', basis: 'gross' }, 'main')] }) }),
  g({ id: 'skins_hc', nameKo: '핸디캡 스킨스', nameEn: 'Net Skins', category: '개인전', verification: 'sourced', implementation: 'engine', handicap: '홀 SI에 따라 타수 차감(네트)',
    winCondition: '홀 네트 최저 단독', holeFormula: '네트 = 게임타수 − 받는 타수', roundFormula: '합계', tie: '이월', skillGapFit: '좋음', complexity: 2, sources: [SRC.skins],
    build: () => ({ slots: [slot('skins_hc', '핸디캡 스킨스', { kind: 'skins', mode: 'perOpponent', holeValue: 5, tie: 'carry', maxCarry: 3, lastHole: 'split', basis: 'net' }, 'main')] }) }),
  g({ id: 'stroke', nameKo: '스트로크 플레이', nameEn: 'Stroke Play', origin: '공식 경기 방식', category: '개인전', verification: 'official', implementation: 'engine',
    winCondition: '18홀 총타수 최소', holeFormula: '—', roundFormula: '총타수 순위 1·2·3위 시상(30/20/10G 발행)', tie: '공동 순위 시상 분할', complexity: 1, skillGapFit: '낮음', sources: [SRC.randa],
    build: (c) => ({ slots: [slot('stroke', '스트로크 플레이', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'strokes', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'tadang', nameKo: '타당 게임', nameEn: 'Per-stroke game', aliases: ['타당'], category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    winCondition: '총타수 차이', holeFormula: '—', roundFormula: '두 사람씩 총타수 차 × 타당 GOLD', tie: '0', example: 'A 85, B 90 → B→A 5G(타당 1G)', complexity: 1, skillGapFit: '낮음',
    build: () => ({ slots: [slot('tadang', '타당 게임', { kind: 'strokeDiff', unit: 1, scope: 'round', basis: 'gross' }, 'main')] }) }),
  g({ id: 'tadang_hole', nameKo: '홀별 타당', nameEn: 'Per-hole stroke difference', category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    roundFormula: '홀마다 두 사람씩 타수 차 × 1G(홀당 최대 3타)', complexity: 2, skillGapFit: '낮음',
    build: () => ({ slots: [slot('tadang_hole', '홀별 타당', { kind: 'strokeDiff', unit: 1, scope: 'hole', perHoleCap: 3, basis: 'gross' }, 'main')] }) }),
  g({ id: 'scratch', nameKo: '스크라치(개인)', nameEn: 'Scratch (no handicap)', category: '개인전', verification: 'kr-unverified', implementation: 'engine', handicap: '미적용',
    roundFormula: '핸디캡 없이 총타수 순위', complexity: 1, skillGapFit: '낮음',
    build: (c) => ({ slots: [slot('scratch', '스크라치 개인', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'strokes', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'hc_stroke', nameKo: '핸디캡 스트로크', nameEn: 'Net Stroke Play', category: '개인전', verification: 'official', implementation: 'engine', handicap: '게임 핸디캡 적용',
    roundFormula: '네트 총타 순위', skillGapFit: '좋음', sources: [SRC.randa, SRC.kga],
    build: (c) => ({ slots: [slot('hc_stroke', '핸디캡 스트로크', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'net', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'fbt', nameKo: '전반·후반·전체 승부', nameEn: 'Front/Back/Total', category: '개인전', verification: 'common', implementation: 'engine',
    roundFormula: '전반·후반·전체 각 1·2위 시상', complexity: 2, sources: [SRC.golf13],
    build: (c) => { const h = holeNos(c); return { slots: [slot('fbt', '전반·후반·전체', { kind: 'segmentRank', segments: [h.slice(0, 9), h.slice(9), h], metric: 'strokes', payout: [20, 10], tie: 'split', source: 'issue' }, 'main')] }; } }),
  g({ id: 'match', nameKo: '홀 매치플레이', nameEn: 'Match Play', origin: '공식 경기 방식', category: '개인전', verification: 'official', implementation: 'engine',
    holeFormula: '두 사람씩 홀 승리 시 2G', roundFormula: '합계', complexity: 2, sources: [SRC.randa],
    build: () => ({ slots: [slot('match', '홀 매치플레이', { kind: 'matchPlay', value: 2, basis: 'gross' }, 'main')] }) }),
  g({ id: 'wta', nameKo: '승자독식 포인트 게임', nameEn: 'Winner takes all', category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: '홀 단독 승자가 20G, 동점 시 미배분(종료 시 잔여 균등)', complexity: 1,
    build: () => ({ patch: POOL(40), slots: [slot('wta', '승자독식', { kind: 'skins', mode: 'pool', holeValue: 20, tie: 'void', lastHole: 'returnPool', basis: 'gross' }, 'main')] }) }),
  g({ id: 'rank_points', nameKo: '순위별 차등 포인트 게임', nameEn: 'Rank points per hole', category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: '매 홀 1위 10G·2위 6G·3위 4G(동점 분할)', roundFormula: '18×20=360G', complexity: 2, skillGapFit: '좋음',
    build: (c) => ({ patch: POOL(40), slots: [slot('rank_points', '순위별 차등', { kind: 'segmentRank', segments: holeNos(c).map((h) => [h]), metric: 'strokes', payout: [10, 6, 4], tie: 'split', source: 'pool' }, 'main')] }) }),
  g({ id: '369', nameKo: '369 게임 (프리셋 B)', nameEn: '3-6-9 segments', category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: '3홀 구간 합산', roundFormula: '6구간 × (30/20/10G) = 360G + 이벤트 40G', tie: '공동 순위 분할', complexity: 2, skillGapFit: '보통',
    build: (c) => ({ patch: POOL(40), slots: [slot('369', '369 구간전', { kind: 'segmentRank', segments: chunk(holeNos(c), 3), metric: 'strokes', payout: [30, 20, 10], tie: 'split', source: 'pool' }, 'main')] }) }),
  g({ id: 'honest', nameKo: '어니스트 존', nameEn: 'Honest John', aliases: ['예상 스코어 챌린지'], origin: '해외 통용', category: '개인전', verification: 'common', implementation: 'engine',
    winCondition: '예상 스코어와 실제 스코어 오차 최소', roundFormula: '오차 순위 30/20/10G, 정확 일치 +10G', complexity: 1, skillGapFit: '좋음', sources: [SRC.golf13],
    build: () => ({ slots: [slot('honest', '어니스트 존', { kind: 'honestJohn', payout: [30, 20, 10], source: 'issue', betterWeight: 1, worseWeight: 1, exactBonus: 10 })] }) }),
  g({ id: 'strike3', nameKo: '스트라이크 3', nameEn: 'Strike 3', category: '개인전', verification: 'kr-unverified', implementation: 'description',
    winCondition: '공개 출처 미확인 — 모임 규칙을 입력해 사용자 정의 게임으로 등록하세요' }),
  g({ id: 'bounce', nameKo: '바운스 백', nameEn: 'Bounce Back', category: '보너스', verification: 'common', implementation: 'engine',
    holeFormula: '보기 이상 다음 홀에 버디 이상 → +5G', complexity: 1, skillGapFit: '좋음',
    build: () => ({ slots: [slot('bounce', '바운스 백', { kind: 'bonus', items: [{ code: 'BOUNCE_BACK', value: 5 }], source: 'issue' })] }) }),
  g({ id: 'stableford', nameKo: '스테이블포드', nameEn: 'Stableford', origin: '공식 경기 방식(R&A 규칙 21.1)', category: '개인전', verification: 'official', implementation: 'engine',
    holeFormula: '네트 기준 더블보기 이상0·보기1·파2·버디3·이글4', roundFormula: '포인트 순위 30/20/10G', skillGapFit: '좋음', sources: [SRC.randa],
    build: (c) => ({ slots: [slot('stableford', '스테이블포드', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'stableford', basis: 'net', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'mod_stableford', nameKo: '수정 스테이블포드', nameEn: 'Modified Stableford', category: '개인전', verification: 'common', implementation: 'engine',
    holeFormula: '알바8·이글5·버디2·파0·보기−1·더블 이상−3', roundFormula: '포인트 순위', sources: [SRC.golf13],
    build: (c) => ({ slots: [slot('mod_stableford', '수정 스테이블포드', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'modStableford', basis: 'gross', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'peoria', nameKo: '페리오', nameEn: 'Peoria', origin: '일본·국내 시상식', category: '개인전', verification: 'sourced', implementation: 'engine', handicap: '숨김 6홀×3 − 파 × 0.8',
    roundFormula: '네트 = 총타 − HC', skillGapFit: '좋음', complexity: 2, sources: [SRC.newPeoriaJp],
    build: (c) => ({ slots: [slot('peoria', '페리오', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'peoria', hiddenHoles: pickHiddenHoles(c.holes, c.seed, 'peoria'), peoriaCap: 36, payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'new_peoria', nameKo: '신페리오', nameEn: 'New Peoria (Double Peoria)', origin: '일본·국내 시상식', category: '개인전', verification: 'sourced', implementation: 'engine',
    handicap: 'HC = (숨김 12홀 합×1.5 − 코스 파)×0.8 = 1.2×(합−48), 상한 설정(기본 36, 대회에 따라 24 등)', roundFormula: '네트 순위',
    example: '92타, 숨김홀 60 → HC 14.4, 네트 77.6', skillGapFit: '좋음', complexity: 2, sources: [SRC.newPeoria, SRC.newPeoriaJp],
    build: (c) => ({ slots: [slot('new_peoria', '신페리오', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'newPeoria', hiddenHoles: pickHiddenHoles(c.holes, c.seed, 'newPeoria'), peoriaCap: 36, payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'most_par', nameKo: '최다 파 게임', nameEn: 'Most Pars', category: '개인전', verification: 'kr-unverified', implementation: 'engine', roundFormula: '파 개수 순위 20/10G', skillGapFit: '보통',
    build: (c) => ({ slots: [slot('most_par', '최다 파', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'pars', payout: [20, 10], tie: 'split', source: 'issue' })] }) }),
  g({ id: 'most_birdie', nameKo: '최다 버디 게임', nameEn: 'Most Birdies', category: '개인전', verification: 'kr-unverified', implementation: 'engine', roundFormula: '버디 개수 순위 20/10G',
    build: (c) => ({ slots: [slot('most_birdie', '최다 버디', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'birdies', payout: [20, 10], tie: 'split', source: 'issue' })] }) }),
  g({ id: 'least_putt', nameKo: '최소 퍼트 게임', nameEn: 'Fewest Putts', category: '개인전', verification: 'kr-unverified', implementation: 'engine', roundFormula: '총 퍼트 순위 20/10G(퍼트 입력 필수)',
    build: (c) => ({ slots: [slot('least_putt', '최소 퍼트', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'putts', payout: [20, 10], tie: 'split', source: 'issue' })] }) }),
  g({ id: 'no_bogey', nameKo: '노보기 챌린지', nameEn: 'No-bogey challenge', category: '개인전', verification: 'kr-unverified', implementation: 'engine', roundFormula: '전반·후반 각 노보기 달성 시 +15G',
    build: (c) => { const h = holeNos(c); return { slots: [slot('no_bogey', '노보기 챌린지', { kind: 'segmentRank', segments: [h.slice(0, 9), h.slice(9)], metric: 'noBogey', payout: [15], tie: 'split', source: 'issue' })] }; } }),
  g({ id: 'target', nameKo: '18홀 목표 스코어 달성 게임', nameEn: 'Target score', category: '개인전', verification: 'kr-unverified', implementation: 'engine',
    roundFormula: '각자 목표(최근 평균−2 또는 72+HC) 이하 달성 시 +20G', skillGapFit: '좋음',
    build: (c) => {
      const targets: Record<string, number> = {};
      c.players.forEach((p) => (targets[p.id] = p.recentScores?.length ? Math.round(avg(p.recentScores) - 2) : 72 + Math.round(p.handicap)));
      return { slots: [slot('target', '목표 스코어 달성', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'targetHit', targets, payout: [20], tie: 'split', source: 'issue' })] };
    } }),

  // ───────── B. 2:2 팀전 ─────────
  g({ id: 'team_scratch', nameKo: '고정팀 스크라치', nameEn: 'Fixed-team Best & Worst', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', players: '4명', minPlayers: 4,
    teamMethod: '18홀 고정', holeFormula: '베스트끼리·워스트끼리 각 1점, 점당 3G', tie: '무승부 이월(최대 3)', complexity: 2,
    build: team('team_scratch', '고정팀 스크라치', 'fixed', 'bestWorst') }),
  g({ id: 'team_hc', nameKo: '고정팀 핸디캡', nameEn: 'Fixed-team Net', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, handicap: '네트', skillGapFit: '좋음',
    build: team('team_hc', '고정팀 핸디캡', 'fixed', 'bestWorst', { basis: 'net' }) }),
  g({ id: 'couples', nameKo: '부부팀 대 부부팀', nameEn: 'Couples', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, teamMethod: '부부 고정(설정에서 선택)',
    holeFormula: '두 사람 합산 비교', build: team('couples', '부부팀 대결', 'fixed', 'sum') }),
  g({ id: 'mixed', nameKo: '혼성팀 대 혼성팀', nameEn: 'Mixed teams', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, teamMethod: '남녀 1명씩(성별은 동의 시에만 사용)',
    build: team('mixed', '혼성팀 대결', 'fixed', 'bestWorst', { fixedA: (c) => { const m = c.players.filter((p) => p.gender === 'M'); const f = c.players.filter((p) => p.gender === 'F'); return m.length === 2 && f.length === 2 ? [m[0].id, f[0].id] : undefined; } }) }),
  g({ id: 'mvw', nameKo: '남성팀 대 여성팀', nameEn: 'Men vs Women', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, handicap: '티잉구역·실제 스코어 기반 핸디캡 권장',
    build: team('mvw', '남성팀 대 여성팀', 'fixed', 'bestWorst', { basis: 'net', fixedA: genderA }) }),
  g({ id: 'pro_am', nameKo: '고수와 초보 혼합팀', nameEn: 'Balanced teams', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, teamMethod: '핸디캡 1·4위 vs 2·3위', skillGapFit: '좋음',
    build: team('pro_am', '고수·초보 혼합팀', 'fixed', 'bestWorst', { fixedA: balancedA }) }),
  g({ id: 'team_sum', nameKo: '두 사람의 타수 합산', nameEn: 'Aggregate', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('team_sum', '팀 합산', 'fixed', 'sum') }),
  g({ id: 'best_ball', nameKo: '팀 베스트볼', nameEn: 'Best Ball', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('best_ball', '팀 베스트볼', 'fixed', 'best') }),
  g({ id: 'worst_ball', nameKo: '팀 워스트볼', nameEn: 'Worst Ball', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('worst_ball', '팀 워스트볼', 'fixed', 'worst') }),
  g({ id: 'best_worst', nameKo: '베스트볼+워스트볼 동시 비교', nameEn: 'Best & Worst', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('best_worst', '베스트+워스트', 'fixed', 'bestWorst') }),
  g({ id: 'fourball', nameKo: '포볼', nameEn: 'Four-Ball', origin: '공식 경기 방식(R&A 규칙 23)', category: '2:2 팀전', verification: 'official', implementation: 'engine', minPlayers: 4,
    holeFormula: '팀원 중 더 좋은 스코어로 홀 매치', sources: [SRC.randa], build: team('fourball', '포볼', 'fixed', 'best') }),
  g({ id: 'foursomes', nameKo: '포섬', nameEn: 'Foursomes', origin: '공식 경기 방식(R&A 규칙 22)', category: '2:2 팀전', verification: 'official', implementation: 'description', minPlayers: 4,
    holeFormula: '한 팀이 공 하나를 번갈아 침 — 팀 단일 스코어 입력 UI는 다음 단계에서 구현', sources: [SRC.randa] }),
  g({ id: 'scramble', nameKo: '스크램블', nameEn: 'Scramble', category: '2:2 팀전', verification: 'common', implementation: 'description', minPlayers: 4, holeFormula: '팀 단일 스코어 — 다음 단계에서 구현' }),
  g({ id: 'alt_shot', nameKo: '얼터네이트 샷', nameEn: 'Alternate Shot', category: '2:2 팀전', verification: 'official', implementation: 'description', minPlayers: 4, holeFormula: '포섬과 동일 계열 — 다음 단계에서 구현', sources: [SRC.randa] }),
  g({ id: 'team_match', nameKo: '팀 홀매치', nameEn: 'Team Match', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('team_match', '팀 홀매치', 'fixed', 'best', { value: 5 }) }),
  g({ id: 'team_skins', nameKo: '팀 스킨스 (프리셋 C)', nameEn: 'Team Skins', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4,
    holeFormula: '팀 베스트볼 승리 팀이 풀에서 20G(기여도 60:40)', carry: '이월',
    build: () => ({ patch: POOL(40), slots: [slot('team_skins', '팀 스킨스', { kind: 'skins', mode: 'pool', holeValue: 20, tie: 'carry', lastHole: 'split', basis: 'gross',
      team: { scheme: 'fixed', compare: 'best', split: 'contribution', contributionShare: 0.6 } }, 'main')] }) }),
  g({ id: 'vegas_kr', nameKo: '한국식 라스베이거스', nameEn: 'Korean Las Vegas', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4,
    teamMethod: '매 홀 뽑기(무작위, 시드 기록)', holeFormula: '두 사람 합산 비교, 점당 3G', example: '모임마다 계산식이 달라 해외식과 별도 ID로 관리',
    build: team('vegas_kr', '한국식 라스베이거스', 'draw', 'sum') }),
  g({ id: 'vegas', nameKo: '해외식 라스베이거스(숫자 조합)', nameEn: 'Las Vegas', origin: '미국', category: '2:2 팀전', verification: 'sourced', implementation: 'engine', minPlayers: 4,
    holeFormula: '두 타수를 작은 수부터 붙여 두 자리 수(4·5→45), 차이×1G, 버디 시 상대 숫자 뒤집기(옵션)', example: '45 vs 56 → 11G', complexity: 3, skillGapFit: '낮음',
    sources: [SRC.vegas], build: team('vegas', '라스베이거스', 'fixed', 'vegas', { flip: true }) }),
  g({ id: 'vegas_new', nameKo: '신라스베이거스', nameEn: 'New Vegas (rank-paired)', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4,
    teamMethod: '직전 홀 1·4위 vs 2·3위', holeFormula: '베스트·워스트 비교', skillGapFit: '좋음',
    build: team('vegas_new', '신라스베이거스', 'prevHole14', 'bestWorst') }),
  g({ id: 'ppopgi', nameKo: '뽑기', nameEn: 'Random draw each hole', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4, teamMethod: '매 홀 무작위(시드 기록, 조작 불가)',
    build: team('ppopgi', '뽑기', 'draw', 'bestWorst') }),
  g({ id: 'joker', nameKo: '조커 뽑기', nameEn: 'Joker draw', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'description', minPlayers: 4,
    winCondition: '공개 출처로 계산식 미확인 — 모임 규칙 확인 후 게임 제작소에서 정의' }),
  g({ id: 'jwatan', nameKo: '좌탄우탄', nameEn: 'Left/Right tee shot teams', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4,
    teamMethod: '티샷 방향에 따라 홀마다 수동 편성(입력 화면에서 팀 지정)', build: team('jwatan', '좌탄우탄', 'manual', 'bestWorst') }),
  g({ id: 'longijjal', nameKo: '롱기짤', nameEn: 'Longest+Shortest teams', category: '2:2 팀전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4,
    teamMethod: '티샷 최장+최단 vs 중간 2명(입력 화면에서 팀 지정)', build: team('longijjal', '롱기짤', 'manual', 'bestWorst') }),
  g({ id: 'rot3', nameKo: '3홀 파트너 교체 (프리셋 D)', nameEn: 'Rotate every 3', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4,
    teamMethod: 'AB-CD → AC-BD → AD-BC 반복, 각 파트너와 2번씩', roundFormula: '6개 미니 매치 + 개인 누적 순위', skillGapFit: '좋음', build: team('rot3', '3홀 파트너 교체', 'rotate', 'bestWorst', { every: 3 }) }),
  g({ id: 'rot6', nameKo: '6홀 파트너 교체', nameEn: 'Sixes / Round Robin', aliases: ['식스식스식스', '라운드 로빈'], category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4,
    teamMethod: '6홀마다 3조합 1번씩', sources: [SRC.golf13], build: team('rot6', '6홀 파트너 교체', 'rotate', 'bestWorst', { every: 6 }) }),
  g({ id: 'rot9', nameKo: '9홀 파트너 교체', nameEn: 'Rotate at the turn', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('rot9', '9홀 파트너 교체', 'frontBack', 'bestWorst') }),
  g({ id: 'rot1', nameKo: '매 홀 파트너 교체', nameEn: 'Rotate every hole', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4, build: team('rot1', '매 홀 교체', 'rotate', 'bestWorst', { every: 1 }) }),

  // ───────── C. 특수 게임 ─────────
  g({ id: 'hussein13', nameKo: '후세인 1:3', nameEn: '1 vs 3 rotating', category: '특수 게임', verification: 'kr-unverified', implementation: 'engine', minPlayers: 4,
    teamMethod: '매 홀 1명이 주인공(순번)', holeFormula: '주인공이 3명과 각각 1:1 비교, 건당 2G', complexity: 2,
    build: () => ({ slots: [slot('hussein13', '후세인 1:3', { kind: 'lone', compare: 'vsEach', value: 2, loneMultiplier: 1, basis: 'gross' }, 'main')] }) }),
  g({ id: 'hussein12', nameKo: '후세인 1:2', nameEn: '1 vs 2 rotating', category: '특수 게임', verification: 'kr-unverified', implementation: 'engine', players: '3명', minPlayers: 3, maxPlayers: 3,
    build: () => ({ slots: [slot('hussein12', '후세인 1:2', { kind: 'lone', compare: 'vsEach', value: 2, loneMultiplier: 1, basis: 'gross' }, 'main')] }) }),
  g({ id: 'lone_army', nameKo: '독립군 대 연합군', nameEn: 'Lone vs Field', category: '특수 게임', verification: 'kr-unverified', implementation: 'engine', minPlayers: 3,
    holeFormula: '독립군(순번) vs 연합군 최고 스코어, 이기면 3명에게 각 2G×2배', complexity: 2,
    build: () => ({ slots: [slot('lone_army', '독립군 대 연합군', { kind: 'lone', compare: 'vsBest', value: 2, loneMultiplier: 2, basis: 'gross' }, 'main')] }) }),
  g({ id: 'wolf', nameKo: '울프', nameEn: 'Wolf', origin: '미국', category: '특수 게임', verification: 'common', implementation: 'engine', minPlayers: 4, maxPlayers: 4,
    teamMethod: '울프(순번)가 파트너 선택 또는 론 울프', holeFormula: '팀 베스트볼 / 론 울프는 2배', complexity: 3, sources: [SRC.golf13],
    build: () => ({ slots: [slot('wolf', '울프', { kind: 'lone', compare: 'vsBest', value: 2, loneMultiplier: 2, wolf: true, basis: 'gross' }, 'main')] }) }),
  g({ id: 'jopok', nameKo: '조폭 스킨스', nameEn: '—', category: '특수 게임', verification: 'kr-unverified', implementation: 'description', winCondition: '공개 출처로 계산식 미확인 — 모임 규칙 입력 필요' }),
  g({ id: 'retake_skins', nameKo: '포인트 탈환 스킨스', nameEn: '—', category: '특수 게임', verification: 'kr-unverified', implementation: 'description', winCondition: '공개 출처로 계산식 미확인 — 모임 규칙 입력 필요' }),
  g({ id: 'oecd', nameKo: 'OECD', nameEn: 'Conditional penalties', category: '페널티', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: '오빠삼삼해 페널티를 본전 초과자(획득자)에게만 적용', example: '조건은 모임마다 다름 → 전원/본전 초과/+N 이상/1위/상위 2명/구간 지정', complexity: 2,
    build: penalty('oecd', 'oppa33h', 'aboveStart') }),
  g({ id: 'oppa33h', nameKo: '오빠삼삼해', nameEn: 'OB/Bunker/3-putt/Triple/Hazard', category: '페널티', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: '오(OB)2·빠(벙커)1·삼(3퍼트)1·삼(트리플)2·해(해저드)2, 홀당 5G·라운드 30G 상한', complexity: 1, build: penalty('oppa33h', 'oppa33h') }),
  g({ id: 'g7', nameKo: 'G7 (오빠나도삼삼해)', nameEn: 'G7', category: '페널티', verification: 'kr-unverified', implementation: 'engine', holeFormula: '오빠삼삼해 + 나(나무) + 도(카트도로)', build: penalty('g7', 'g7') }),
  g({ id: 'cards5', nameKo: '5장의 카드', nameEn: 'Five cards (hot potato)', category: '카드', verification: 'kr-unverified', implementation: 'engine',
    holeFormula: 'OB·벙커·3퍼트·트리플·해저드 카드: 발생자에게 이동, 버디 시 1장 반납', roundFormula: '종료 시 보유 카드당 5G 차감', complexity: 2,
    build: () => ({ slots: [slot('cards5', '5장의 카드', { kind: 'cards', cards: ['OB', 'BUNKER', 'THREE_PUTT', 'TRIPLE_PLUS', 'HAZARD'], valueEach: 5, birdieRemoves: true, missionRemoves: true, resetAtTurn: false, destination: 'pool' })] }) }),
  g({ id: 'snake', nameKo: '스네이크', nameEn: 'Snake', origin: '미국', category: '카드', verification: 'common', implementation: 'engine',
    holeFormula: '3퍼트 시 스네이크가 이동, 3퍼트마다 값 +1G', roundFormula: '최종 보유자 차감(기본 3G + 1G×(3퍼트−1))', sources: [SRC.golf13],
    build: () => ({ slots: [slot('snake', '스네이크', { kind: 'snake', base: 3, increment: 1, destination: 'pool' })] }) }),
  g({ id: 'rabbit', nameKo: '래빗', nameEn: 'Rabbit', origin: '미국', category: '특수 게임', verification: 'common', implementation: 'engine',
    holeFormula: '단독 승자가 래빗 포획, 다른 사람이 단독 승하면 풀려남', roundFormula: '9·18홀 보유자에게 각자 5G', sources: [SRC.golf13],
    build: () => ({ slots: [slot('rabbit', '래빗', { kind: 'rabbit', value: 5, basis: 'gross' })] }) }),
  g({ id: 'bbb', nameKo: '빙고뱅고봉고', nameEn: 'Bingo Bango Bongo', origin: '미국', category: '특수 게임', verification: 'common', implementation: 'engine',
    holeFormula: '빙고(첫 온그린)·뱅고(모두 온 후 최근접)·봉고(첫 홀아웃) 각 1점, 다른 참가자 각자에게 1G', sources: [SRC.golf13], skillGapFit: '좋음',
    build: () => ({ slots: [slot('bbb', '빙고뱅고봉고', { kind: 'bonus', items: [{ code: 'BINGO', value: 1 }, { code: 'BANGO', value: 1 }, { code: 'BONGO', value: 1 }], source: 'fromEach' }, 'main')] }) }),
  g({ id: 'nearest', nameKo: '니어리스트', nameEn: 'Closest to the Pin', category: '보너스', verification: 'common', implementation: 'engine', holeFormula: '지정 파3 수동 판정 +10G(동반자 확인)',
    build: () => ({ slots: [slot('nearest', '니어리스트', { kind: 'bonus', items: [{ code: 'NEAREST', value: 10 }], source: 'issue' })] }) }),
  g({ id: 'longest', nameKo: '롱기스트', nameEn: 'Longest Drive', category: '보너스', verification: 'common', implementation: 'engine', holeFormula: '페어웨이 안착 조건 수동 판정 +10G',
    build: () => ({ slots: [slot('longest', '롱기스트', { kind: 'bonus', items: [{ code: 'LONGEST', value: 10 }], source: 'issue' })] }) }),
  g({ id: 'straight', nameKo: '스트레이트 드라이브', nameEn: 'Straightest Drive', category: '보너스', verification: 'common', implementation: 'engine', holeFormula: '수동 판정 +5G',
    build: () => ({ slots: [slot('straight', '스트레이트', { kind: 'bonus', items: [{ code: 'STRAIGHT', value: 5 }], source: 'issue' })] }) }),
  g({ id: 'nassau', nameKo: '나소', nameEn: 'Nassau', origin: '미국', category: '특수 게임', verification: 'common', implementation: 'engine',
    holeFormula: '두 사람씩 매치플레이', roundFormula: '전반·후반·전체 매치 각 5G', sources: [SRC.golf13], complexity: 2,
    build: () => ({ slots: [slot('nassau', '나소', { kind: 'matchPlay', value: 0, nassau: { front: 5, back: 5, total: 5 }, basis: 'gross' }, 'main')] }) }),
  g({ id: 'round_robin', nameKo: '라운드 로빈', nameEn: 'Round Robin', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4,
    teamMethod: '6홀마다 파트너 교체(3조합)', sources: [SRC.golf13], build: team('round_robin', '라운드 로빈', 'rotate', 'best', { every: 6 }) }),
  g({ id: 'sixes', nameKo: '식스식스식스', nameEn: 'Sixes (6-6-6)', category: '2:2 팀전', verification: 'common', implementation: 'engine', minPlayers: 4,
    teamMethod: '6홀마다 교체', build: team('sixes', '식스식스식스', 'rotate', 'bestWorst', { every: 6 }) }),
  g({ id: 'chicago', nameKo: '시카고 포인트', nameEn: 'Chicago (Quota)', origin: '미국', category: '특수 게임', verification: 'common', implementation: 'engine',
    holeFormula: '보기1·파2·버디4·이글8', roundFormula: '포인트 − 쿼터(39 − 핸디캡) 순위', skillGapFit: '좋음', sources: [SRC.golf13],
    build: (c) => ({ slots: [slot('chicago', '시카고', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'chicago', payout: [30, 20, 10], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'quarter', nameKo: '쿼터 게임', nameEn: 'Quarters', category: '특수 게임', verification: 'kr-unverified', implementation: 'description', winCondition: '계산식 출처 미확인 — 시카고(쿼터) 게임과 동일한지 모임 확인 필요' }),
  g({ id: 'bisque', nameKo: '비스큐', nameEn: 'Bisque', origin: '영국(매치플레이 핸디캡)', category: '특수 게임', verification: 'common', implementation: 'description',
    winCondition: '받은 핸디캡 타수를 원하는 홀에서 선언해 사용 — 홀별 선언 입력 UI는 다음 단계' }),

  // ───────── 자체 창작 (GOLF MATE ORIGINAL) ─────────
  g({ id: 'gm_golden_partner', nameKo: '황금 파트너', nameEn: 'Golden Partner', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine', minPlayers: 4,
    holeFormula: '3홀마다 파트너 교체 베스트+워스트 + 버디 보너스', skillGapFit: '좋음', fun: '모두와 한 번씩 같은 편',
    build: (c) => ({ slots: [...team('gm_golden_partner', '황금 파트너', 'rotate', 'bestWorst', { every: 3 })(c).slots, slot('birdie', '버디 보너스', { kind: 'bonus', items: [{ code: 'BIRDIE', value: 5 }, { code: 'EAGLE', value: 15 }], source: 'issue' })] }) }),
  g({ id: 'gm_couple_cup', nameKo: '부부 월드컵', nameEn: 'Couples World Cup', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine', minPlayers: 4,
    holeFormula: '전반 부부팀(설정), 후반 혼성 교체팀', build: team('gm_couple_cup', '부부 월드컵', 'frontBack', 'sum') }),
  g({ id: 'gm_100_revolt', nameKo: '백돌이의 반란', nameEn: 'Beginner Revolt', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '목표 스코어 달성 + 바운스 백 + 파 보너스, 0G 보호', skillGapFit: '좋음',
    build: (c) => ({ patch: { floor: 'zero', perHoleLossCap: 5 }, slots: [
      ...GAMES_BY_ID.target.build!(c).slots.map((s) => ({ ...s, role: 'main' as const })),
      slot('revolt_bonus', '위기탈출 보너스', { kind: 'bonus', items: [{ code: 'BOUNCE_BACK', value: 5 }, { code: 'PAR', value: 2 }, { code: 'SAND_SAVE', value: 3 }], source: 'issue' }),
    ] }) }),
  g({ id: 'gm_three_kingdoms', nameKo: '골프 삼국지', nameEn: 'Three Kingdoms', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine', minPlayers: 4,
    holeFormula: '6홀마다 새 팀(3조합 모두)', build: team('gm_three_kingdoms', '골프 삼국지', 'rotate', 'bestWorst', { every: 6, value: 4 }) }),
  g({ id: 'gm_birdie_miracle', nameKo: '버디의 기적', nameEn: 'Birdie Miracle', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    build: (c) => ({ slots: [
      slot('gm_birdie_miracle', '버디의 기적', { kind: 'segmentRank', segments: [holeNos(c)], metric: 'birdies', payout: [40, 20], tie: 'split', source: 'issue' }, 'main'),
      slot('birdie_bonus', '버디 보너스', { kind: 'bonus', items: [{ code: 'BIRDIE', value: 5 }, { code: 'BIRDIE_STREAK2', value: 10 }, { code: 'FIRST_BIRDIE', value: 5 }, { code: 'EAGLE', value: 20 }], source: 'issue' }),
    ] }) }),
  g({ id: 'gm_oppa_allstar', nameKo: '오빠삼삼해 올스타', nameEn: 'Penalty All-Star', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '스킨스 + 5장의 카드 + 오빠삼삼해(페널티 풀 → 최하위 위로 포인트)',
    build: (c) => ({ slots: [
      ...GAMES_BY_ID.skins.build!(c).slots,
      ...GAMES_BY_ID.cards5.build!(c).slots.map((s) => ({ ...s, comp: { ...s.comp, destination: 'penaltyPool' as const } })),
      ...penalty('oppa_allstar', 'oppa33h')(c).slots.map((s) => ({ ...s, comp: { ...s.comp, destination: 'penaltyPool' as const } })),
    ] }) }),
  g({ id: 'gm_last_champion', nameKo: '라스트 챔피언', nameEn: 'Last Champion', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '스킨스 + 마지막 3홀 독립 미니게임(40/20G)',
    build: (c) => ({ slots: [...GAMES_BY_ID.skins.build!(c).slots,
      slot('gm_last_champion', '라스트 챔피언(16~18홀)', { kind: 'segmentRank', segments: [holeNos(c).slice(-3)], metric: 'strokes', payout: [40, 20], tie: 'split', source: 'issue' })] }) }),
  g({ id: 'gm_prophet', nameKo: '골프 예언자', nameEn: 'Golf Prophet', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '어니스트 존 + 정확 일치 대박 보너스 + AI(최근 평균) 추천 예상치와 대결',
    build: () => ({ slots: [slot('gm_prophet', '골프 예언자', { kind: 'honestJohn', payout: [40, 20, 10], source: 'issue', betterWeight: 1, worseWeight: 1, exactBonus: 30 }, 'main')] }) }),
  g({ id: 'gm_partner_luck', nameKo: '파트너 복불복', nameEn: 'Partner Lottery', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine', minPlayers: 4,
    holeFormula: '홀아웃 후 다음 홀 팀 무작위(시드 기록)', build: team('gm_partner_luck', '파트너 복불복', 'draw', 'bestWorst') }),
  g({ id: 'gm_boss_fun', nameKo: '사장님 명랑골프', nameEn: 'Easygoing Boss', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine', skillGapFit: '좋음',
    holeFormula: '핸디캡 스킨스(동점 공동 시상) + 바운스 백, 0G 보호·홀당 3G 상한',
    build: () => ({ patch: { floor: 'zero', perHoleLossCap: 3, roundLossCap: 30 }, slots: [
      slot('gm_boss_fun', '명랑 스킨스', { kind: 'skins', mode: 'perOpponent', holeValue: 2, tie: 'split', lastHole: 'split', basis: 'net' }, 'main'),
      slot('bounce', '바운스 백', { kind: 'bonus', items: [{ code: 'BOUNCE_BACK', value: 5 }, { code: 'PAR', value: 1 }], source: 'issue' }),
    ] }) }),
  g({ id: 'gm_revenge9', nameKo: '리벤지 9', nameEn: 'Revenge Nine', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '스킨스 + 후반 9홀 네트 스테이블포드 미니게임',
    build: (c) => ({ slots: [...GAMES_BY_ID.skins.build!(c).slots,
      slot('gm_revenge9', '리벤지 9(후반)', { kind: 'segmentRank', segments: [holeNos(c).slice(9)], metric: 'stableford', basis: 'net', payout: [40, 20, 10], tie: 'split', source: 'issue' })] }) }),
  // ───────── 2026-12 추가: 해외·국내 통용 내기 (기존 계산 엔진 조합) ─────────
  g({ id: 'nines', nameKo: '나인스(5-3-1)', nameEn: 'Nines', aliases: ['5-3-1', '나인 포인트'], origin: '미국 3인 내기', category: '개인전', verification: 'common', implementation: 'engine', minPlayers: 3, maxPlayers: 3, players: '3명',
    winCondition: '매 홀 9점을 순위대로 5·3·1점 배분', holeFormula: '홀 1위 5G·2위 3G·3위 1G(동타는 나눠 갖기)', roundFormula: '18홀 합계', tie: '해당 순위 점수 분할',
    example: 'A 4타·B 5타·C 6타 → A 5G, B 3G, C 1G', recommendedFor: '3명 라운딩', fun: '꼴찌도 1점은 받아 끝까지 긴장', complexity: 2, skillGapFit: '보통', sources: [SRC.golf13],
    build: (c) => ({ slots: [slot('nines', '나인스 5-3-1', { kind: 'segmentRank', segments: holeNos(c).map((h) => [h]), metric: 'strokes', payout: [5, 3, 1], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'split_sixes', nameKo: '스플릿 식스(4-2-0)', nameEn: 'Split Sixes', origin: '미국 3인 내기', category: '개인전', verification: 'common', implementation: 'engine', minPlayers: 3, maxPlayers: 3, players: '3명',
    winCondition: '매 홀 6점을 4·2·0으로 배분', holeFormula: '홀 1위 4G·2위 2G·3위 0', roundFormula: '18홀 합계', tie: '해당 순위 점수 분할', complexity: 2, sources: [SRC.golf13],
    fun: '나인스보다 1등 몰아주기가 커서 승부욕 자극',
    build: (c) => ({ slots: [slot('split_sixes', '스플릿 식스 4-2-0', { kind: 'segmentRank', segments: holeNos(c).map((h) => [h]), metric: 'strokes', payout: [4, 2], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'hole_rank', nameKo: '홀 순위 포인트(3-2-1)', nameEn: 'Hole Rank Points', origin: '국내 친목', category: '개인전', verification: 'kr-unverified', implementation: 'engine', minPlayers: 3,
    winCondition: '매 홀 순위대로 3·2·1점, 꼴찌 0점', holeFormula: '홀 1위 3G·2위 2G·3위 1G', roundFormula: '18홀 합계', tie: '해당 순위 점수 분할', complexity: 1, skillGapFit: '보통',
    fun: '스킨스처럼 한 방은 없지만 매 홀 점수가 쌓여 순위 싸움이 치열',
    build: (c) => ({ slots: [slot('hole_rank', '홀 순위 포인트', { kind: 'segmentRank', segments: holeNos(c).map((h) => [h]), metric: 'strokes', payout: [3, 2, 1], tie: 'split', source: 'issue' }, 'main')] }) }),
  g({ id: 'trash', nameKo: '트래시(도트) 보너스', nameEn: 'Trash / Dots / Garbage', aliases: ['도트', '정크', '가비지'], origin: '미국 통용', category: '보너스', verification: 'common', implementation: 'engine',
    winCondition: '버디·칩인·샌드세이브·원퍼트·니어리스트마다 다른 참가자 각자에게서 받음', holeFormula: '버디 2G·이글 5G·칩인 2G·샌디 2G·원퍼트 1G·니어 2G(각자에게서)', roundFormula: '합계',
    complexity: 2, fun: '스코어가 안 좋아도 한 방 샷으로 만회', sources: [SRC.golf13],
    build: () => ({ slots: [slot('trash', '트래시(도트)', { kind: 'bonus', items: [{ code: 'BIRDIE', value: 2 }, { code: 'EAGLE', value: 5 }, { code: 'CHIP_IN', value: 2 }, { code: 'SAND_SAVE', value: 2 }, { code: 'ONE_PUTT', value: 1 }, { code: 'NEAREST', value: 2 }], source: 'fromEach' })] }) }),
  g({ id: 'sandy', nameKo: '샌디(벙커 세이브)', nameEn: 'Sandy', origin: '미국 통용', category: '보너스', verification: 'common', implementation: 'engine',
    winCondition: '벙커에서 파 이상 세이브', holeFormula: '샌드세이브 기록 시 다른 참가자 각자에게서 3G', roundFormula: '합계', complexity: 1, fun: '벙커가 무섭지 않은 날', sources: [SRC.golf13],
    build: () => ({ slots: [slot('sandy', '샌디', { kind: 'bonus', items: [{ code: 'SAND_SAVE', value: 3 }], source: 'fromEach' })] }) }),
  g({ id: 'audi', nameKo: '아우디·올림픽 챌린지', nameEn: 'Par streak bonus', aliases: ['아우디', '올림픽'], origin: '국내 골프 은어', category: '보너스', verification: 'kr-unverified', implementation: 'engine',
    winCondition: '연속 파(파 이상) 행진', holeFormula: '아우디(4연속 파) +10G · 올림픽(5연속 파) +20G · 연속 버디 +10G', roundFormula: '합계(시스템 발행)', complexity: 1,
    fun: '링이 하나씩 늘어날 때마다 환호', recommendedFor: '보기 플레이어 모임',
    build: () => ({ slots: [slot('audi', '아우디·올림픽', { kind: 'bonus', items: [{ code: 'PAR_STREAK4', value: 10 }, { code: 'PAR_STREAK5', value: 20 }, { code: 'BIRDIE_STREAK2', value: 10 }], source: 'issue' })] }) }),
  g({ id: 'yangpa', nameKo: '양파 페널티', nameEn: 'Double-par penalty', origin: '국내 친목', category: '페널티', verification: 'kr-unverified', implementation: 'engine',
    winCondition: '양파(더블파)·트리플 이상이면 공동 풀에 납부', holeFormula: '양파 3G · 트리플 이상 1G(홀당 5G 상한)', roundFormula: '라운드 30G 상한', complexity: 1, fun: '큰 실수만 벌칙 — 초보도 부담 적음',
    build: penalty('yangpa', 'yangpa') }),
  g({ id: 'gm_19_champion', nameKo: '19번 홀 챔피언', nameEn: '19th Hole Champion', origin: 'GOLF MATE', category: '자체 창작', verification: 'original', implementation: 'engine',
    holeFormula: '스킨스 + 니어리스트, 종료 후 명예 칭호와 19번 홀 추천 연결',
    build: (c) => ({ slots: [...GAMES_BY_ID.skins.build!(c).slots, ...GAMES_BY_ID.nearest.build!(c).slots] }) }),
];

export const GAMES_BY_ID: Record<string, GameDef> = Object.fromEntries(GAMES.map((x) => [x.id, x]));

// 5인 라운딩: 2:2 팀 게임·울프(4인 전용)가 아닌 게임은 5명까지 허용(전 게임 5인 GOLD 보존 테스트로 확인)
{
  const holes: HoleInfo[] = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: [4, 4, 3, 5, 4, 4, 3, 4, 5][i % 9], si: null }));
  const ctx: BuildCtx = { players: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, handicap: 18 })), holes, seed: 'five' };
  for (const d of GAMES) {
    if (d.maxPlayers !== 4 || d.id === 'wolf' || !d.build) continue;
    const team = d.build(ctx).slots.some((x) => x.comp.kind === 'teamMatch' || (x.comp.kind === 'skins' && !!x.comp.team));
    if (team) continue;
    d.maxPlayers = 5;
    if (d.players === '4명') d.players = '2~5명';
  }
}

function avg(a: number[]) { return a.reduce((s, x) => s + x, 0) / a.length; }

export const VERIFICATION_LABEL: Record<Verification, string> = {
  sourced: '출처 확인', official: '공식 경기 방식', common: '해외 통용', 'kr-unverified': '국내 통용·미검증', original: 'GOLF MATE 창작',
};

/** 여러 게임을 하나의 설정으로 합성 */
export function composeGames(gameIds: string[], ctx: BuildCtx, basePatch: Partial<GameConfig> = {}): GameConfig {
  const slots: ComponentSlot[] = [];
  let patch: Partial<GameConfig> = {};
  gameIds.forEach((id, i) => {
    const def = GAMES_BY_ID[id];
    if (!def?.build) return;
    const p = def.build(ctx);
    p.slots.forEach((s) => slots.push({ ...s, role: i === 0 && s.role === 'main' ? 'main' : (i === 0 ? s.role : 'sub') }));
    patch = { ...patch, ...p.patch, ...(patch.poolFunding === 'contribute' ? { poolFunding: 'contribute', eventReserve: Math.max(patch.eventReserve ?? 0, p.patch?.eventReserve ?? 0) } : {}) };
  });
  return {
    name: gameIds.map((id) => GAMES_BY_ID[id]?.nameKo.replace(/ \(.+\)$/, '')).join(' + '), ruleVersion: '2.0.0', startGold: 100,
    poolFunding: 'none', eventReserve: 0, floor: 'none', maxStrokes: 'doublePar', poolLeftover: 'splitEqual', ...patch, ...basePatch, slots,
  };
}
