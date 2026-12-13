// GOLF MATE 2.0 결정론적 게임 엔진 (GAME COMPOSER)
// 입력(설정 + 라운드 데이터) → 결과. Date·Math.random 미사용. 이전 홀 수정 시 항상 처음부터 재계산.
// 처리 순서(홀마다): 1 스코어 확정 → 2 실제 벌타는 타수에 이미 포함 → 3 게임용 상한·핸디캡 → 4 팀 스코어
// → 5 승자 결정 → 6 기본 GOLD 시상 → 7 보너스 → 8 페널티 → 9 카드 상태 → 10 이월·잔액 → 11 순위 스냅샷

import type {
  Account, BonusComp, CardComp, CardState, ComponentSlot, DerivedEvent, EngineResult, EventCode, GameConfig,
  HoleInfo, HoleReport, HonestJohnComp, LedgerEntry, LoneComp, MatchPlayComp, PenaltyComp, PlayerId, RabbitComp,
  RoundData, SegmentRankComp, SkinsComp, SnakeComp, StrokeDiffComp, TeamMatchComp, Destination, TeamCompare,
} from './types';
import {
  cappedStrokes, chicagoPoints, modStablefordPoints, peoriaHandicap, stablefordPoints, strokesReceived, teamScore, vegasNumber,
} from './scoring';
import { teamsForHole, type Teams } from './teams';

const PHASE: Record<string, number> = {
  skins: 1, segmentRank: 1, strokeDiff: 1, matchPlay: 1, teamMatch: 1, lone: 1, rabbit: 1,
  bonus: 2, penalty: 3, cards: 4, snake: 4, honestJohn: 5,
};

function destAccount(d: Destination): Account {
  return d === 'pool' ? 'POOL' : d === 'eventPool' ? 'EVENT_POOL' : d === 'penaltyPool' ? 'PENALTY_POOL' : 'SINK';
}

interface HoleCtx {
  hole: HoleInfo;
  active: PlayerId[];
  gross: Record<PlayerId, number>;
  game: Record<PlayerId, number>;
  net: Record<PlayerId, number>;
  putts: Record<PlayerId, number | null>;
  events: Record<PlayerId, Partial<Record<EventCode, number>>>;
  report: HoleReport;
}

export function compute(cfg: GameConfig, round: RoundData): EngineResult {
  const players = round.players.map((p) => p.id);
  const pIndex = (id: PlayerId) => players.indexOf(id);
  const balances: Record<string, number> = { POOL: 0, EVENT_POOL: 0, PENALTY_POOL: 0, SYSTEM: 0, SINK: 0 };
  players.forEach((p) => (balances[p] = 0));
  const ledger: LedgerEntry[] = [];
  const warnings: string[] = [];
  const reports: HoleReport[] = [];
  const history: EngineResult['history'] = [];
  const rngLog: EngineResult['rngLog'] = [];
  const teamsByHole: Record<number, Teams> = {};
  let issued = 0;
  let burned = 0;
  let seq = 0;
  let curHole = 0;
  const holeLoss: Record<PlayerId, number> = {};
  const roundLoss: Record<PlayerId, number> = {};
  players.forEach((p) => (roundLoss[p] = 0));
  const startOf = (p: PlayerId) => cfg.startGoldBy?.[p] ?? cfg.startGold;
  const hcOf = (p: PlayerId) => round.players.find((x) => x.id === p)?.handicap ?? 0;
  const withdrawnAt = (p: PlayerId) => round.withdrawals?.[p] ?? Infinity;
  const isPlayer = (a: Account) => players.includes(a);

  let curMult = 1; // 지금 처리 중인 구성요소에 적용할 배판 배수
  const bapanByHole: Record<number, { mult: number; why: string[] }> = {};

  /** 원장 기록: 0G 보호·홀당/라운드 차감 상한·풀 잔액을 적용해 실제 이동량을 결정 */
  function post(slot: string, type: LedgerEntry['type'], from: Account, to: Account, requested: number, note: string, losable = true): number {
    if (curMult > 1 && requested > 0) { requested = Math.round(requested * curMult * 100) / 100; note = `${note} [배판 ×${curMult}]`; }
    if (requested <= 0 || from === to) return 0;
    let amt = requested;
    const why: string[] = [];
    if (isPlayer(from) && losable) {
      if (cfg.floor === 'zero' && amt > balances[from]) { amt = Math.max(0, balances[from]); why.push('0G 보호'); }
      if (cfg.perHoleLossCap != null) {
        const room = cfg.perHoleLossCap - (holeLoss[from] ?? 0);
        if (amt > room) { amt = Math.max(0, room); why.push('홀당 상한'); }
      }
      if (cfg.roundLossCap != null) {
        const room = cfg.roundLossCap - roundLoss[from];
        if (amt > room) { amt = Math.max(0, room); why.push('라운드 상한'); }
      }
    } else if (!isPlayer(from) && from !== 'SYSTEM') {
      if (amt > balances[from]) { amt = Math.max(0, balances[from]); why.push('풀 잔액 한도'); }
    }
    amt = Math.round(amt * 100) / 100;
    if (amt > 0) {
      balances[from] -= amt;
      balances[to] += amt;
      if (isPlayer(from) && losable) {
        holeLoss[from] = (holeLoss[from] ?? 0) + amt;
        roundLoss[from] += amt;
      }
      if (from === 'SYSTEM') issued += amt;
      if (to === 'SINK') burned += amt;
    }
    ledger.push({ seq: ++seq, hole: curHole, slot, type, from, to, amount: amt, requested,
      note: why.length ? `${note} (${requested}→${amt}: ${why.join(', ')})` : note });
    return amt;
  }

  /** 정수 분할: 나머지는 원 계정에 남김(공동 풀이면 종료 시 잔여 처리) */
  function splitFrom(slot: string, type: LedgerEntry['type'], from: Account, winners: PlayerId[], total: number, note: string) {
    if (!winners.length) return;
    const each = Math.floor(total / winners.length);
    for (const w of winners) post(slot, type, from, w, each, note);
  }

  // ── 1. 시작: 무료 GOLD 지급 ──
  for (const p of players) post('setup', 'issue', 'SYSTEM', p, startOf(p), '라운딩 시작 무료 GOLD');
  if (cfg.poolFunding === 'contribute') {
    for (const p of players) post('setup', 'contribute', p, 'POOL', startOf(p), '공동 GOLD 풀 적립', false);
    if (cfg.eventReserve > 0) post('setup', 'contribute', 'POOL', 'EVENT_POOL', cfg.eventReserve, '이벤트 시상 별도 확보');
  }
  history.push({ hole: 0, balances: pick(balances, players) });

  // 상태
  const slots = cfg.slots.slice().sort((a, b) => (PHASE[a.comp.kind] - PHASE[b.comp.kind]) || (cfg.slots.indexOf(a) - cfg.slots.indexOf(b)));
  const carry: Record<string, number> = {};
  const carryCount: Record<string, number> = {};
  const lastTie: Record<string, PlayerId[]> = {};
  const cards: Record<string, CardState[]> = {};
  const cardAcq: Record<string, { code: EventCode; hole: number }[]> = {};
  const snake: Record<string, { holder: PlayerId | null; count: number }> = {};
  const rabbit: Record<string, PlayerId | null> = {};
  const nassau: Record<string, Record<string, { f: number; b: number }>> = {};
  const penaltyTotal: Record<string, Record<PlayerId, number>> = {};
  const segCarry: Record<string, number> = {};
  for (const s of cfg.slots) {
    if (s.comp.kind === 'cards') cards[s.uid] = s.comp.cards.map((code) => ({ code, holder: null, history: [] }));
    if (s.comp.kind === 'snake') snake[s.uid] = { holder: null, count: 0 };
    if (s.comp.kind === 'rabbit') rabbit[s.uid] = null;
    if (s.comp.kind === 'matchPlay') nassau[s.uid] = {};
    if (s.comp.kind === 'penalty') penaltyTotal[s.uid] = {};
  }

  const perHole: Record<number, HoleCtx> = {};
  const cumulative: Record<PlayerId, number> = {};
  players.forEach((p) => (cumulative[p] = 0));
  const streak: Record<PlayerId, { par: number; birdie: number; prevBogeyPlus: boolean }> = {};
  players.forEach((p) => (streak[p] = { par: 0, birdie: 0, prevBogeyPlus: false }));
  let firstBirdieDone = false;
  let computedThrough = 0;
  let incompleteHole: number | null = null;
  const holesSorted = round.holes.slice().sort((a, b) => a.number - b.number);
  const lastHoleNo = holesSorted[holesSorted.length - 1]?.number ?? 18;
  const turnHole = holesSorted.length >= 18 ? 9 : Math.ceil(holesSorted.length / 2);

  for (const hole of holesSorted) {
    const h = hole.number;
    const input = round.inputs[h];
    const active = players.filter((p) => withdrawnAt(p) > h);
    const complete = !!input && active.every((p) => typeof input.scores[p]?.strokes === 'number' && input.scores[p]!.strokes! > 0);
    if (!complete) { incompleteHole = h; break; }
    curHole = h;
    players.forEach((p) => (holeLoss[p] = 0));
    const before = pick(balances, players);
    const ctx: HoleCtx = { hole, active, gross: {}, game: {}, net: {}, putts: {}, events: {},
      report: { hole: h, lines: [], carry: {}, deltas: {} } };
    // 2~3. 스코어·핸디캡
    for (const p of active) {
      const sc = input.scores[p]!;
      const g = sc.strokes!;
      ctx.gross[p] = g;
      ctx.game[p] = cappedStrokes(g, hole.par, cfg.maxStrokes);
      ctx.net[p] = ctx.game[p] - strokesReceived(hcOf(p), hole);
      ctx.putts[p] = sc.putts ?? null;
      const ev: Partial<Record<EventCode, number>> = { ...(sc.events ?? {}) };
      for (const k of Object.keys(ev) as EventCode[]) if (!ev[k]) delete ev[k];
      // 스코어에서 확실히 도출되는 이벤트만 자동 기록
      const d = g - hole.par;
      const add = (e: DerivedEvent) => (ev[e] = 1);
      if (g === 1) add('HOLE_IN_ONE');
      if (d === -3) add('ALBATROSS');
      if (d === -2 && g !== 1) add('EAGLE');
      if (d === -1) add('BIRDIE');
      if (d === 0) add('PAR');
      if (d === 1) add('BOGEY');
      if (d === 2) add('DOUBLE_BOGEY');
      if (d >= 3) add('TRIPLE_PLUS');
      if (g >= hole.par * 2) add('DOUBLE_PAR');
      if (sc.putts != null) {
        if (sc.putts >= 3) add('THREE_PUTT');
        if (sc.putts >= 4) add('FOUR_PUTT');
        if (sc.putts === 1) add('ONE_PUTT');
        if (sc.putts === 0) add('NO_PUTT');
      }
      const st = streak[p];
      if (d <= -1 && st.prevBogeyPlus) add('BOUNCE_BACK');
      st.par = d <= 0 ? st.par + 1 : 0;
      st.birdie = d <= -1 ? st.birdie + 1 : 0;
      st.prevBogeyPlus = d >= 1;
      if (st.par > 0 && st.par % 3 === 0) add('PAR_STREAK3');
      if (st.par === 4) add('PAR_STREAK4'); // 아우디(링 4개)
      if (st.par === 5) add('PAR_STREAK5'); // 올림픽(오륜)
      if (st.birdie > 0 && st.birdie % 2 === 0) add('BIRDIE_STREAK2');
      if (d <= -1 && h === lastHoleNo) add('LAST_HOLE_BIRDIE');
      ctx.events[p] = ev;
    }
    if (!firstBirdieDone) {
      const b = active.filter((p) => ctx.gross[p] - hole.par <= -1);
      if (b.length) { b.forEach((p) => (ctx.events[p].FIRST_BIRDIE = 1)); firstBirdieDone = true; }
    }
    perHole[h] = ctx;
    const prevCtx = perHole[holesSorted[holesSorted.indexOf(hole) - 1]?.number];

    // 배판 배수 결정(직전 홀 결과: 버디·트리플·전원 동타). par3 옵션은 예전 설정 호환용
    let holeMult = 1;
    if (cfg.bapan) {
      const bp = cfg.bapan, why: string[] = [];
      if (prevCtx) {
        const pp = prevCtx.hole.par, pa = prevCtx.active;
        if (bp.birdie && pa.some((p) => prevCtx.gross[p] - pp <= -1)) why.push(`${prevCtx.hole.number}번 홀 버디`);
        // 트리플: 숏홀(파3)은 더블보기(따블) 이상, 미들·롱홀은 트리플보기 이상
        if (bp.triplePlus && pa.some((p) => prevCtx.gross[p] - pp >= (pp === 3 ? 2 : 3))) why.push(`${prevCtx.hole.number}번 홀 ${pp === 3 ? '숏홀 따블' : '트리플'} 이상`);
        if (bp.allTie && pa.length > 1 && pa.every((p) => prevCtx.game[p] === prevCtx.game[pa[0]])) why.push(`${prevCtx.hole.number}번 홀 전원 동타`);
      }
      if (bp.par3 && hole.par === 3) why.push('파3 홀');
      if (why.length) {
        holeMult = Math.min(Math.max(2, bp.maxMult || 2), bp.stack ? 2 ** why.length : 2);
        bapanByHole[h] = { mult: holeMult, why };
        ctx.report.lines.push({ slot: 'bapan', text: `배판 ×${holeMult} — ${why.join(', ')}` });
      }
    }
    // 4~10. 구성요소 처리
    for (const slot of slots) {
      const c = slot.comp;
      curMult = holeMult > 1 && (c.kind === 'skins' || c.kind === 'matchPlay' || c.kind === 'teamMatch' || c.kind === 'lone' || (c.kind === 'strokeDiff' && c.scope === 'hole')) ? holeMult : 1;
      const teamCtx = (spec: { scheme: string }) => ({
        slotUid: slot.uid, seed: round.seed,
        prevHole: prevCtx ? prevCtx.gross : null,
        cumulative: { ...cumulative },
        manual: input.manualTeams,
        log: (seedKey: string, result: string) => {
          if (!rngLog.some((r) => r.seedKey === seedKey)) rngLog.push({ hole: h, seedKey, result });
        },
        _s: spec,
      });
      switch (c.kind) {
        case 'skins': doSkins(slot, c, ctx, teamCtx); break;
        case 'segmentRank': doSegment(slot, c, h); break;
        case 'strokeDiff': doStrokeDiff(slot, c, ctx); break;
        case 'matchPlay': doMatch(slot, c, ctx); break;
        case 'teamMatch': doTeamMatch(slot, c, ctx, teamCtx); break;
        case 'lone': doLone(slot, c, ctx, input.wolfChoice); break;
        case 'rabbit': doRabbit(slot, c, ctx); break;
        case 'bonus': doBonus(slot, c, ctx); break;
        case 'penalty': doPenalty(slot, c, ctx); break;
        case 'cards': doCards(slot, c, ctx); break;
        case 'snake': doSnake(slot, c, ctx); break;
        case 'honestJohn': break;
      }
    }
    curMult = 1;
    for (const p of active) cumulative[p] += ctx.gross[p];
    for (const p of players) ctx.report.deltas[p] = round2(balances[p] - before[p]);
    for (const s of cfg.slots) if (carry[s.uid]) ctx.report.carry[s.uid] = carry[s.uid];
    reports.push(ctx.report);
    history.push({ hole: h, balances: pick(balances, players) });
    computedThrough = h;
  }

  const finished = incompleteHole === null && computedThrough === lastHoleNo;
  if (finished) {
    curHole = 19;
    players.forEach((p) => (holeLoss[p] = 0));
    for (const slot of slots) {
      const c = slot.comp;
      if (c.kind === 'honestJohn') doHonest(slot, c);
      if (c.kind === 'cards') settleCards(slot, c, '종료');
      if (c.kind === 'snake') settleSnake(slot, c);
    }
    // 이벤트 풀 잔여 → 공동 풀
    if (balances.EVENT_POOL > 0) post('settle', 'settle', 'EVENT_POOL', 'POOL', balances.EVENT_POOL, '이벤트 풀 잔여 → 공동 풀');
    // 페널티 풀 → 최하위 위로 포인트
    if (balances.PENALTY_POOL > 0) {
      const act = players.filter((p) => withdrawnAt(p) > lastHoleNo);
      const min = Math.min(...act.map((p) => balances[p]));
      const low = act.filter((p) => balances[p] === min);
      splitFrom('settle', 'settle', 'PENALTY_POOL', low, balances.PENALTY_POOL, '페널티 풀 → 위로 포인트');
      if (balances.PENALTY_POOL > 0) post('settle', 'burn', 'PENALTY_POOL', 'SINK', balances.PENALTY_POOL, '분할 잔여 소멸');
    }
    if (balances.POOL > 0) {
      const act = players.filter((p) => withdrawnAt(p) > lastHoleNo);
      if (cfg.poolLeftover === 'burn') post('settle', 'burn', 'POOL', 'SINK', balances.POOL, '공동 풀 잔여 소멸');
      else if (cfg.poolLeftover === 'toLeader') {
        const max = Math.max(...act.map((p) => balances[p]));
        splitFrom('settle', 'settle', 'POOL', act.filter((p) => balances[p] === max), balances.POOL, '공동 풀 잔여 → 1위');
      } else splitFrom('settle', 'settle', 'POOL', act, balances.POOL, '공동 풀 잔여 균등 배분');
      if (balances.POOL > 0) post('settle', 'burn', 'POOL', 'SINK', balances.POOL, '분할 잔여(1G 미만 단위) 소멸');
    }
    history.push({ hole: 19, balances: pick(balances, players) });
  }

  // 합계
  const totals: EngineResult['totals'] = {};
  for (const p of players) {
    const t = { gross: 0, net: 0, holes: 0, putts: 0, events: {} as Record<string, number> };
    for (const k of Object.keys(perHole)) {
      const c = perHole[+k];
      if (!(p in c.gross)) continue;
      t.gross += c.gross[p]; t.net += c.net[p]; t.holes++; t.putts += c.putts[p] ?? 0;
      for (const [e, n] of Object.entries(c.events[p])) t.events[e] = (t.events[e] ?? 0) + (n ?? 0);
    }
    totals[p] = t;
  }
  const cardList = Object.values(cards).flat();
  return { computedThrough, incompleteHole, ledger, balances: { ...balances }, history, reports, cards: cardList,
    teamsByHole, rngLog, totals, issued: round2(issued), burned: round2(burned), warnings, finished, bapanByHole };

  // ───────────── 구성요소 구현 ─────────────
  function line(ctx: HoleCtx, slot: ComponentSlot, text: string) { ctx.report.lines.push({ slot: slot.uid, text }); }
  function nm(p: PlayerId) { return round.players.find((x) => x.id === p)?.name ?? p; }
  function basisScore(ctx: HoleCtx, basis: 'gross' | 'net' | undefined) { return basis === 'net' ? ctx.net : ctx.game; }

  function holeTeams(slot: ComponentSlot, spec: Parameters<typeof teamsForHole>[0], ctx: HoleCtx, mk: (s: { scheme: string }) => Parameters<typeof teamsForHole>[3]): Teams | null {
    if (ctx.active.length !== 4) { line(ctx, slot, '팀 게임: 활동 참가자가 4명이 아니어서 이 홀은 무효(기권 등)'); return null; }
    const t = teamsForHole(spec, ctx.hole.number, ctx.active, mk(spec));
    if (!t) { line(ctx, slot, '팀 편성 정보가 없어 이 홀은 무효(수동 편성 미입력)'); return null; }
    teamsByHole[ctx.hole.number] ??= t;
    ctx.report.teams ??= t;
    return t;
  }

  function nineValue(c: SkinsComp, h: HoleInfo) {
    let v = c.valueByPar?.[h.par] ?? c.holeValue;
    if (h.number > turnHole && c.backNineValue != null) v = c.backNineValue;
    return v;
  }

  function doSkins(slot: ComponentSlot, c: SkinsComp, ctx: HoleCtx, mk: (s: { scheme: string }) => Parameters<typeof teamsForHole>[3]) {
    const h = ctx.hole;
    const m = curMult; curMult = 1; // 배판은 이 홀 기본 판돈에만(이월분은 원래 홀 배수 유지)
    const base = nineValue(c, h) * m;
    const value = base + (carry[slot.uid] ?? 0);
    if (m > 1) line(ctx, slot, `배판 ×${m}: 이 홀 판돈 ${base}G`);
    let winners: PlayerId[]; // 개인 또는 승리팀 구성원
    let losers: PlayerId[];
    let tieGroup: PlayerId[] = [];
    let contribTop: PlayerId | null = null;
    const sc = basisScore(ctx, c.basis);
    if (c.team) {
      const t = holeTeams(slot, c.team, ctx, mk);
      if (!t) return;
      const cmp = c.team.compare === 'vegas' || c.team.compare === 'bestWorst' ? 'sum' : c.team.compare;
      const [a, b] = t.map((tm) => teamScore(cmp, tm.map((p) => sc[p])));
      if (a === b) { winners = []; losers = []; tieGroup = [...t[0], ...t[1]]; }
      else {
        winners = a < b ? t[0] : t[1]; losers = a < b ? t[1] : t[0];
        contribTop = winners.slice().sort((x, y) => sc[x] - sc[y] || pIndex(x) - pIndex(y))[0];
        if (sc[winners[0]] === sc[winners[1]]) contribTop = null;
      }
      line(ctx, slot, `팀 스코어(${cmpName(cmp)}) ${t[0].map(nm).join('+')}=${a} vs ${t[1].map(nm).join('+')}=${b}`);
    } else {
      const best = Math.min(...ctx.active.map((p) => sc[p]));
      const bests = ctx.active.filter((p) => sc[p] === best);
      if (bests.length === 1) { winners = bests; losers = ctx.active.filter((p) => p !== bests[0]); }
      else { winners = []; losers = []; tieGroup = bests; }
    }
    if (winners.length) {
      if (c.mode === 'pool') {
        if (c.team && c.team.split === 'contribution' && contribTop) {
          const share = Math.round(value * (c.team.contributionShare ?? 0.6));
          post(slot.uid, 'award', 'POOL', contribTop, share, `${h.number}번 홀 스킨(기여도 ${Math.round((c.team.contributionShare ?? 0.6) * 100)}%)`);
          const other = winners.find((p) => p !== contribTop)!;
          post(slot.uid, 'award', 'POOL', other, value - share, `${h.number}번 홀 스킨(팀원)`);
        } else splitFrom(slot.uid, 'award', 'POOL', winners, value, `${h.number}번 홀 스킨`);
      } else {
        // 개별 포인트: 패자 각자가 승자에게 value
        if (c.team) winners.forEach((w, i) => post(slot.uid, 'transfer', losers[i], w, value, `${h.number}번 홀 팀 스킨`));
        else for (const l of losers) post(slot.uid, 'transfer', l, winners[0], value, `${h.number}번 홀 스킨`);
      }
      line(ctx, slot, `${winners.map(nm).join('·')} 승리 → ${value}G${carry[slot.uid] ? ` (이월 ${carry[slot.uid]}G 포함)` : ''}`);
      carry[slot.uid] = 0; carryCount[slot.uid] = 0;
      return;
    }
    // 동점
    lastTie[slot.uid] = tieGroup;
    const isLast = h.number === lastHoleNo;
    const maxed = (c.maxCarry != null && (carryCount[slot.uid] ?? 0) >= c.maxCarry) || (c.carryUntilHole != null && h.number >= c.carryUntilHole);
    const tie: string = c.tie === 'carry' && maxed ? 'void' : c.tie;
    if (tie === 'carry' && !isLast) {
      carry[slot.uid] = value; carryCount[slot.uid] = (carryCount[slot.uid] ?? 0) + 1;
      line(ctx, slot, `동점 → ${value}G 다음 홀로 이월`);
      return;
    }
    if (tie === 'carry' && isLast) {
      // 마지막 홀 잔여 처리
      if (c.mode === 'pool') {
        if (c.lastHole === 'split') splitFrom(slot.uid, 'award', 'POOL', tieGroup.filter((p) => ctx.active.includes(p)), value, '마지막 홀 동점자 공동 시상');
        else if (c.lastHole === 'burn') post(slot.uid, 'burn', 'POOL', 'SINK', value, '마지막 홀 미배분 소멸');
        else if (c.lastHole === 'toEventPool') post(slot.uid, 'settle', 'POOL', 'EVENT_POOL', value, '마지막 홀 잔여 → 이벤트 풀');
        line(ctx, slot, `마지막 홀 동점 → ${value}G ${lastName(c.lastHole)}`);
      } else line(ctx, slot, `마지막 홀 동점 → 이월분 ${value}G 미배분(개별 포인트 방식)`);
      carry[slot.uid] = 0;
      return;
    }
    if (tie === 'split') {
      if (c.mode === 'pool') splitFrom(slot.uid, 'award', 'POOL', tieGroup, value, `${h.number}번 홀 공동 시상`);
      else {
        const others = ctx.active.filter((p) => !tieGroup.includes(p));
        for (const l of others) for (const w of tieGroup) post(slot.uid, 'transfer', l, w, Math.floor(value / tieGroup.length), `${h.number}번 홀 공동 승리`);
      }
      line(ctx, slot, `동점 → 공동 시상 ${value}G`);
    } else if (tie === 'toEventPool') {
      if (c.mode === 'pool') post(slot.uid, 'settle', 'POOL', 'EVENT_POOL', value, `${h.number}번 홀 동점 → 이벤트 풀`);
      line(ctx, slot, `동점 → ${value}G 이벤트 풀로`);
    } else line(ctx, slot, `동점 → 무승부(미배분)${maxed && c.tie === 'carry' ? ' · 이월 한도 도달' : ''}`);
    carry[slot.uid] = 0; carryCount[slot.uid] = 0;
  }

  function segMetric(c: SegmentRankComp, p: PlayerId, holes: number[]): number | null {
    let v = 0;
    for (const hn of holes) {
      const ctx = perHole[hn];
      if (!ctx || !(p in ctx.gross)) return null;
      const par = ctx.hole.par;
      switch (c.metric) {
        case 'strokes': v += ctx.game[p]; break;
        case 'net': v += ctx.net[p]; break;
        case 'stableford': v += stablefordPoints(c.basis === 'gross' ? ctx.game[p] : ctx.net[p], par); break;
        case 'modStableford': v += modStablefordPoints(c.basis === 'gross' ? ctx.game[p] : ctx.net[p], par); break;
        case 'putts': if (ctx.putts[p] == null) return null; v += ctx.putts[p]!; break;
        case 'pars': v += ctx.gross[p] - par === 0 ? 1 : 0; break;
        case 'birdies': v += ctx.gross[p] - par <= -1 ? 1 : 0; break;
        case 'chicago': v += chicagoPoints(ctx.gross[p], par); break;
        case 'peoria': case 'newPeoria': case 'targetHit': v += ctx.game[p]; break;
        case 'noBogey': v += ctx.gross[p] - par >= 1 ? 1 : 0; break;
      }
    }
    if (c.metric === 'chicago') v -= 39 - hcOf(p);
    if (c.metric === 'peoria' || c.metric === 'newPeoria') {
      const hidden = c.hiddenHoles ?? [];
      const hs = hidden.reduce((s, hn) => s + (perHole[hn]?.game[p] ?? 0), 0);
      const coursePar = holes.reduce((s, hn) => s + perHole[hn].hole.par, 0);
      v = v - peoriaHandicap(hs, hidden.length || 1, coursePar, c.peoriaCap ?? (c.metric === 'newPeoria' ? 36 : 36));
    }
    return round2(v);
  }

  function doSegment(slot: ComponentSlot, c: SegmentRankComp, h: number) {
    c.segments.forEach((seg, si) => {
      if (Math.max(...seg) !== h) return;
      const ctx = perHole[h];
      const act = ctx.active;
      const vals: Record<PlayerId, number> = {};
      for (const p of act) { const m = segMetric(c, p, seg); if (m == null) { line(ctx, slot, `구간 ${si + 1}: 데이터 부족(퍼트 미입력 등)으로 시상 보류`); return; } vals[p] = m; }
      const src: Account = c.source === 'pool' ? 'POOL' : 'SYSTEM';
      const payout = (c.payoutBySegment?.[si] ?? c.payout).slice();
      const label = c.segments.length > 1 ? `구간 ${si + 1}(${seg[0]}~${seg[seg.length - 1]}홀)` : '라운드';
      if (c.metric === 'targetHit' || c.metric === 'noBogey') {
        const ok = act.filter((p) => c.metric === 'noBogey' ? vals[p] === 0 : vals[p] <= (c.targets?.[p] ?? Infinity));
        for (const p of ok) post(slot.uid, 'award', src, p, payout[0] ?? 0, `${label} ${c.metric === 'noBogey' ? '노보기' : '목표 달성'}`);
        line(ctx, slot, `${label}: ${ok.length ? ok.map(nm).join('·') + ' 달성' : '달성자 없음'}`);
        return;
      }
      const higher = ['stableford', 'modStableford', 'pars', 'birdies', 'chicago'].includes(c.metric);
      if (segCarry[slot.uid]) { payout[0] = (payout[0] ?? 0) + segCarry[slot.uid]; segCarry[slot.uid] = 0; }
      const order = act.slice().sort((a, b) => (higher ? vals[b] - vals[a] : vals[a] - vals[b]) || 0);
      let pos = 0;
      const parts: string[] = [];
      while (pos < order.length) {
        const grp = order.filter((p) => vals[p] === vals[order[pos]]);
        const prize = payout.slice(pos, pos + grp.length).reduce((s, x) => s + (x ?? 0), 0);
        if (prize > 0) {
          if (grp.length === 1) post(slot.uid, 'award', src, grp[0], prize, `${label} ${pos + 1}위`);
          else if (c.tie === 'split') splitFrom(slot.uid, 'award', src, grp, prize, `${label} 공동 ${pos + 1}위`);
          else if (c.tie === 'carry' && si < c.segments.length - 1) segCarry[slot.uid] = (segCarry[slot.uid] ?? 0) + prize;
        }
        parts.push(`${pos + 1}위 ${grp.map((p) => `${nm(p)}(${vals[p]})`).join('=')}${grp.length > 1 && prize > 0 ? ` [동점:${c.tie === 'split' ? '공동' : c.tie === 'carry' ? '이월' : '미배분'}]` : ''}`);
        pos += grp.length;
      }
      line(ctx, slot, `${label} ${metricName(c.metric)}: ${parts.join(', ')}`);
    });
  }

  function doStrokeDiff(slot: ComponentSlot, c: StrokeDiffComp, ctx: HoleCtx) {
    const sc = basisScore(ctx, c.basis);
    const pairs = (vals: Record<PlayerId, number>, label: string, cap?: number) => {
      const act = ctx.active;
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        const a = act[i], b = act[j];
        let d = vals[a] - vals[b];
        if (d === 0) continue;
        if (cap != null) d = Math.sign(d) * Math.min(Math.abs(d), cap);
        const [w, l] = d < 0 ? [a, b] : [b, a];
        post(slot.uid, 'transfer', l, w, Math.abs(d) * c.unit, `${label} ${nm(w)}↔${nm(l)} ${Math.abs(d)}타 차`);
      }
    };
    if (c.scope === 'hole') { pairs(sc, `${ctx.hole.number}번 홀 타당`, c.perHoleCap); line(ctx, slot, `타당: ${ctx.active.map((p) => `${nm(p)} ${sc[p]}`).join(', ')}`); }
    else if (ctx.hole.number === lastHoleNo) {
      const tot: Record<PlayerId, number> = {};
      for (const p of ctx.active) tot[p] = Object.values(perHole).reduce((s, hc) => s + ((c.basis === 'net' ? hc.net : hc.game)[p] ?? 0), 0);
      pairs(tot, '라운드 스트로크');
      line(ctx, slot, `라운드 합계: ${ctx.active.map((p) => `${nm(p)} ${tot[p]}`).join(', ')}`);
    }
  }

  function doMatch(slot: ComponentSlot, c: MatchPlayComp, ctx: HoleCtx) {
    const sc = basisScore(ctx, c.basis);
    const act = ctx.active;
    const st = nassau[slot.uid];
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
      const a = act[i], b = act[j];
      const key = `${a}|${b}`;
      st[key] ??= { f: 0, b: 0 };
      if (sc[a] === sc[b]) continue;
      const [w, l] = sc[a] < sc[b] ? [a, b] : [b, a];
      const sgn = w === a ? 1 : -1;
      if (ctx.hole.number <= turnHole) st[key].f += sgn; else st[key].b += sgn;
      if (c.value > 0) post(slot.uid, 'transfer', l, w, c.value, `${ctx.hole.number}번 홀 매치 ${nm(w)} 승`);
    }
    if (c.nassau) {
      curMult = 1; // 나소 정산은 배판과 무관
      const settle = (pick: 'f' | 'b' | 't', amt: number, label: string) => {
        for (const [key, v] of Object.entries(st)) {
          const [a, b] = key.split('|');
          if (!ctx.active.includes(a) || !ctx.active.includes(b)) continue;
          const s = pick === 'f' ? v.f : pick === 'b' ? v.b : v.f + v.b;
          if (s === 0) continue;
          const [w, l] = s > 0 ? [a, b] : [b, a];
          post(slot.uid, 'transfer', l, w, amt, `나소 ${label} ${nm(w)} 승(${Math.abs(s)}UP)`);
        }
      };
      if (ctx.hole.number === turnHole) { settle('f', c.nassau.front, '전반'); line(ctx, slot, '나소 전반 정산'); }
      if (ctx.hole.number === lastHoleNo) { settle('b', c.nassau.back, '후반'); settle('t', c.nassau.total, '전체'); line(ctx, slot, '나소 후반·전체 정산'); }
    }
  }

  function doTeamMatch(slot: ComponentSlot, c: TeamMatchComp, ctx: HoleCtx, mk: (s: { scheme: string }) => Parameters<typeof teamsForHole>[3]) {
    const t = holeTeams(slot, c.team, ctx, mk);
    if (!t) return;
    const sc = basisScore(ctx, c.basis);
    const s0 = t[0].map((p) => sc[p]);
    const s1 = t[1].map((p) => sc[p]);
    let units = 0; // +면 A팀 승
    let desc = '';
    if (c.compare === 'bestWorst') {
      const b = Math.sign(Math.min(...s1) - Math.min(...s0));
      const w = Math.sign(Math.max(...s1) - Math.max(...s0));
      units = b + w;
      desc = `베스트 ${Math.min(...s0)}:${Math.min(...s1)}, 워스트 ${Math.max(...s0)}:${Math.max(...s1)}`;
    } else if (c.compare === 'vegas') {
      const par = ctx.hole.par;
      const aBird = t[0].some((p) => ctx.gross[p] < par);
      const bBird = t[1].some((p) => ctx.gross[p] < par);
      const flipA = !!c.vegasBirdieFlip && bBird && !aBird;
      const flipB = !!c.vegasBirdieFlip && aBird && !bBird;
      const nA = vegasNumber(s0[0], s0[1], flipA);
      const nB = vegasNumber(s1[0], s1[1], flipB);
      units = nB - nA;
      if (c.perHoleCap != null) units = Math.sign(units) * Math.min(Math.abs(units), c.perHoleCap);
      desc = `라스베이거스 ${nA}${flipA ? '(버디 뒤집기)' : ''} vs ${nB}${flipB ? '(버디 뒤집기)' : ''}`;
    } else {
      const a = teamScore(c.compare, s0), b = teamScore(c.compare, s1);
      units = Math.sign(b - a);
      desc = `${cmpName(c.compare)} ${a}:${b}`;
    }
    const head = `${t[0].map(nm).join('+')} vs ${t[1].map(nm).join('+')} · ${desc}`;
    const m = curMult; curMult = 1; // 배판은 이 홀 점수에만(이월 점수는 원래 홀 배수 유지)
    if (units === 0) {
      if (c.tie === 'carry' && c.compare !== 'vegas' && !(c.maxCarry != null && (carryCount[slot.uid] ?? 0) >= c.maxCarry) && ctx.hole.number !== lastHoleNo) {
        carry[slot.uid] = (carry[slot.uid] ?? 0) + m; carryCount[slot.uid] = (carryCount[slot.uid] ?? 0) + 1;
        line(ctx, slot, `${head} → 무승부, ${carry[slot.uid]}점 이월`);
      } else { line(ctx, slot, `${head} → 무승부`); carry[slot.uid] = 0; carryCount[slot.uid] = 0; }
      return;
    }
    const [W, L] = units > 0 ? [t[0], t[1]] : [t[1], t[0]];
    const pts = Math.abs(units) * m + (c.compare === 'vegas' ? 0 : (carry[slot.uid] ?? 0));
    const amt = pts * c.value;
    if (c.mode === 'transfer') W.forEach((w, i) => post(slot.uid, 'transfer', L[i], w, amt, `${ctx.hole.number}번 홀 팀 승리(${pts}점)`));
    else splitFrom(slot.uid, 'award', 'POOL', W, amt * 2, `${ctx.hole.number}번 홀 팀 승리(${pts}점)`);
    line(ctx, slot, `${head} → ${W.map(nm).join('+')} 승 ${pts}점 × ${c.value}G`);
    carry[slot.uid] = 0; carryCount[slot.uid] = 0;
  }

  function doLone(slot: ComponentSlot, c: LoneComp, ctx: HoleCtx, wolfChoice: PlayerId | 'LONE' | undefined) {
    const act = ctx.active;
    if (act.length < 3) return;
    const holeIdx = holesSorted.findIndex((x) => x.number === ctx.hole.number);
    const lone = act[holeIdx % act.length];
    const others = act.filter((p) => p !== lone);
    const sc = basisScore(ctx, c.basis);
    if (c.wolf) {
      if (!wolfChoice) { line(ctx, slot, `울프 ${nm(lone)}의 선택이 입력되지 않아 이 홀은 무효`); return; }
      if (wolfChoice !== 'LONE') {
        if (act.length !== 4 || !others.includes(wolfChoice)) { line(ctx, slot, '울프 파트너가 유효하지 않음'); return; }
        const A = [lone, wolfChoice];
        const B = others.filter((p) => p !== wolfChoice);
        const a = Math.min(...A.map((p) => sc[p])), b = Math.min(...B.map((p) => sc[p]));
        if (a === b) { line(ctx, slot, `울프 ${nm(lone)}+${nm(wolfChoice)} vs ${B.map(nm).join('+')}: 무승부`); return; }
        const [W, L] = a < b ? [A, B] : [B, A];
        W.forEach((w, i) => post(slot.uid, 'transfer', L[i], w, c.value, `${ctx.hole.number}번 홀 울프 팀전`));
        line(ctx, slot, `울프 ${nm(lone)}+${nm(wolfChoice)} vs ${B.map(nm).join('+')}: ${W.map(nm).join('+')} 승`);
        return;
      }
    }
    const v = c.value * c.loneMultiplier;
    if (c.compare === 'vsBest') {
      const best = Math.min(...others.map((p) => sc[p]));
      if (sc[lone] < best) others.forEach((o) => post(slot.uid, 'transfer', o, lone, v, `${ctx.hole.number}번 홀 독립군 승`));
      else if (sc[lone] > best) others.forEach((o) => post(slot.uid, 'transfer', lone, o, v, `${ctx.hole.number}번 홀 연합군 승`));
      line(ctx, slot, `${c.wolf ? '론 울프' : '독립군'} ${nm(lone)} ${sc[lone]} vs 연합군 최고 ${best} → ${sc[lone] < best ? '독립군 승' : sc[lone] > best ? '연합군 승' : '무승부'} (${v}G×${others.length})`);
    } else {
      const res: string[] = [];
      for (const o of others) {
        if (sc[lone] < sc[o]) { post(slot.uid, 'transfer', o, lone, v, `${ctx.hole.number}번 홀 1:${others.length} ${nm(lone)} 승`); res.push(`${nm(o)}에게 승`); }
        else if (sc[lone] > sc[o]) { post(slot.uid, 'transfer', lone, o, v, `${ctx.hole.number}번 홀 1:${others.length} ${nm(o)} 승`); res.push(`${nm(o)}에게 패`); }
        else res.push(`${nm(o)}와 무`);
      }
      line(ctx, slot, `1:${others.length} 주인공 ${nm(lone)}: ${res.join(', ')} (건당 ${v}G)`);
    }
  }

  function doRabbit(slot: ComponentSlot, c: RabbitComp, ctx: HoleCtx) {
    const sc = basisScore(ctx, c.basis);
    const best = Math.min(...ctx.active.map((p) => sc[p]));
    const bests = ctx.active.filter((p) => sc[p] === best);
    const cur = rabbit[slot.uid];
    if (bests.length === 1) {
      if (cur == null) { rabbit[slot.uid] = bests[0]; line(ctx, slot, `${nm(bests[0])} 래빗 포획`); }
      else if (cur !== bests[0]) { rabbit[slot.uid] = null; line(ctx, slot, `${nm(bests[0])} 단독 승 → 래빗 풀려남`); }
    }
    if (ctx.hole.number === turnHole || ctx.hole.number === lastHoleNo) {
      const holder = rabbit[slot.uid];
      if (holder && ctx.active.includes(holder)) {
        ctx.active.filter((p) => p !== holder).forEach((o) => post(slot.uid, 'transfer', o, holder, c.value, `래빗 보유(${ctx.hole.number}홀 기준)`));
        line(ctx, slot, `${nm(holder)} 래빗 보유 정산`);
      }
      rabbit[slot.uid] = null;
    }
  }

  function doBonus(slot: ComponentSlot, c: BonusComp, ctx: HoleCtx) {
    for (const p of ctx.active) for (const it of c.items) {
      const n = ctx.events[p][it.code] ?? 0;
      if (!n || !it.value) continue;
      const amt = it.value * n;
      const label = `${ctx.hole.number}번 홀 ${it.label ?? eventLabel(it.code)}`;
      if (c.source === 'fromEach') ctx.active.filter((o) => o !== p).forEach((o) => post(slot.uid, 'bonus', o, p, amt, label));
      else post(slot.uid, 'bonus', c.source === 'issue' ? 'SYSTEM' : c.source === 'pool' ? 'POOL' : 'EVENT_POOL', p, amt, label);
      line(ctx, slot, `${nm(p)} ${it.label ?? eventLabel(it.code)}${n > 1 ? `×${n}` : ''} +${amt}G`);
    }
  }

  function oecdTarget(c: PenaltyComp, p: PlayerId, h: number, snapshot: Record<PlayerId, number>, act: PlayerId[]): boolean {
    const t = c.target;
    if (t.fromHole != null && h < t.fromHole) return false;
    if (t.toHole != null && h > t.toHole) return false;
    const gain = (q: PlayerId) => snapshot[q] - startOf(q);
    switch (t.type) {
      case 'all': return true;
      case 'aboveStart': return gain(p) > 0;
      case 'gainedAtLeast': return gain(p) >= (t.threshold ?? 0);
      case 'leader': case 'top2': {
        const vals = act.map((q) => snapshot[q]);
        if (Math.max(...vals) === Math.min(...vals)) return false;
        const sorted = [...new Set(vals)].sort((a, b) => b - a);
        const cut = t.type === 'leader' ? sorted[0] : (sorted[1] ?? sorted[0]);
        return snapshot[p] >= cut;
      }
    }
  }

  function doPenalty(slot: ComponentSlot, c: PenaltyComp, ctx: HoleCtx) {
    const h = ctx.hole.number;
    const snap = history[history.length - 1].balances; // 홀 시작 시점 기준
    const tot = penaltyTotal[slot.uid];
    for (const p of ctx.active) {
      const hits: { label: string; v: number }[] = [];
      for (const it of c.items) {
        let n = ctx.events[p][it.code] ?? 0;
        if (!n || !it.value) continue;
        if (!c.countRepeats) n = 1;
        for (let i = 0; i < n; i++) hits.push({ label: it.label ?? eventLabel(it.code), v: it.value });
      }
      if (!hits.length) continue;
      if (!oecdTarget(c, p, h, snap, ctx.active)) { line(ctx, slot, `${nm(p)} ${hits.map((x) => x.label).join('·')} — 적용 대상 아님(${oecdName(c)})`); continue; }
      let chosen = hits;
      if (c.perHoleFirstOnly) chosen = hits.slice(0, 1);
      else if (c.mostSevereOnly) chosen = [hits.reduce((a, b) => (b.v > a.v ? b : a))];
      let amt = chosen.reduce((s, x) => s + x.v, 0);
      if (c.perHoleCap != null) amt = Math.min(amt, c.perHoleCap);
      if (c.roundCap != null) amt = Math.min(amt, Math.max(0, c.roundCap - (tot[p] ?? 0)));
      const paid = post(slot.uid, 'penalty', p, destAccount(c.destination), amt, `${h}번 홀 ${chosen.map((x) => x.label).join('·')}`);
      tot[p] = (tot[p] ?? 0) + paid;
      line(ctx, slot, `${nm(p)} ${chosen.map((x) => x.label).join('·')} −${paid}G`);
    }
  }

  function doCards(slot: ComponentSlot, c: CardComp, ctx: HoleCtx) {
    const st = cards[slot.uid];
    cardAcq[slot.uid] ??= [];
    const acq = cardAcq[slot.uid];
    for (const card of st) {
      const trig = ctx.active.filter((p) => (ctx.events[p][card.code] ?? 0) > 0);
      if (!trig.length) continue;
      if (card.holder && trig.includes(card.holder)) { card.history.push({ hole: ctx.hole.number, from: card.holder, to: card.holder, reason: `${eventLabel(card.code)} 재발생(보유 유지)` }); continue; }
      const to = trig[0];
      card.history.push({ hole: ctx.hole.number, from: card.holder, to, reason: `${eventLabel(card.code)} 발생` });
      line(ctx, slot, `${eventLabel(card.code)} 카드 ${card.holder ? nm(card.holder) : '중앙'} → ${nm(to)}`);
      card.holder = to;
      acq.push({ code: card.code, hole: ctx.hole.number });
    }
    for (const p of ctx.active) {
      const removers = (c.birdieRemoves && ctx.gross[p] < ctx.hole.par ? 1 : 0) + (c.missionRemoves ? (ctx.events[p].MISSION_OK ?? 0) : 0);
      for (let r = 0; r < removers; r++) {
        const held = st.filter((cd) => cd.holder === p);
        if (!held.length) break;
        // 가장 최근에 받은 카드 제거
        const lastAcq = (code: EventCode) => Math.max(...acq.filter((a) => a.code === code).map((a) => a.hole), 0);
        const target = held.sort((a, b) => lastAcq(b.code) - lastAcq(a.code))[0];
        target.history.push({ hole: ctx.hole.number, from: p, to: null, reason: ctx.gross[p] < ctx.hole.par && r === 0 && c.birdieRemoves ? '버디로 카드 반납' : '미션 성공으로 카드 반납' });
        target.holder = null;
        line(ctx, slot, `${nm(p)} ${eventLabel(target.code)} 카드 반납`);
      }
    }
    if (c.resetAtTurn && ctx.hole.number === turnHole) {
      settleCards(slot, c, '전반');
      for (const card of st) { if (card.holder) card.history.push({ hole: ctx.hole.number, from: card.holder, to: null, reason: '전반 종료 초기화' }); card.holder = null; }
    }
  }

  function settleCards(slot: ComponentSlot, c: CardComp, label: string) {
    for (const card of cards[slot.uid]) if (card.holder && withdrawnAt(card.holder) > curHole - (curHole === 19 ? 1 : 0)) {
      post(slot.uid, 'card', card.holder, destAccount(c.destination), c.valueEach, `${label} ${eventLabel(card.code)} 카드 보유`);
    }
  }

  function doSnake(slot: ComponentSlot, _c: SnakeComp, ctx: HoleCtx) {
    const s = snake[slot.uid];
    const trig = ctx.active.filter((p) => (ctx.events[p].THREE_PUTT ?? 0) > 0);
    if (!trig.length) return;
    s.count += trig.length;
    if (!(s.holder && trig.includes(s.holder))) {
      line(ctx, slot, `스네이크 ${s.holder ? nm(s.holder) : '없음'} → ${nm(trig[0])}`);
      s.holder = trig[0];
    } else line(ctx, slot, `스네이크 ${nm(s.holder)} 보유 유지`);
  }
  function settleSnake(slot: ComponentSlot, c: SnakeComp) {
    const s = snake[slot.uid];
    if (!s.holder || s.count === 0) return;
    post(slot.uid, 'card', s.holder, destAccount(c.destination), c.base + c.increment * (s.count - 1), `스네이크 최종 보유(3퍼트 ${s.count}회)`);
  }

  function doHonest(slot: ComponentSlot, c: HonestJohnComp) {
    const pred = round.predictions ?? {};
    const act = players.filter((p) => withdrawnAt(p) > lastHoleNo && pred[p] != null);
    if (!act.length) { warnings.push('어니스트 존: 예상 스코어가 없어 시상하지 않음'); return; }
    const err: Record<PlayerId, number> = {};
    for (const p of act) {
      const d = totals_gross(p) - pred[p];
      err[p] = round2(d < 0 ? -d * c.betterWeight : d * c.worseWeight);
    }
    const src: Account = c.source === 'pool' ? 'POOL' : 'SYSTEM';
    const order = act.slice().sort((a, b) => err[a] - err[b]);
    let pos = 0;
    while (pos < order.length) {
      const grp = order.filter((p) => err[p] === err[order[pos]]);
      const prize = c.payout.slice(pos, pos + grp.length).reduce((s, x) => s + (x ?? 0), 0);
      if (prize > 0) splitFrom(slot.uid, 'award', src, grp, prize, `어니스트 존 ${pos + 1}위(오차 ${err[grp[0]]})`);
      pos += grp.length;
    }
    if (c.exactBonus) for (const p of act) if (totals_gross(p) === pred[p]) post(slot.uid, 'bonus', src, p, c.exactBonus, '어니스트 존 정확 일치 보너스');
  }
  function totals_gross(p: PlayerId) { return Object.values(perHole).reduce((s, hc) => s + (hc.gross[p] ?? 0), 0); }
}

function pick(b: Record<string, number>, ids: string[]) {
  const o: Record<string, number> = {};
  ids.forEach((i) => (o[i] = round2(b[i])));
  return o;
}
function round2(x: number) { return Math.round(x * 100) / 100; }
function cmpName(c: TeamCompare | string) {
  return ({ sum: '합산', best: '베스트볼', worst: '워스트볼', bestWorst: '베스트+워스트', vegas: '라스베이거스' } as Record<string, string>)[c] ?? c;
}
function lastName(x: string) { return ({ split: '동점자 공동 시상', burn: '소멸', toEventPool: '이벤트 풀로', returnPool: '공동 풀에 잔류' } as Record<string, string>)[x] ?? x; }
function oecdName(c: PenaltyComp) {
  const t = c.target;
  return ({ all: '전원', aboveStart: '본전 초과자만', gainedAtLeast: `+${t.threshold}G 이상 획득자만`, leader: '현재 1위만', top2: '현재 상위 2명만' } as Record<string, string>)[t.type]
    + (t.fromHole || t.toHole ? ` ${t.fromHole ?? 1}~${t.toHole ?? 18}홀` : '');
}
export function metricName(m: string) {
  return ({ strokes: '타수', net: '네트', stableford: '스테이블포드', modStableford: '수정 스테이블포드', putts: '퍼트', pars: '파 개수',
    birdies: '버디 개수', peoria: '페리오 네트', newPeoria: '신페리오 네트', chicago: '시카고(쿼터 대비)', targetHit: '목표 달성', noBogey: '보기 수' } as Record<string, string>)[m] ?? m;
}

export const EVENT_LABELS: Record<string, string> = {
  OB: 'OB', BUNKER: '벙커', HAZARD: '해저드', TREE: '나무', CARTPATH: '카트도로', PRACTICE_SWING: '연습스윙', ENGLISH: '영어 사용',
  WHIFF: '헛스윙', MULLIGAN: '멀리건', SPECIAL_MULLIGAN: '특별 멀리건', LOST_BALL: '분실구', UNPLAYABLE: '언플레이어블', BUNKER_FAIL: '벙커 탈출 실패', BUNKER_TWICE: '연속 벙커',
  FAT: '뒤땅', TOP: '토핑', GREEN_OVER: '그린 오버', MISSION_FAIL: '미션 실패', SLOW_PLAY: '경기 지연', NEAREST: '니어리스트', LONGEST: '롱기스트',
  STRAIGHT: '스트레이트', CHIP_IN: '칩인', SAND_SAVE: '샌드세이브', GIR: '그린 적중', FIR: '페어웨이 적중', BINGO: '빙고', BANGO: '뱅고', BONGO: '봉고',
  MISSION_OK: '미션 성공', CUSTOM: '사용자 이벤트',
  HOLE_IN_ONE: '홀인원', ALBATROSS: '알바트로스', EAGLE: '이글', BIRDIE: '버디', PAR: '파', BOGEY: '보기', DOUBLE_BOGEY: '더블보기',
  TRIPLE_PLUS: '트리플보기 이상', DOUBLE_PAR: '더블파', THREE_PUTT: '3퍼트 이상', FOUR_PUTT: '4퍼트 이상', ONE_PUTT: '1퍼트', NO_PUTT: '노퍼트(칩인 등)',
  PAR_STREAK3: '3연속 파 이상', PAR_STREAK4: '아우디(4연속 파 이상)', PAR_STREAK5: '올림픽(5연속 파 이상)', BIRDIE_STREAK2: '연속 버디', FIRST_BIRDIE: '첫 버디', LAST_HOLE_BIRDIE: '마지막 홀 버디', BOUNCE_BACK: '바운스 백',
};
export function eventLabel(code: string) { return EVENT_LABELS[code] ?? code; }

export const DERIVED_EVENTS = new Set<string>(['HOLE_IN_ONE', 'ALBATROSS', 'EAGLE', 'BIRDIE', 'PAR', 'BOGEY', 'DOUBLE_BOGEY', 'TRIPLE_PLUS', 'DOUBLE_PAR',
  'THREE_PUTT', 'FOUR_PUTT', 'ONE_PUTT', 'NO_PUTT', 'PAR_STREAK3', 'PAR_STREAK4', 'PAR_STREAK5', 'BIRDIE_STREAK2', 'FIRST_BIRDIE', 'LAST_HOLE_BIRDIE', 'BOUNCE_BACK']);
/** 퍼트 입력이 있어야 판정 가능한 이벤트 */
export const PUTT_EVENTS = new Set<string>(['THREE_PUTT', 'FOUR_PUTT', 'ONE_PUTT', 'NO_PUTT']);
