import { dayPillar, relation, mbtiTeams, sajuRecommend, pairings } from '../src/lib/fun';
import { describe, it, expect } from 'vitest';
import { recommend } from '../src/lib/recommend';
import { makeAwards } from '../src/lib/awards';
import { buildQuery, mapLinks, transportAdvice } from '../src/lib/nineteen';
import { parseVoice } from '../src/lib/voice';
import { RULE_PRESETS, isOfficialRecord, RULE_ITEMS } from '../src/lib/rules';
import { compute } from '../src/engine/engine';
import { composeGames, GAMES_BY_ID } from '../src/engine/catalog';
import { defaultHoles } from '../src/engine/composer';
import type { RoundData } from '../src/engine/types';

const players = [
  { id: 'A', name: '철수', handicap: 8 }, { id: 'B', name: '영희', handicap: 28 },
  { id: 'C', name: '민수', handicap: 25 }, { id: 'D', name: '지훈', handicap: 22 },
];

describe('AI 추천(규칙 기반)', () => {
  it('항상 공정/재미/편안 3가지, 존재하는 엔진 게임만', () => {
    const r = recommend(players, { relation: 'friends', competitive: 'mid', dinner: true, drinking: true });
    expect(r.map((x) => x.kind)).toEqual(['fair', 'fun', 'comfy']);
    for (const x of r) for (const id of x.gameIds) expect(GAMES_BY_ID[id]?.implementation).toBe('engine');
    expect(r[0].gameIds).toEqual(['team_hc']); // 실력차 20 → 핸디캡 팀전
  });
  it('접대 모임은 망신형 페널티를 추천하지 않음', () => {
    const r = recommend(players, { relation: 'business', competitive: 'low', dinner: true, drinking: false });
    expect(r[1].gameIds).not.toContain('oppa33h');
    expect(r[1].gameIds).not.toContain('cards5');
  });
});

describe('룰 계약서', () => {
  it('공식 프리셋은 공식 기록, 명랑골프는 친목 특례 기록', () => {
    expect(isOfficialRecord(RULE_PRESETS.find((p) => p.id === 'official')!.choices)).toBe(true);
    expect(isOfficialRecord(RULE_PRESETS.find((p) => p.id === 'fun')!.choices)).toBe(false);
    for (const p of RULE_PRESETS) for (const it of RULE_ITEMS) expect(it.options.some((o) => o.id === p.choices[it.id])).toBe(true);
  });
});

describe('19번 홀', () => {
  it('검색어·지도 링크 생성, 위치 부족 시 오류 안내', () => {
    expect(buildQuery({ area: 'near5', courseName: '', foods: [], venue: [] }).error).toBeTruthy();
    const q = buildQuery({ area: 'near10', courseName: '테스트CC', foods: ['한우'], venue: ['프라이빗 룸'] });
    expect(q.query).toBe('테스트CC 근처 한우 프라이빗 룸');
    expect(mapLinks(q.query)[0].url).toContain(encodeURIComponent('한우'));
  });
  it('음주 시 직접 운전 비권장', () => {
    expect(transportAdvice(true, 'own').ok).toBe(false);
    expect(transportAdvice(true, 'daeri').ok).toBe(true);
  });
});

describe('음성 입력 파서', () => {
  it('이름 + 숫자/용어', () => {
    expect(parseVoice('철수 5타 영희 보기 민수 파 지훈 다섯', players, 4)).toEqual({ A: 5, B: 5, C: 4, D: 5 });
  });
});

describe('시상식', () => {
  it('종료 결과로 칭호 생성(19번 홀 회장님은 비용 무관 명예 칭호)', () => {
    const holes = defaultHoles();
    const inputs: RoundData['inputs'] = {};
    holes.forEach((h) => (inputs[h.number] = { scores: Object.fromEntries(players.map((p, i) => [p.id, { strokes: h.par + (i === 0 && h.number === 3 ? -1 : i), putts: 2 }])) }));
    const round: RoundData = { players, holes, inputs, seed: 's' };
    const res = compute(composeGames(['skins'], { players, holes, seed: 's' }), round);
    const a = makeAwards(round, res);
    expect(a.find((x) => x.id === 'gold')!.who).toEqual(['철수']);
    expect(a.find((x) => x.id === 'chair')!.why).toContain('비용 부담과 무관');
  });
});

import { isDefaultName, finalizeName, parseHandicap, playerColor } from '../src/ui/rounds';
describe('참가자 입력 편의', () => {
  it('기본 이름(골퍼1)은 비워 보여주고, 비운 채 나가면 되돌린다', () => {
    expect(isDefaultName('골퍼1')).toBe(true);
    expect(isDefaultName('골퍼 3')).toBe(true);
    expect(isDefaultName('홍윤선')).toBe(false);
    expect(isDefaultName('골퍼왕')).toBe(false);
    expect(finalizeName('  ', 1)).toBe('골퍼2');
    expect(finalizeName('홍 센터장', 0)).toBe('홍 센터장');
  });
  it('핸디캡 입력: 비우면 이전값, 0~54로 제한', () => {
    expect(parseHandicap('', 18)).toBe(18);
    expect(parseHandicap('12')).toBe(12);
    expect(parseHandicap('99')).toBe(54);
    expect(parseHandicap('7타', 20)).toBe(7);
  });
  it('4명 색이 모두 다르다', () => {
    expect(new Set([0, 1, 2, 3].map(playerColor)).size).toBe(4);
  });
});

import { parseRecentScores, recentAverage, PLAYER_COLORS } from '../src/ui/rounds';
describe('최근 3경기 스코어', () => {
  it('입력 중인 칸(예: 9)은 무시하고 유효 스코어만 사용', () => {
    expect(parseRecentScores(['9', '', ''])).toEqual([]);
    expect(parseRecentScores(['92', '88', ''])).toEqual([92, 88]);
    expect(parseRecentScores(['105', '99', '101'])).toEqual([105, 99, 101]);
  });
  it('평균은 최근 3경기, 소수 1자리, 없으면 null', () => {
    expect(recentAverage([92, 88, 95])).toBe(91.7);
    expect(recentAverage([90])).toBe(90);
    expect(recentAverage([])).toBeNull();
    expect(recentAverage(undefined)).toBeNull();
  });
  it('색 순서: 파랑·빨강·노랑·초록·보라(5인)', () => {
    expect(PLAYER_COLORS).toEqual(['#2f6fd6', '#d9484f', '#e3b008', '#1f9d55', '#8e44ad']);
  });
});

import { chosung, matchName, distanceKm, nearest, ninesOf, composeHoles, mergeNines, nextPar } from '../src/lib/courses';
import { mulliganStatus, defaultMulligan, mulliganChoice } from '../src/lib/mulligan';
import { giveUpStrokes, RULE_ITEMS as RI2, isOfficialRecord as isOff2 } from '../src/lib/rules';
describe('골프장 검색·위치·코스', () => {
  it('초성 검색', () => {
    expect(chosung('스카이72')).toBe('ㅅㅋㅇ72');
    expect(matchName('ㅅㅋㅇ', '스카이72')).toBe(true);
    expect(matchName('ㄹㄷ', '레이크사이드')).toBe(false);
    expect(matchName('ㄹㅇㅋ', '레이크사이드')).toBe(true);
    expect(matchName('ㄳㄹ', '골든 스카이 리조트')).toBe(false);
    expect(matchName('ㅇㄹㅅ', '엘리시안')).toBe(true);
    expect(matchName('ㄱㅅ', '가시')).toBe(true);
    expect(matchName('ㄳ', '가시')).toBe(true);
    expect(matchName('레이크', '레이크사이드')).toBe(true);
    expect(matchName('레ㅇ', '레이크사이드')).toBe(true);
    expect(matchName('', '아무거나')).toBe(true);
  });
  it('거리와 가장 가까운 골프장(5km 안)', () => {
    const seoul = { lat: 37.5665, lng: 126.978 }, busan = { lat: 35.1796, lng: 129.0756 };
    const d = distanceKm(seoul, busan); expect(d).toBeGreaterThan(320); expect(d).toBeLessThan(330);
    const list = [{ name: 'A', lat: 37.57, lng: 126.98 }, { name: 'B', lat: 37.60, lng: 126.98 }, { name: 'C' }];
    expect(nearest(seoul, list)?.item.name).toBe('A');
    expect(nearest(busan, list)).toBeNull();
  });
  it('코스(9홀) 조합과 되돌려 저장, 예전 18홀 기록 변환', () => {
    const mk = (pars: number[]) => pars.map((par, i) => ({ number: i + 1, par, si: null }));
    const old = { holes: mk([4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]) };
    const n = ninesOf(old); expect(n.map((x) => x.name)).toEqual(['OUT', 'IN']); expect(n[1].holes[0].number).toBe(1);
    const nines = [{ name: '동', holes: mk([4, 4, 4, 4, 4, 4, 4, 4, 4]) }, { name: '서', holes: mk([3, 3, 3, 3, 3, 3, 3, 3, 3]) }, { name: '남', holes: mk([5, 5, 5, 5, 5, 5, 5, 5, 5]) }];
    const r = composeHoles(nines, '남', '서');
    expect(r.length).toBe(18); expect(r[0].par).toBe(5); expect(r[9].number).toBe(10); expect(r[9].par).toBe(3);
    r[0] = { ...r[0], par: 4, white: 350, obL: true };
    const m = mergeNines(nines, r, '남', '서');
    expect(m.find((x) => x.name === '남')!.holes[0]).toMatchObject({ number: 1, par: 4, white: 350, obL: true });
    expect(m.find((x) => x.name === '동')!.holes[0].par).toBe(4);
    expect([3, 4, 5, 6].map(nextPar)).toEqual([4, 5, 6, 3]);
  });
});
describe('멀리건·홀 포기·새 룰', () => {
  const holes = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, si: null }));
  it('전반·후반 개수와 첫 홀 자유', () => {
    const cfg = { ...defaultMulligan(['a', 'b'], 2, 1), firstHoleFree: true };
    const inputs = { 1: { scores: { a: { strokes: 4, events: { MULLIGAN: 3 } } } }, 2: { scores: { a: { strokes: 4, events: { MULLIGAN: 1 } } } } };
    expect(mulliganStatus(cfg, 'a', 1, holes, inputs)).toMatchObject({ free: true, left: 1 });
    expect(mulliganStatus(cfg, 'a', 5, holes, inputs)).toMatchObject({ allowed: 2, used: 1, left: 1, half: '전반' });
    expect(mulliganStatus(cfg, 'a', 12, holes, inputs)).toMatchObject({ allowed: 1, used: 0, left: 1, half: '후반' });
    expect(mulliganChoice(defaultMulligan(['a'], 0, 0))).toBe('none');
    expect(mulliganChoice(cfg)).toBe('perPlayer');
  });
  it('홀 포기 점수', () => {
    expect(giveUpStrokes('doublePar', 4, [5, 6])).toBe(8);
    expect(giveUpStrokes('last', 4, [5, 7, 4])).toBe(7);
    expect(giveUpStrokes('lastPlus1', 3, [5, 4])).toBe(6);
    expect(giveUpStrokes('official', 4, [5])).toBeNull();
  });
  it('낙엽 항목 삭제, 새 항목도 공식 선택지가 있어 공식 기록 판정 가능', () => {
    expect(RI2.some((r) => r.id === 'leaves')).toBe(false);
    for (const id of ['concedeStyle', 'concedeBy', 'giveUp']) expect(RI2.find((r) => r.id === id)!.options.some((o) => o.official)).toBe(true);
    const off = Object.fromEntries(RI2.map((r) => [r.id, r.options.find((o) => o.official)!.id]));
    expect(isOff2(off)).toBe(true);
    expect(isOff2({ ...off, cartPath: 'in1' })).toBe(false);
  });
});

import { matchRank } from '../src/lib/courses';
import { KR_COURSES } from '../src/data/krCourses';
describe('전국 골프장 목록(공공데이터)', () => {
  it('500곳 이상, 이름·지역·홀 수가 채워져 있고 이름 중복 없음', () => {
    expect(KR_COURSES.length).toBeGreaterThan(500);
    expect(new Set(KR_COURSES.map((c) => c[0])).size).toBe(KR_COURSES.length);
    for (const c of KR_COURSES) { expect(c[0].length).toBeGreaterThan(1); expect(c[1]).toBeTruthy(); expect(c[4]).toBeGreaterThan(0); }
  });
  it('초성 검색으로 실제 골프장을 찾는다', () => {
    const hit = KR_COURSES.filter((c) => matchName('ㄹㄷㄴ', c[0])).map((c) => c[0]);
    expect(hit).toContain('라데나골프클럽');
    expect(matchRank('ㄹㄷ', '라데나골프클럽')).toBe(0);
    expect(matchRank('ㄱㅍ', '라데나골프클럽')).toBe(1);
  });
});

import { courseKey, sanitize, consensus, hasUserData } from '../src/lib/sharedCourses';
describe('회원 공유 골프장 정보', () => {
  const nine = (name: string, white: number | null, obL = false, par = 4) => ({ name, holes: Array.from({ length: 9 }, () => ({ par, white, obL, obR: false })) });
  it('저장 키는 공백·㈜·슬래시 제거', () => {
    expect(courseKey('㈜호텔롯데 스카이힐 부여CC')).toBe('호텔롯데스카이힐부여cc');
    expect(courseKey('a/b')).toBe('ab');
  });
  it('이상한 값은 버린다', () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize({ name: 'X', device: 'd', nines: [{ name: '동', holes: [{ par: 9 }] }] })).toBeNull();
    const ok = sanitize({ name: 'X', device: 'd', at: 1, nines: [{ name: '동', holes: Array.from({ length: 9 }, () => ({ par: 4, white: 9999, obL: 'yes' })) }] })!;
    expect(ok.nines[0].holes[0]).toEqual({ par: 4, white: null, obL: false, obR: false });
  });
  it('기기당 최신 1표, 파 최빈값·거리 중앙값·OB 과반', () => {
    const c = consensus([
      { name: 'X', device: 'a', at: 1, nines: [nine('동', 300, true, 5)] },
      { name: 'X', device: 'a', at: 2, nines: [nine('동', 340, true)] },
      { name: 'X', device: 'b', at: 3, nines: [nine('동', 360, true), nine('서', 200)] },
      { name: 'X', device: 'c', at: 4, nines: [nine('동', 380, false)] },
    ])!;
    expect(c.contributors).toBe(3);
    expect(c.nines.map((n) => n.name)).toEqual(['동', '서']);
    expect(c.nines[0].holes[0]).toEqual({ par: 4, white: 360, obL: true, obR: false });
    expect(c.updatedAt).toBe(4);
    expect(consensus([])).toBeNull();
  });
  it('직접 입력한 정보가 있는 9홀만 올림', () => {
    expect(hasUserData(nine('동', null))).toBe(false);
    expect(hasUserData(nine('동', 350))).toBe(true);
    expect(hasUserData(nine('동', null, true))).toBe(true);
  });
});

describe('공유 감사 명단', () => {
  const nine = (name: string, w: number | null) => ({ name, holes: Array.from({ length: 9 }, (_, i) => ({ par: 4, white: i < 3 ? w : null, obL: false, obR: false })) });
  it('공개 이름·날짜·코스·입력 홀 수, 최신순, 익명 처리', () => {
    const c = consensus([
      sanitize({ name: 'X', device: 'a', at: 10, by: '  홍센터장 <b>', nines: [nine('동', 300)] })!,
      sanitize({ name: 'X', device: 'b', at: 20, nines: [nine('동', 320), nine('서', 200)] })!,
    ])!;
    expect(c.credits).toEqual([{ by: null, at: 20, nines: ['동', '서'], holes: 6 }, { by: '홍센터장 b', at: 10, nines: ['동'], holes: 3 }]);
  });
});

import { parseScorecard } from '../src/lib/scorecard';
describe('스코어카드 AI 결과 검증', () => {
  const h9 = (w: (number | null)[]) => w.map((x, i) => ({ par: i === 2 ? 3 : 4, white: x }));
  it('JSON 추출, 야드→미터, 이상값 제거', () => {
    const t = '결과입니다 ```json\n' + JSON.stringify({ unit: 'yd', nines: [{ name: '동', holes: h9([400, 380, 160, 9999, null, 350, 300, 410, 390]) }] }) + '\n```';
    const r = parseScorecard(t)!;
    expect(r.unit).toBe('yd');
    expect(r.nines[0].name).toBe('동');
    expect(r.nines[0].holes[0]).toEqual({ par: 4, white: 366 });
    expect(r.nines[0].holes[3].white).toBeNull();
    expect(r.nines[0].holes[2].par).toBe(3);
  });
  it('9홀이 아니거나 파가 이상하면 그 코스 제외, 이름 없으면 OUT/IN', () => {
    const r = parseScorecard(JSON.stringify({ unit: 'm', nines: [{ holes: h9([1, 2, 3]) }, { holes: [...h9(Array(9).fill(300)).slice(0, 8), { par: 9, white: 300 }] }, { holes: h9(Array(9).fill(320)) }, { holes: h9(Array(9).fill(330)) }] }))!;
    expect(r.nines.map((n) => n.name)).toEqual(['OUT', 'IN']);
    expect(r.nines[0].holes[0].white).toBe(320);
    expect(parseScorecard('읽을 수 없음')).toBeNull();
  });
});

import { settlementRows, rankHistory } from '../src/lib/settle';
import { compute as computeForSettle } from '../src/engine/engine';
import { composeGames as composeForSettle } from '../src/engine/catalog';

describe('정산표·현황판 요약', () => {
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), handicap: 0 }));
  const holes = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, si: i + 1 }));
  const cfg = composeForSettle(['skins'], { players, holes, seed: 's' });
  const inputs: Record<number, { scores: Record<string, { strokes: number }> }> = {};
  for (let h = 1; h <= 3; h++) inputs[h] = { scores: { a: h === 2 ? 3 : 4, b: 5, c: 5, d: 5 } as never };
  for (let h = 1; h <= 3; h++) inputs[h] = { scores: Object.fromEntries(Object.entries(inputs[h].scores).map(([k, v]) => [k, { strokes: v as unknown as number }])) };
  const res = computeForSettle(cfg, { players, holes, seed: 's', inputs } as never);
  it('게임별 증감 합 = 시작 대비 증감, 전원 합 0', () => {
    const rows = settlementRows(cfg, res, players.map((p) => p.id));
    for (const row of rows) expect(Math.round(row.byGame.reduce((s, b) => s + b.amount, 0) * 100) / 100).toBe(Math.round((row.final - (cfg.poolFunding === 'contribute' ? cfg.startGold : res.history[0].balances[row.pid])) * 100) / 100);
    expect(rows[0].pid).toBe('a');
    expect(rows[0].rank).toBe(1);
  });
  it('홀별 순위: 동점은 같은 순위', () => {
    const rk = rankHistory(res, players.map((p) => p.id));
    expect(rk[0].rank).toEqual({ a: 1, b: 1, c: 1, d: 1 });
    expect(rk[rk.length - 1].rank.a).toBe(1);
  });
});

import { HP_COURSES } from '../src/data/courseHoles';
import { hpProblems, hpToNines, ydToM } from '../src/lib/homepageCourses';

describe('골프장 홈페이지 기준 홀 정보', () => {
  it('모든 데이터가 9홀·파 3~6·거리 상식 범위', () => {
    for (const [name, c] of Object.entries(HP_COURSES)) expect([name, hpProblems(c)]).toEqual([name, []]);
  });
  it('이름이 전국 골프장 목록과 일치하고 출처·날짜가 있음', () => {
    for (const [name, c] of Object.entries(HP_COURSES)) {
      expect(KR_COURSES.some((k) => k[0] === name)).toBe(true);
      expect(c.url).toMatch(/^https:\/\//);
      expect(c.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it('야드→미터 변환, 코스 변환', () => {
    expect(ydToM(394)).toBe(360);
    const ns = hpToNines(HP_COURSES['한원컨트리클럽']);
    expect(ns.map((n) => n.name)).toEqual(['고구려', '백제', '신라']);
    expect(ns[0].holes[0]).toMatchObject({ number: 1, par: 4, white: 313 });
  });
});

describe('재미 기능: 사주 일주·MBTI 팀', () => {
  it('일주 계산 기준점', () => {
    expect(dayPillar('2000-01-01')).toMatchObject({ stem: '무', branch: '오', element: '토', yang: true, idx: 54 });
    expect(dayPillar('1900-01-01')).toMatchObject({ stem: '갑', branch: '술', idx: 10 });
    expect(dayPillar('1976-01-29')?.idx).toBe((54 - 8738 % 60 + 60) % 60); // 2000-01-01까지 8738일
    expect(dayPillar('abc')).toBeNull();
  });
  it('오행 관계', () => {
    expect(relation('목', '화')).toBe('상생');
    expect(relation('수', '목')).toBe('상생');
    expect(relation('목', '토')).toBe('상극');
    expect(relation('금', '금')).toBe('같음');
  });
  it('2:2 편성은 3가지', () => { expect(pairings([1, 2, 3, 4])).toHaveLength(3); });
  const ps = [
    { id: 'a', name: 'A', mbti: 'ENTJ', birth: '1976-01-29' }, { id: 'b', name: 'B', mbti: 'ISFP', birth: '1980-05-05' },
    { id: 'c', name: 'C', mbti: 'ESTP', birth: '1985-10-10' }, { id: 'd', name: 'D', mbti: 'INFJ', birth: '1990-03-03' },
  ];
  it('MBTI 팀: 4명 모두 포함, 같은 시드 같은 결과', () => {
    const t = mbtiTeams(ps, 's1')!;
    expect([...t.teams[0], ...t.teams[1]].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(mbtiTeams(ps, 's1')).toEqual(t);
    expect(mbtiTeams(ps.slice(0, 3), 's1')).toBeNull();
    expect(mbtiTeams([...ps.slice(0, 3), { id: 'd', name: 'D' }], 's1')).toBeNull();
  });
  it('사주 추천: 행운 홀 1~18, 4명이면 팀', () => {
    const r = sajuRecommend(ps, 'x')!;
    expect(r.people).toHaveLength(4);
    r.people.forEach((p) => { expect(p.luckyHole).toBeGreaterThanOrEqual(1); expect(p.luckyHole).toBeLessThanOrEqual(18); });
    expect([...r.teams![0], ...r.teams![1]].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(sajuRecommend(ps.slice(0, 1), 'x')).toBeNull();
  });
});

import { bestTeams } from '../src/lib/fun';
describe('찰떡궁합 팀 배정', () => {
  const base = [
    { id: 'a', name: 'A', handicap: 5 }, { id: 'b', name: 'B', handicap: 25 },
    { id: 'c', name: 'C', handicap: 10 }, { id: 'd', name: 'D', handicap: 20 },
  ];
  const key = (t: [string[], string[]]) => t.map((x) => [...x].sort().join('')).sort().join('|');
  it('입력이 핸디뿐이면 핸디 합이 가장 비슷하게', () => {
    const r = bestTeams(base)!;
    expect(key(r.teams)).toBe('ab|cd'); // 30 대 30
    expect(r.used).toEqual(['핸디']);
  });
  it('남2·여2면 핸디가 같을 때 혼성 팀 우선', () => {
    const ps = [
      { id: 'a', name: 'A', handicap: 10, gender: 'M' as const }, { id: 'b', name: 'B', handicap: 10, gender: 'M' as const },
      { id: 'c', name: 'C', handicap: 10, gender: 'F' as const }, { id: 'd', name: 'D', handicap: 10, gender: 'F' as const },
    ];
    const r = bestTeams(ps)!;
    expect(key(r.teams)).not.toBe('ab|cd');
    expect(r.used).toContain('성별');
  });
  it('4명이 아니면 없음, 일부만 입력해도 작동', () => {
    expect(bestTeams(base.slice(0, 3))).toBeNull();
    const r = bestTeams([{ ...base[0], mbti: 'ENTJ' }, base[1], { ...base[2], birth: '1976-01-29' }, base[3]])!;
    expect([...r.teams[0], ...r.teams[1]].sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('룰 프리셋 기본값', () => {
  it('8가지 프리셋은 모두 서로 다르고 멀리건은 없음으로 시작', () => {
    expect(RULE_PRESETS).toHaveLength(8);
    const keys = RULE_PRESETS.map((p) => JSON.stringify(p.choices));
    expect(new Set(keys).size).toBe(8);
    for (const p of RULE_PRESETS) expect(p.choices.mulligan).toBe('none');
    const divots = new Set(RULE_PRESETS.map((p) => p.choices.divot)), bunkers = new Set(RULE_PRESETS.map((p) => p.choices.bunker));
    expect(divots.size).toBeGreaterThanOrEqual(3); expect(bunkers.size).toBeGreaterThanOrEqual(4);
  });
});

import { teamPlan } from '../src/lib/recommend';
describe('추천 1·2·3 + 팀 연결', () => {
  const ps = [{ id: 'a', name: 'A', handicap: 5 }, { id: 'b', name: 'B', handicap: 25 }, { id: 'c', name: 'C', handicap: 10 }, { id: 'd', name: 'D', handicap: 20 }];
  it('고정팀 게임은 찰떡궁합 팀, 1:3은 핸디 최강자부터, 뽑기는 순서 없음', () => {
    const fixed = teamPlan(['team_hc'], ps);
    expect(fixed.icon).toBe('💞'); expect(fixed.order).toHaveLength(4);
    expect(teamPlan(['hussein13'], ps).order![0]).toBe('a');
    expect(teamPlan(['ppopgi'], ps).order).toBeUndefined();
    expect(teamPlan(['skins'], ps).icon).toBe('🏆');
  });
  it('추천은 3개, 제목에 번호, 모든 게임 id가 존재', () => {
    const r = recommend(ps, { relation: 'friends', competitive: 'high', dinner: true, drinking: false });
    expect(r.map((x) => x.title.slice(0, 4))).toEqual(['추천 1', '추천 2', '추천 3']);
    expect(r.every((x) => x.plan)).toBe(true);
    const r3 = recommend(ps.slice(0, 3), { relation: 'friends', competitive: 'mid', dinner: true, drinking: false });
    expect(r3[0].gameIds).toEqual(['nines']);
  });
});

import { holeHighlights } from '../src/lib/highlights';
describe('스코어 하이라이트', () => {
  const ps = [{ id: 'a', name: 'A', handicap: 0 }, { id: 'b', name: 'B', handicap: 0 }];
  const H = defaultHoles();
  const mk = (a: number[], b: number[]) => Object.fromEntries(a.map((_, i) => [H[i].number, { scores: { a: { strokes: H[i].par + a[i] }, b: { strokes: H[i].par + b[i] } } }]));
  it('아우디(4연속 파)·올림픽(5연속)·줄버디·바운스백·양파', () => {
    const { byHole, summary } = holeHighlights(ps, H, mk([0, 0, -1, 0, 0, 1, -1, -1], [1, -1, 0, 0, 0, 0, 0, H[7].par]));
    const t = (h: number, p: string) => byHole[H[h].number][p].badges.map((x) => x.text).join('|');
    expect(t(3, 'a')).toContain('아우디');
    expect(t(4, 'a')).toContain('올림픽');
    expect(t(6, 'a')).toContain('바운스 백');
    expect(t(7, 'a')).toContain('줄버디 2연속');
    expect(t(1, 'b')).toContain('바운스 백');
    expect(t(1, 'b')).toContain('오늘의 첫 버디');
    expect(t(7, 'b')).toContain('양파');
    expect(summary.a.audi).toBe(1); expect(summary.a.olympic).toBe(1);
    expect(summary.b.bestParRun).toBe(6);
  });
  it('타수가 빈 홀부터는 멈춤', () => {
    const { byHole } = holeHighlights(ps, H, { [H[0].number]: { scores: { a: { strokes: 4 } } } });
    expect(byHole[H[0].number].b).toBeUndefined();
  });
});

import { foodTerms, randomFood, carCount, unassigned, FOOD_FILTERS as FF, VENUE_FILTERS as VF } from '../src/lib/nineteen';
describe('19번 홀 메뉴·차량', () => {
  it('상관없음·전체는 맛집, 메뉴는 3개까지, 분위기 옵션 포함', () => {
    expect(buildQuery({ area: 'seoulArea', seoulArea: '강남역', courseName: '', foods: ['상관없음'], venue: ['편안한', '험블한(소박한)', '상관없음'] }).query).toBe('강남역 맛집');
    expect(buildQuery({ area: 'seoulArea', seoulArea: '강남역', courseName: '', foods: [...FF], venue: ['가성비'] }).query).toBe('강남역 맛집 가성비');
    expect(foodTerms(['한우', '장어'])).toEqual(['한우', '장어']);
    expect(buildQuery({ area: 'seoulArea', seoulArea: '판교', courseName: '', foods: ['a', 'b', 'c', 'd'], venue: [] }).query).toBe('판교 a b c');
    expect(FF.length).toBeGreaterThanOrEqual(40);
    for (const v of ['편안한', '험블한(소박한)', '상관없음', '가성비']) expect(VF).toContain(v);
    const f = randomFood(() => 0.5); expect(FF).toContain(f);
    expect(randomFood(() => 0, FF[0])).not.toBe(FF[0]);
  });
  it('차 대수 = 운전자 수, 동승 미정 찾기', () => {
    const plans = { a: { drive: true }, b: { drive: false, rideWith: 'a' }, c: { drive: true }, d: { drive: false } };
    expect(carCount(plans)).toBe(2);
    expect(unassigned(['a', 'b', 'c', 'd'], plans)).toEqual(['d']);
  });
});
