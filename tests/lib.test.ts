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
  it('색 순서: 파랑·빨강·노랑·초록', () => {
    expect(PLAYER_COLORS).toEqual(['#2f6fd6', '#d9484f', '#e3b008', '#1f9d55']);
  });
});
