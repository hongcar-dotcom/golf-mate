import { describe, it, expect } from 'vitest';
import { compute } from '../src/engine/engine';
import { baseConfig, defaultHoles, slot, validateConfig, penaltyRange, simulate, pickHiddenHoles, specialMulliganSlot } from '../src/engine/composer';
import { GAMES, GAMES_BY_ID, composeGames } from '../src/engine/catalog';
import { partnerMatrix } from '../src/engine/teams';
import { peoriaHandicap, vegasNumber, strokesReceived } from '../src/engine/scoring';
import { settleExpenses, allocate } from '../src/engine/expenses';
import { mergeCells } from '../src/engine/sync';
import type { GameConfig, HoleScore, Player, RoundData, ManualEvent } from '../src/engine/types';

const P = (id: string, handicap = 0, extra: Partial<Player> = {}): Player => ({ id, name: id, handicap, ...extra });
const FOUR = [P('A'), P('B'), P('C'), P('D')];
const HOLES = defaultHoles();

/** scores[h] = [A,B,C,D] 타수, 미지정 홀은 모두 파 */
function mkRound(over: Record<number, number[]> = {}, opts: {
  players?: Player[]; putts?: Record<number, number[]>; events?: Record<number, Record<string, Partial<Record<ManualEvent, number>>>>;
  upto?: number; seed?: string; predictions?: Record<string, number>; withdrawals?: Record<string, number>;
  manualTeams?: Record<number, [string[], string[]]>; wolf?: Record<number, string>;
} = {}): RoundData {
  const players = opts.players ?? FOUR;
  const inputs: RoundData['inputs'] = {};
  for (const h of HOLES) {
    if (opts.upto && h.number > opts.upto) break;
    const scores: Record<string, HoleScore> = {};
    players.forEach((p, i) => {
      if (opts.withdrawals?.[p.id] && h.number >= opts.withdrawals[p.id]) return;
      scores[p.id] = { strokes: over[h.number]?.[i] ?? h.par, putts: opts.putts?.[h.number]?.[i] ?? 2, events: opts.events?.[h.number]?.[p.id] ?? {} };
    });
    inputs[h.number] = { scores, manualTeams: opts.manualTeams?.[h.number], wolfChoice: opts.wolf?.[h.number] as never };
  }
  return { players, holes: HOLES, inputs, seed: opts.seed ?? 'seed-1', predictions: opts.predictions, withdrawals: opts.withdrawals };
}

function conservation(res: ReturnType<typeof compute>) {
  const total = Object.values(res.balances).reduce((s, x) => s + x, 0);
  expect(Math.abs(total)).toBeLessThan(1e-9); // 모든 계정 합 = 0 (SYSTEM 음수)
  for (const k of ['POOL', 'EVENT_POOL', 'PENALTY_POOL']) expect(res.balances[k]).toBeGreaterThanOrEqual(0);
}
const cfg = (slots: GameConfig['slots'], p: Partial<GameConfig> = {}) => baseConfig({ ...p, slots });

describe('스킨스', () => {
  it('4명 18홀 개별 포인트 스킨스 + 이월', () => {
    const c = cfg([slot('skins', '스킨스', { kind: 'skins', mode: 'perOpponent', holeValue: 5, tie: 'carry', lastHole: 'split', basis: 'gross' }, 'main')]);
    // 1홀 A 버디, 2홀 A·B 동점(이월), 3홀 C 버디(10G), 4~18 전원 파(이월 누적, 마지막 홀 미배분)
    const r = compute(c, mkRound({ 1: [3, 4, 4, 4], 2: [3, 3, 4, 4], 3: [4, 4, 2, 4] }));
    expect(r.finished).toBe(true);
    expect(r.balances.A).toBe(105);
    expect(r.balances.B).toBe(85);
    expect(r.balances.C).toBe(125);
    expect(r.balances.D).toBe(85);
    conservation(r);
  });
  it('동일 입력 → 동일 결과(결정론)', () => {
    const c = composeGames(['skins_pool', 'oppa33h', 'cards5'], { players: FOUR, holes: HOLES, seed: 's' });
    const round = mkRound({ 1: [3, 4, 5, 6], 5: [4, 4, 7, 3] }, { events: { 1: { C: { OB: 1 } } } });
    expect(JSON.stringify(compute(c, round))).toBe(JSON.stringify(compute(c, round)));
  });
  it('최대 이월 횟수 제한 → 초과 시 무승부', () => {
    const c = cfg([slot('s', 's', { kind: 'skins', mode: 'perOpponent', holeValue: 5, tie: 'carry', maxCarry: 2, lastHole: 'split', basis: 'gross' }, 'main')]);
    const r = compute(c, mkRound({ 4: [3, 4, 4, 4] }));
    // 1,2홀 이월(2회) → 3홀은 한도 도달로 무승부·이월 리셋 → 4홀 A 5G×3
    expect(r.balances.A).toBe(115);
  });
  it('공동 풀 스킨스(프리셋 A): 풀 잔액 보존, 마지막 홀 공동 시상, 이벤트 풀', () => {
    const c = composeGames(['skins_pool'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 4, 4], 3: [4, 2, 3, 4] }, { events: { 3: { C: { NEAREST: 1 } } } }));
    // 1홀 A 20, 2홀 이월, 3홀 B 40, C 니어 10, 4~18 이월 300 → 4명 75씩, 이벤트 잔여 30 → 7씩 + 2 소멸
    expect(r.balances.A).toBe(102);
    expect(r.balances.B).toBe(122);
    expect(r.balances.C).toBe(92);
    expect(r.balances.D).toBe(82);
    expect(r.burned).toBe(2);
    expect(r.balances.POOL).toBe(0);
    conservation(r);
  });
  it('마지막 홀 미배분(소멸) 처리', () => {
    const c = composeGames(['skins_pool'], { players: FOUR, holes: HOLES, seed: 's' });
    (c.slots[0].comp as any).lastHole = 'burn';
    c.poolLeftover = 'burn';
    const r = compute(c, mkRound());
    expect(r.burned).toBe(400);
    expect(r.balances.A).toBe(0);
    conservation(r);
  });
  it('공동 풀 소진: 시상액이 풀을 넘으면 잔액까지만 지급 + 검증 경고', () => {
    const c = composeGames(['skins_pool'], { players: FOUR, holes: HOLES, seed: 's' });
    (c.slots[0].comp as any).holeValue = 100;
    expect(validateConfig(c, FOUR).some((x) => x.level === 'error' && x.text.includes('초과'))).toBe(true);
    const over: Record<number, number[]> = {};
    for (let h = 1; h <= 5; h++) over[h] = [3, 5, 5, 5];
    const r = compute(c, mkRound(over));
    expect(r.balances.A).toBe(370); // 일반 풀 360G까지만 + 종료 시 이벤트 풀 잔여 40G 균등 10G
    expect(r.ledger.some((e) => e.note.includes('풀 잔액 한도'))).toBe(true);
    conservation(r);
  });
  it('팀 스킨스(기여도 60:40)', () => {
    const c = composeGames(['team_skins'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 4, 5] }, { upto: 1 }));
    expect(r.ledger.filter((e) => e.type === 'award').map((e) => [e.to, e.amount])).toEqual([['A', 12], ['B', 8]]);
  });
});

describe('팀전·편성', () => {
  it('고정팀 2:2 스크라치(베스트+워스트)', () => {
    const c = composeGames(['team_scratch'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [4, 5, 5, 6] }, { upto: 1 }));
    expect(r.balances.A).toBe(106);
    expect(r.balances.B).toBe(106);
    expect(r.balances.C).toBe(94);
    expect(r.balances.D).toBe(94);
  });
  it('3홀 교체: 각 파트너와 2번씩, 6개 미니 매치', () => {
    const c = composeGames(['rot3'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound());
    const sched = [1, 4, 7, 10, 13, 16].map((h) => r.teamsByHole[h]);
    expect(Object.values(partnerMatrix(sched)).every((v) => v === 2)).toBe(true);
    expect(r.teamsByHole[1]).toEqual([['A', 'B'], ['C', 'D']]);
    expect(r.teamsByHole[4]).toEqual([['A', 'C'], ['B', 'D']]);
    expect(r.teamsByHole[7]).toEqual([['A', 'D'], ['B', 'C']]);
  });
  it('6홀 교체: 3조합 각 1번', () => {
    const r = compute(composeGames(['rot6'], { players: FOUR, holes: HOLES, seed: 's' }), mkRound());
    expect(Object.values(partnerMatrix([1, 7, 13].map((h) => r.teamsByHole[h]))).every((v) => v === 1)).toBe(true);
  });
  it('뽑기: 같은 시드 = 같은 편성(조작 불가), 기록 보존', () => {
    const c = composeGames(['ppopgi'], { players: FOUR, holes: HOLES, seed: 's' });
    const a = compute(c, mkRound({}, { seed: 'X' }));
    const b = compute(c, mkRound({}, { seed: 'X' }));
    expect(a.teamsByHole).toEqual(b.teamsByHole);
    expect(a.rngLog.length).toBe(18);
    const other = compute(c, mkRound({}, { seed: 'Y' }));
    expect(JSON.stringify(other.teamsByHole)).not.toBe(JSON.stringify(a.teamsByHole));
  });
  it('신라스베이거스: 직전 홀 1·4위 vs 2·3위', () => {
    const c = composeGames(['vegas_new'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 5, 6] }, { upto: 2 }));
    expect(r.teamsByHole[2]).toEqual([['A', 'D'], ['B', 'C']]);
  });
  it('좌탄우탄(수동 편성) 미입력 홀은 무효', () => {
    const c = composeGames(['jwatan'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 5, 5, 5], 2: [3, 5, 5, 5] }, { upto: 2, manualTeams: { 2: [['A', 'C'], ['B', 'D']] } }));
    expect(r.reports[0].lines[0].text).toContain('무효');
    expect(r.teamsByHole[2]).toEqual([['A', 'C'], ['B', 'D']]);
  });
  it('해외식 라스베이거스 숫자·버디 뒤집기', () => {
    expect(vegasNumber(5, 4)).toBe(45);
    expect(vegasNumber(4, 10)).toBe(410);
    expect(vegasNumber(5, 6, true)).toBe(65);
    const c = composeGames(['vegas'], { players: FOUR, holes: HOLES, seed: 's' });
    // 1홀 파4: A3(버디)·B5 = 35, C5·D6 → 뒤집혀 65 → 30점
    const r = compute(c, mkRound({ 1: [3, 5, 5, 6] }, { upto: 1 }));
    expect(r.balances.A).toBe(120);
    expect(r.balances.C).toBe(80);
  });
  it('기권: 팀 게임은 기권 홀부터 무효, 개인 게임은 계속', () => {
    const c = composeGames(['team_scratch', 'skins'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 12: [3, 5, 5, 0] }, { withdrawals: { D: 10 } }));
    expect(r.finished).toBe(true);
    expect(r.reports[9].lines.some((l) => l.text.includes('무효'))).toBe(true);
    expect(r.totals.D.holes).toBe(9);
    conservation(r);
  });
});

describe('개인 특수 게임', () => {
  it('369: 6구간 × 60G = 360G 시상, 동점 분할', () => {
    const c = composeGames(['369'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 5, 5] }));
    const awards = r.ledger.filter((e) => e.slot.startsWith('369') && e.type === 'award');
    // 구간1: A 30, B 20, C·D 공동3위 10 → 5씩 / 나머지 구간 전원 동점: 60 → 15씩
    expect(r.balances.A).toBe(30 + 15 * 5 + 10); // + 이벤트 풀 40 → 10씩
    expect(awards.reduce((s, e) => s + e.amount, 0)).toBe(360);
    conservation(r);
  });
  it('1:3 후세인: 주인공 순번 회전', () => {
    const c = composeGames(['hussein13'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 4, 3], 2: [5, 3, 4, 4] }, { upto: 2 }));
    // 1홀 A 주인공: B·C에게 승(+4), D 무 / 2홀 B 주인공: A·C·D에게 승 → B +6
    expect(r.balances.A).toBe(100 + 4 - 2);
    expect(r.balances.B).toBe(100 - 2 + 6);
  });
  it('어니스트 존: 오차 순위 + 정확 일치 보너스', () => {
    const c = composeGames(['honest'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({}, { predictions: { A: 72, B: 80, C: 70, D: 75 } })); // 전원 72타
    expect(r.balances.A).toBe(100 + 30 + 10);
    expect(r.balances.C).toBe(120); // 오차 2
    expect(r.balances.D).toBe(110); // 오차 3
    expect(r.balances.B).toBe(100);
  });
  it('신페리오 공식: 숨김 12홀 합 60 → HC 14.4', () => {
    expect(peoriaHandicap(60, 12, 72, 36)).toBe(14.4);
    expect(peoriaHandicap(48, 12, 72, 36)).toBe(0);
    const hidden = pickHiddenHoles(HOLES, 'x', 'newPeoria');
    expect(hidden.length).toBe(12);
    expect(hidden.reduce((s, h) => s + HOLES[h - 1].par, 0)).toBe(48);
  });
  it('핸디캡 배분(SI)', () => {
    expect(strokesReceived(18, { number: 1, par: 4, si: 18 })).toBe(1);
    expect(strokesReceived(20, { number: 1, par: 4, si: 2 })).toBe(2);
    expect(strokesReceived(20, { number: 1, par: 4, si: 3 })).toBe(1);
  });
  it('나소: 전반·후반·전체 정산', () => {
    const c = composeGames(['nassau'], { players: [P('A'), P('B')], holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4], 12: [5, 4] }, { players: [P('A'), P('B')] }));
    // 전반 A 1UP(+5), 후반 B 1UP(B+5), 전체 동률
    expect(r.balances.A).toBe(100);
  });
  it('울프: 파트너 선택 / 론 울프', () => {
    const c = composeGames(['wolf'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [4, 5, 3, 5], 2: [5, 3, 5, 5] }, { upto: 2, wolf: { 1: 'C', 2: 'LONE' } }));
    // 1홀 울프 A+C(3) vs B+D(5) → A·C +2 / 2홀 론울프 B 3 vs 최고 5 → B +4×3
    expect(r.balances.A).toBe(100 + 2 - 4);
    expect(r.balances.B).toBe(100 - 2 + 12);
  });
  it('래빗·스네이크', () => {
    const c = composeGames(['rabbit', 'snake'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 2: [3, 4, 4, 4] }, { putts: { 3: [2, 3, 2, 2], 5: [2, 2, 3, 2] } }));
    // 래빗: A가 2홀에서 포획, 9홀까지 보유 → 각 5G / 스네이크: B→C, 3퍼트 2회 → C 4G 차감(풀) → 종료 시 균등 1G
    expect(r.ledger.some((e) => e.note.includes('래빗') && e.to === 'A' && e.amount === 5)).toBe(true);
    expect(r.ledger.find((e) => e.note.includes('스네이크'))!.amount).toBe(4);
  });
});

describe('페널티·OECD·카드·보너스', () => {
  it('오빠삼삼해: 여러 페널티 동시 발생 + 홀당 상한 5G', () => {
    const c = composeGames(['oppa33h'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [8, 4, 4, 4] }, { upto: 1, putts: { 1: [3, 2, 2, 2] }, events: { 1: { A: { OB: 1, BUNKER: 1, HAZARD: 1 } } } }));
    // OB2+벙커1+3퍼트1+트리플2+해저드2 = 8 → 상한 5
    expect(r.balances.A).toBe(95);
    expect(r.balances.POOL).toBe(5);
  });
  it('중복 페널티 옵션: 같은 이벤트 횟수 반영 / 가장 큰 것만 / 홀당 최초 1회', () => {
    const mk = (o: object) => cfg([slot('p', 'p', { kind: 'penalty', preset: 'x', items: [{ code: 'OB', value: 2 }, { code: 'BUNKER', value: 1 }], perHoleFirstOnly: false, countRepeats: false, mostSevereOnly: false, destination: 'burn', target: { type: 'all' }, ...o })]);
    const round = mkRound({}, { upto: 1, events: { 1: { A: { OB: 2, BUNKER: 1 } } } });
    expect(compute(mk({}), round).balances.A).toBe(97);
    expect(compute(mk({ countRepeats: true }), round).balances.A).toBe(95);
    expect(compute(mk({ mostSevereOnly: true }), round).balances.A).toBe(98);
    expect(compute(mk({ perHoleFirstOnly: true }), round).balances.A).toBe(98);
  });
  it('G7: 나무·카트도로 포함', () => {
    const r = compute(composeGames(['g7'], { players: FOUR, holes: HOLES, seed: 's' }), mkRound({}, { upto: 1, events: { 1: { B: { TREE: 1, CARTPATH: 1 } } } }));
    expect(r.balances.B).toBe(98);
  });
  it('OECD: 본전 초과자에게만 적용 → 다시 본전 이하가 되면 해제', () => {
    const c = composeGames(['skins', 'oecd'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [4, 3, 4, 4], 2: [3, 4, 4, 4], 3: [5, 4, 4, 3], 4: [5, 4, 4, 3], 5: [5, 4, 4, 3] }, {
      upto: 6, events: { 1: { A: { OB: 1 } }, 3: { A: { OB: 1 } }, 6: { A: { OB: 1 } } },
    }));
    const pen = r.ledger.filter((e) => e.type === 'penalty');
    // 1홀: A 본전(100) → 미적용. 3홀 시작 A 110 → 적용. 6홀 시작 A 93 → 해제
    expect(pen.map((e) => e.hole)).toEqual([3]);
    expect(r.reports[0].lines.some((l) => l.text.includes('적용 대상 아님'))).toBe(true);
  });
  it('OECD 구간 지정(10~18홀만)', () => {
    const c = composeGames(['oppa33h'], { players: FOUR, holes: HOLES, seed: 's' });
    (c.slots[0].comp as any).target = { type: 'all', fromHole: 10 };
    const r = compute(c, mkRound({}, { events: { 5: { A: { OB: 1 } }, 11: { A: { OB: 1 } } } }));
    expect(r.ledger.filter((e) => e.type === 'penalty').map((e) => e.hole)).toEqual([11]);
  });
  it('5장의 카드: 이동·버디 반납·종료 정산', () => {
    const c = composeGames(['cards5'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 4: [5, 4, 5, 5] }, { events: { 1: { A: { OB: 1 } }, 2: { B: { OB: 1 }, C: { BUNKER: 1 } } } }));
    const ob = r.cards.find((x) => x.code === 'OB')!;
    expect(ob.history.map((h) => [h.hole, h.to])).toEqual([[1, 'A'], [2, 'B'], [4, null]]);
    expect(ob.holder).toBe(null);
    expect(r.cards.find((x) => x.code === 'BUNKER')!.holder).toBe('C');
    // C만 벙커 카드 5G 차감 → 풀 → 종료 시 균등 1G씩, 1G 소멸
    expect(r.ledger.filter((e) => e.type === 'card').map((e) => [e.from, e.amount])).toEqual([['C', 5]]);
    conservation(r);
  });
  it('보너스 중복: 버디·첫 버디·바운스 백 동시, 이글은 버디로 중복 지급 안 함', () => {
    const c = cfg([slot('b', 'b', { kind: 'bonus', items: [{ code: 'BIRDIE', value: 3 }, { code: 'FIRST_BIRDIE', value: 5 }, { code: 'BOUNCE_BACK', value: 2 }, { code: 'EAGLE', value: 10 }], source: 'issue' })]);
    const r = compute(c, mkRound({ 1: [5, 4, 4, 4], 2: [3, 4, 4, 2] }, { upto: 2 }));
    expect(r.balances.A).toBe(110); // 버디3 + 첫버디5 + 바운스백2
    expect(r.balances.D).toBe(115); // 이글10 + 첫 버디(버디 이상)5, 버디 보너스는 중복 지급 안 함
    expect(r.issued).toBe(400 + 25);
  });
});

describe('보호·상한·정정·누락', () => {
  it('포인트 차감 상한: 홀당·라운드', () => {
    const c = composeGames(['tadang_hole'], { players: FOUR, holes: HOLES, seed: 's' });
    c.perHoleLossCap = 4; c.roundLossCap = 6;
    const r = compute(c, mkRound({ 1: [4, 4, 4, 9], 2: [4, 4, 4, 9] }, { upto: 2 }));
    // D: 홀당 9G 요청 → 4 / 2홀: 라운드 잔여 2
    expect(r.balances.D).toBe(94);
    conservation(r);
  });
  it('0G 보호', () => {
    const c = composeGames(['tadang_hole'], { players: FOUR, holes: HOLES, seed: 's' });
    c.startGold = 3; c.floor = 'zero';
    const r = compute(c, mkRound({ 1: [4, 4, 4, 9] }, { upto: 1 }));
    expect(r.balances.D).toBe(0);
    expect(Object.values(r.balances).every((v) => v >= -12)).toBe(true);
  });
  it('홀 누락: 연속 입력된 홀까지만 계산', () => {
    const round = mkRound();
    delete round.inputs[5];
    const r = compute(composeGames(['skins'], { players: FOUR, holes: HOLES, seed: 's' }), round);
    expect(r.computedThrough).toBe(4);
    expect(r.incompleteHole).toBe(5);
    expect(r.finished).toBe(false);
  });
  it('스코어 정정 → 전체 재계산 결과가 처음부터 입력한 결과와 동일', () => {
    const c = composeGames(['skins', 'cards5', 'oppa33h'], { players: FOUR, holes: HOLES, seed: 's' });
    const r1 = mkRound({ 2: [3, 4, 4, 4] }, { events: { 2: { B: { OB: 1 } } } });
    const r2 = JSON.parse(JSON.stringify(r1));
    r2.inputs[2].scores.A.strokes = 4; // 정정
    const fresh = mkRound({ 2: [4, 4, 4, 4] }, { events: { 2: { B: { OB: 1 } } } });
    expect(JSON.stringify(compute(c, r2))).toBe(JSON.stringify(compute(c, fresh)));
  });
  it('중복 시상 방지: 홀·구성요소별 award가 한 번만', () => {
    const c = composeGames(['skins_pool', 'nearest'], { players: FOUR, holes: HOLES, seed: 's' });
    const r = compute(c, mkRound({ 1: [3, 4, 4, 4] }));
    const awards = r.ledger.filter((e) => e.type === 'award' && e.hole === 1);
    expect(awards.length).toBe(1);
  });
});

describe('복합 게임 · 카탈로그 · 시뮬레이션', () => {
  it('복합 게임 예시들이 생성·계산되고 GOLD가 보존된다', () => {
    const combos = [['skins', 'oppa33h', 'nearest'], ['team_scratch', 'rot3', 'bounce'], ['369', 'oecd', 'honest'], ['vegas_new', 'cards5'], ['best_ball', 'g7', 'bounce'], ['stroke', 'least_putt', 'target']];
    for (const ids of combos) {
      const c = composeGames(ids, { players: FOUR.map((p, i) => ({ ...p, handicap: i * 6 })), holes: HOLES, seed: 's' });
      const r = compute(c, mkRound({ 1: [3, 5, 6, 7], 7: [4, 3, 6, 5] }, { events: { 1: { D: { OB: 1, NEAREST: 1 } } }, predictions: { A: 72, B: 80, C: 85, D: 90 } }));
      expect(r.finished).toBe(true);
      conservation(r);
    }
  });
  it('엔진 구현 게임 30개 이상, 모두 빌드 가능', () => {
    const engine = GAMES.filter((x) => x.implementation === 'engine');
    expect(engine.length).toBeGreaterThanOrEqual(30);
    for (const d of engine) {
      const players = d.maxPlayers === 3 ? FOUR.slice(0, 3) : d.id === 'nassau' ? FOUR : FOUR;
      const c = composeGames([d.id], { players: players.map((p, i) => ({ ...p, gender: i % 2 ? 'F' : 'M', handicap: i * 5 })), holes: HOLES, seed: 's' });
      const r = compute(c, mkRound({}, { players, wolf: Object.fromEntries(HOLES.map((h) => [h.number, 'LONE'])), manualTeams: Object.fromEntries(HOLES.map((h) => [h.number, [['A', 'B'], ['C', 'D']]])) }));
      expect(r.finished, d.id).toBe(true);
      conservation(r);
    }
  });
  it('미검증 게임은 반드시 미검증 표시, 설명 전용 게임은 build 없음', () => {
    for (const d of GAMES) if (d.implementation === 'description') expect(d.build).toBeUndefined();
    expect(GAMES_BY_ID.jopok.verification).toBe('kr-unverified');
    expect(GAMES_BY_ID.vegas_kr.id).not.toBe(GAMES_BY_ID.vegas.id);
  });
  it('호환성 검사: 3명에게 팀 게임 → 오류', () => {
    const c = composeGames(['team_scratch'], { players: FOUR.slice(0, 3), holes: HOLES, seed: 's' });
    expect(validateConfig(c, FOUR.slice(0, 3)).some((x) => x.level === 'error')).toBe(true);
  });
  it('페널티 예상 범위', () => {
    const c = composeGames(['oppa33h'], { players: FOUR, holes: HOLES, seed: 's' });
    const pr = penaltyRange(c);
    expect(pr.perHoleMax).toBe(5);
  });
  it('시뮬레이션 실행', () => {
    const c = composeGames(['skins'], { players: FOUR, holes: HOLES, seed: 's' });
    const s = simulate(c, FOUR, HOLES, 20);
    expect(s.reduce((a, x) => a + x.avg, 0)).toBeGreaterThan(390);
  });
});

describe('공동 비용 분담 · 동기화', () => {
  it('분담 합계가 비용 합계와 정확히 일치(원 단위)', () => {
    const r = settleExpenses(['A', 'B', 'C'], [
      { id: '1', label: '캐디피', amount: 150000, payer: 'A', split: 'equal', participants: [] },
      { id: '2', label: '식사', amount: 100000, payer: 'B', split: 'equal', participants: [] },
      { id: '3', label: '음료', amount: 10000, payer: 'C', split: 'ratio', participants: [], ratios: { A: 1, B: 2 } },
      { id: '4', label: '대리', amount: 25000, payer: 'C', split: 'assigned', participants: [], assignedTo: 'C' },
    ]);
    expect(r.errors).toEqual([]);
    expect(Object.values(r.shares).reduce((s, x) => s + x, 0)).toBe(285000);
    expect(r.transfers.reduce((s, t) => s + t.amount, 0)).toBe(Object.values(r.balance).filter((x) => x > 0).reduce((s, x) => s + x, 0));
    expect(allocate(100000, { A: 1, B: 1, C: 1 })).toEqual({ A: 33334, B: 33333, C: 33333 });
  });
  it('오프라인 입력 병합: 최종 수정 우선, 충돌 감지', () => {
    const l = { '1:A': { value: { strokes: 4 }, updatedAt: 10, by: 'host' } };
    const rm = { '1:A': { value: { strokes: 5 }, updatedAt: 12, by: 'guest' }, '1:B': { value: { strokes: 3 }, updatedAt: 5, by: 'guest' } };
    const { merged, conflicts } = mergeCells(l, rm);
    expect(merged['1:A'].value.strokes).toBe(5);
    expect(merged['1:B'].value.strokes).toBe(3);
    expect(conflicts.length).toBe(1);
  });
});

describe('특별 멀리건(GOLD)', () => {
  it('쓴 횟수 × 가격만큼 공동 풀로, 합계 보존', () => {
    const c = cfg([specialMulliganSlot(10)], { poolLeftover: 'burn' });
    const r = mkRound({}, { upto: 3, events: { 2: { A: { SPECIAL_MULLIGAN: 2 } }, 3: { B: { SPECIAL_MULLIGAN: 1 } } } });
    const res = compute(c, r);
    conservation(res);
    expect(res.balances.A).toBe(100 - 20);
    expect(res.balances.B).toBe(100 - 10);
    expect(res.balances.C).toBe(100);
  });
  it('일반 멀리건 기록은 특별 멀리건 요금과 무관', () => {
    const res = compute(cfg([specialMulliganSlot(10)]), mkRound({}, { upto: 2, events: { 1: { A: { MULLIGAN: 2 } } } }));
    conservation(res);
    expect(res.balances.A).toBe(res.balances.B);
  });
});

describe('한국식 배판', () => {
  const tadang = () => composeGames(['tadang_hole'], { players: FOUR, holes: HOLES, seed: 's' });
  const BP = { birdie: true, triplePlus: true, allTie: true, par3: false, stack: true, maxMult: 8 };
  const h2 = (bapan?: typeof BP, sc: Record<number, number[]> = {}) => {
    const c = { ...tadang(), bapan };
    const r = compute(c, mkRound(sc, { upto: 3 }));
    conservation(r);
    return r;
  };
  it('직전 홀 버디 → 다음 홀 홀 승부 2배', () => {
    const sc = { 1: [3, 4, 4, 4], 2: [4, 5, 4, 6] };
    const off = h2(undefined, sc), on = h2(BP, sc);
    for (const p of ['A', 'B', 'C', 'D']) expect(on.reports[1].deltas[p]).toBeCloseTo(off.reports[1].deltas[p] * 2);
    expect(on.reports[0].deltas.A).toBe(off.reports[0].deltas.A); // 1번 홀은 그대로
    expect(on.bapanByHole[2]).toEqual({ mult: 2, why: ['1번 홀 버디'] });
    expect(on.reports[1].lines.some((l) => l.slot === 'bapan')).toBe(true);
  });
  it('끄면 배판 없음, 전원 동타면 다음 홀 2배', () => {
    const sc = { 1: [4, 4, 4, 4], 2: [4, 5, 4, 6] };
    expect(h2({ ...BP, allTie: false }, sc).bapanByHole[2]).toBeUndefined();
    expect(h2(BP, sc).bapanByHole[2].mult).toBe(2);
  });
  it('조건 중첩: 쌓기면 4배, 아니면 2배, 최대 배수 제한', () => {
    const sc = { 1: [3, 4, 4, 7], 2: [4, 5, 4, 6] };
    const off = h2(undefined, sc);
    const st = h2(BP, sc);
    expect(st.bapanByHole[2].mult).toBe(4);
    expect(st.reports[1].deltas.D).toBeCloseTo(off.reports[1].deltas.D * 4);
    expect(h2({ ...BP, stack: false }, sc).bapanByHole[2].mult).toBe(2);
    expect(h2({ ...BP, maxMult: 2 }, sc).bapanByHole[2].mult).toBe(2);
  });
  it('트리플 배판: 숏홀은 더블보기(따블), 미들·롱홀은 트리플보기부터', () => {
    const only = { birdie: false, triplePlus: true, allTie: false, par3: false, stack: false, maxMult: 2 };
    const i3 = HOLES.findIndex((h) => h.par === 3), i4 = HOLES.findIndex((h, i) => h.par === 4 && i > 0 && i < 16);
    const at = (i: number, d: number) => {
      const c = { ...tadang(), bapan: only };
      const p = HOLES[i].par;
      return compute(c, mkRound({ [HOLES[i].number]: [p + d, p, p + 1, p] }, { upto: HOLES[i + 1].number })).bapanByHole[HOLES[i + 1].number];
    };
    expect(at(i3, 2)?.why).toEqual([`${HOLES[i3].number}번 홀 숏홀 따블 이상`]);
    expect(at(i3, 1)).toBeUndefined();
    expect(at(i4, 2)).toBeUndefined();
    expect(at(i4, 3)?.why).toEqual([`${HOLES[i4].number}번 홀 트리플 이상`]);
  });
  it('파3 홀은 그 홀 자체가 배판', () => {
    expect(HOLES[2].par).toBe(3);
    const sc = { 3: [3, 4, 3, 5] };
    const off = h2(undefined, sc), on = h2({ ...BP, birdie: false, allTie: false, triplePlus: false, par3: true }, sc);
    expect(on.bapanByHole[3].why).toEqual(['파3 홀']);
    expect(on.reports[2].deltas.D).toBeCloseTo(off.reports[2].deltas.D * 2);
  });
  it('스킨스도 배판 적용, 보너스·벌칙은 그대로', () => {
    const c = composeGames(['skins'], { players: FOUR, holes: HOLES, seed: 's' });
    const sc = { 1: [3, 4, 4, 4], 2: [3, 4, 5, 5] };
    const off = compute(c, mkRound(sc, { upto: 2 })), on = compute({ ...c, bapan: BP }, mkRound(sc, { upto: 2 }));
    conservation(on);
    expect(on.reports[1].deltas.A).toBeCloseTo(off.reports[1].deltas.A * 2);
  });
  it('이월분은 원래 홀 배수를 유지(배판 홀 판돈만 2배)', () => {
    const c = { ...composeGames(['skins'], { players: FOUR, holes: HOLES, seed: 's' }), bapan: { ...BP, triplePlus: false, par3: false } };
    const P = (h: number, d: number[]) => d.map((x) => HOLES[h - 1].par + x);
    // 1홀 A 버디(→2홀 배판) · 2홀 A·B 동타(배판 10G 이월) · 3홀 전원 동타(5G 더해 15G 이월, →4홀 배판) · 4홀 A 승: 10 + 15 = 25G
    const sc = { 1: P(1, [-1, 0, 0, 0]), 2: P(2, [0, 0, 1, 1]), 3: P(3, [0, 0, 0, 0]), 4: P(4, [-1, 0, 0, 0]) };
    const r = compute(c, mkRound(sc, { upto: 4 }));
    conservation(r);
    expect(c.slots[0].comp).toMatchObject({ kind: 'skins', holeValue: 5, mode: 'perOpponent' });
    expect(r.bapanByHole[2]?.mult).toBe(2);
    expect(r.bapanByHole[3]).toBeUndefined();
    expect(r.bapanByHole[4]?.mult).toBe(2);
    expect(r.reports[3].deltas.A).toBe(75);
    expect(r.reports[3].deltas.B).toBe(-25);
  });
  it('나소 정산은 배판과 무관', () => {
    const c = composeGames(['nassau'], { players: FOUR, holes: HOLES, seed: 's' });
    const sc = { 8: HOLES.slice(7, 8).flatMap((h) => [h.par - 1, h.par, h.par, h.par]) };
    const off = compute(c, mkRound(sc, { upto: 9 })), on = compute({ ...c, bapan: BP }, mkRound(sc, { upto: 9 }));
    conservation(on);
    expect(on.bapanByHole[9]?.mult).toBe(2);
    expect(on.reports[8].deltas).toEqual(off.reports[8].deltas);
    expect(on.reports[8].deltas.A).toBe(15);
  });
});

describe('2026-12 추가 게임', () => {
  const THREE = [P('A'), P('B'), P('C')];
  it('나인스 5-3-1: 홀 순위대로 5·3·1G, 동타는 분할', () => {
    const c = composeGames(['nines'], { players: THREE, holes: HOLES, seed: 's' });
    const res = compute(c, mkRound({ 1: [3, 4, 5], 2: [4, 4, 5] }, { players: THREE, upto: 2 }));
    // 1홀 A5 B3 C1, 2홀 A·B 공동 1위 (5+3)/2=4씩, C1
    expect(res.reports[0].deltas).toMatchObject({ A: 5, B: 3, C: 1 });
    expect(res.reports[1].deltas).toMatchObject({ A: 4, B: 4, C: 1 });
    conservation(res);
  });
  it('아우디(4연속 파)·올림픽(5연속 파) 보너스는 정확히 4·5번째 홀에서', () => {
    const c = composeGames(['audi'], { players: FOUR, holes: HOLES, seed: 's' });
    // A: 1~5홀 파, B: 3홀 보기로 연속 끊김
    const p3 = HOLES[2].par;
    const res = compute(c, mkRound({ 3: [p3, p3 + 1, p3, p3] }, { upto: 5 }));
    const audiOf = (h: number, p: string) => res.reports.find((r) => r.hole === h)!.deltas[p] ?? 0;
    expect(audiOf(4, 'A')).toBe(10);
    expect(audiOf(5, 'A')).toBe(20);
    expect(audiOf(4, 'B')).toBe(0);
    expect(audiOf(5, 'B')).toBe(0);
    conservation(res);
  });
  it('트래시: 버디는 다른 3명 각자에게서 2G', () => {
    const c = composeGames(['trash'], { players: FOUR, holes: HOLES, seed: 's' });
    const res = compute(c, mkRound({ 1: [3, 4, 4, 4] }, { upto: 1 }));
    expect(res.reports[0].deltas).toMatchObject({ A: 6, B: -2, C: -2, D: -2 });
  });
});

import { ceremonyData } from '../src/ui/Ceremony';
describe('시상식 형식', () => {
  const round = (ids: string[], data: RoundData) => ({ id: 'r', config: composeGames(ids, { players: data.players, holes: HOLES, seed: 's' }), data, status: 'done' } as never);
  it('고정 2:2 팀전은 팀 시상, 1:3은 독고다이, 스킨스는 개인', () => {
    const data = mkRound({ 1: [3, 4, 5, 5] });
    const t = round(['team_scratch'], data); const rt = ceremonyData(t, compute((t as { config: GameConfig }).config, data));
    expect(rt.kind).toBe('team'); expect(rt.winners.sort()).toEqual(['A', 'B']);
    const l = round(['hussein13'], data); expect(ceremonyData(l, compute((l as { config: GameConfig }).config, data)).kind).toBe('lone');
    const s = round(['skins'], data); const rs = ceremonyData(s, compute((s as { config: GameConfig }).config, data));
    expect(rs.kind).toBe('solo'); expect(rs.winners).toEqual(['A']);
  });
});

import { teamBoard } from '../src/lib/highlights';
describe('2:2 누적 팀 점수판', () => {
  it('고정팀: 누적 타수·홀 승수·무승부·팀 GOLD', () => {
    const c = composeGames(['team_scratch'], { players: FOUR, holes: HOLES, seed: 's' });
    const p = (i: number) => HOLES[i].par;
    const data = mkRound({ 1: [p(0) - 1, p(0), p(0), p(0)], 2: [p(1), p(1), p(1) - 1, p(1)] }, { upto: 3 });
    const res = compute(c, data);
    const b = teamBoard(HOLES, data.inputs, res.teamsByHole, res.reports, res.balances)!;
    expect(b.fixed).toBe(true);
    expect(b.teams[0].slice().sort()).toEqual(['A', 'B']);
    expect(b.holes).toBe(3);
    expect(b.strokes[0]).toBe(2 * (p(0) + p(1) + p(2)) - 1);
    expect(b.wins).toEqual([1, 1]); expect(b.halves).toBe(1);
    expect(b.gold[0] + b.gold[1]).toBeCloseTo(FOUR.reduce((s, x) => s + res.balances[x.id], 0));
  });
  it('3홀 교체 게임은 fixed=false', () => {
    const c = composeGames(['rot3'], { players: FOUR, holes: HOLES, seed: 's' });
    const data = mkRound({}, { upto: 4 });
    const res = compute(c, data);
    expect(teamBoard(HOLES, data.inputs, res.teamsByHole, res.reports, res.balances)!.fixed).toBe(false);
  });
});

import { playerStats, achievements, roundMvp, personalHighlights } from '../src/lib/stats';
describe('개인 통계·배지·MVP', () => {
  const mk = (id: string, over: Record<number, number[]>, t: number) => ({ id, status: 'done', startedAt: t, createdAt: t, config: composeGames(['skins'], { players: FOUR, holes: HOLES, seed: 's' }), data: mkRound(over) });
  it('18홀 완주 통계·연승·배지', () => {
    const p1 = HOLES[0].par;
    const rs = [mk('r1', { 1: [p1 - 1, p1, p1, p1] }, 1), mk('r2', { 1: [p1 - 2, p1, p1, p1] }, 2), mk('r3', {}, 3)];
    const st = playerStats(rs);
    const a = st.find((s) => s.name === 'A')!;
    expect(a.rounds).toBe(3); expect(a.full).toBe(3);
    const par = HOLES.reduce((s, h) => s + h.par, 0);
    expect(a.best).toBe(par - 2); expect(a.birdies).toBe(1); expect(a.eagles).toBe(1);
    expect(a.wins).toBe(3); expect(a.bestWinStreak).toBe(3); // r3 전원 동률 → 공동 1위
    const ach = achievements(a);
    expect(ach.find((x) => x.id === 'eagle')!.got).toBe(true);
    expect(ach.find((x) => x.id === 'win3')!.got).toBe(true);
    expect(ach.find((x) => x.id === 'r10')!.progress).toBe('3/10');
    const mvp = roundMvp(rs[1]); expect(mvp?.id).toBe('A');
    expect(personalHighlights(rs[1].data, 'A')[0].badge.text).toContain('이글');
  });
});

describe('5인 라운딩', () => {
  it('5명 허용 게임은 모두 오류 없이 계산되고 GOLD 합계가 보존된다', async () => {
    const { GAMES, composeGames: cg } = await import('../src/engine/catalog');
    const { validateConfig: vc, defaultHoles: dh } = await import('../src/engine/composer');
    const players = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, name: id, handicap: 8 + i * 4 }));
    const holes = dh();
    const inputs: RoundData['inputs'] = {};
    holes.forEach((h, i) => { inputs[h.number] = { scores: Object.fromEntries(players.map((p, j) => [p.id, { strokes: h.par + ((i * 7 + j * 3) % 4) - 1, putts: 2 }])) }; });
    const five = GAMES.filter((g) => g.implementation === 'engine' && g.maxPlayers >= 5);
    expect(five.length).toBeGreaterThan(30);
    for (const g of five) {
      const solo = cg([g.id], { players, holes, seed: 's' });
      const ids = solo.slots.some((s) => s.role === 'main') ? [g.id] : ['stroke', g.id];
      const config = cg(ids, { players, holes, seed: 's' });
      expect(vc(config, players).filter((c) => c.level === 'error'), g.id).toEqual([]);
      const res = compute(config, { players, holes, inputs, seed: 's', predictions: Object.fromEntries(players.map((p) => [p.id, 85])) });
      const sum = Object.values(res.balances).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum), g.id).toBeLessThan(1e-9);
      for (const p of players) expect(Number.isFinite(res.balances[p.id]), g.id).toBe(true);
    }
  });
  it('2:2 팀 게임과 울프는 5명에서 선택되지 않는다', async () => {
    const { GAMES_BY_ID } = await import('../src/engine/catalog');
    for (const id of ['team_match', 'vegas_kr', 'rot3', 'wolf', 'ppopgi']) expect(GAMES_BY_ID[id].maxPlayers, id).toBe(4);
    for (const id of ['skins', 'stroke', 'oppa33h', 'hussein13', 'nearest']) expect(GAMES_BY_ID[id].maxPlayers, id).toBe(5);
  });
});
