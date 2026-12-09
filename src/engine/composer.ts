import type { Component, ComponentSlot, GameConfig, HoleInfo, Player, RoundData } from './types';
import { compute } from './engine';
import { hashString, mulberry32 } from './rng';

export const DEFAULT_PARS_72 = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5];

export function defaultHoles(pars = DEFAULT_PARS_72): HoleInfo[] {
  return pars.map((par, i) => ({ number: i + 1, par, si: null }));
}

export const TEAM_KINDS = new Set(['teamMatch']);
export function usesTeams(c: Component) {
  return c.kind === 'teamMatch' || (c.kind === 'skins' && !!c.team);
}

export interface Check { level: 'error' | 'warn' | 'info'; text: string; fix?: string }

/** 호환성·안전 검사: 선택 즉시 경고하고 수정안을 제시 */
export function validateConfig(cfg: GameConfig, players: Player[], round?: Pick<RoundData, 'predictions'>): Check[] {
  const out: Check[] = [];
  const n = players.length;
  const mains = cfg.slots.filter((s) => s.role === 'main');
  if (mains.length === 0) out.push({ level: 'error', text: '메인 게임이 없습니다.', fix: '게임 1개를 메인으로 지정하세요.' });
  if (mains.length > 1) out.push({ level: 'warn', text: `메인 게임이 ${mains.length}개입니다. 메인 1개 + 서브 1~2개를 권장합니다.` });
  if (cfg.slots.length > 4) out.push({ level: 'warn', text: `동시 진행 게임이 ${cfg.slots.length}개로 복잡합니다.`, fix: '초보자 모임은 3개 이하를 권장합니다.' });
  const pool = cfg.poolFunding === 'contribute' ? players.reduce((s, p) => s + (cfg.startGoldBy?.[p.id] ?? cfg.startGold), 0) : 0;
  let planned = 0;
  for (const s of cfg.slots) {
    const c = s.comp;
    if (usesTeams(c) && n !== 4) out.push({ level: 'error', text: `${s.label}: 2:2 팀 게임은 정확히 4명이 필요합니다(현재 ${n}명).`, fix: '1:3 독립군/후세인 또는 스킨스를 고르세요.' });
    if (c.kind === 'lone' && n < 3) out.push({ level: 'error', text: `${s.label}: 3명 이상 필요합니다.` });
    if (c.kind === 'lone' && c.wolf && n !== 4) out.push({ level: 'error', text: `${s.label}: 울프는 4명 기준으로 구현되어 있습니다.` });
    if (c.kind === 'skins' && c.mode === 'pool' && cfg.poolFunding !== 'contribute') out.push({ level: 'error', text: `${s.label}: 공동 풀 스킨스는 '공동 GOLD 풀 적립'이 켜져 있어야 합니다.`, fix: '공동 풀을 켜거나 개별 포인트 방식으로 바꾸세요.' });
    if (c.kind === 'skins' && c.mode === 'pool') planned += Array.from({ length: 18 }, (_, i) => (i >= 9 && c.backNineValue != null ? c.backNineValue : c.holeValue)).reduce((a, b) => a + b, 0);
    if (c.kind === 'segmentRank' && c.source === 'pool') {
      if (cfg.poolFunding !== 'contribute') out.push({ level: 'error', text: `${s.label}: 풀 시상에는 공동 GOLD 풀이 필요합니다.` });
      planned += c.segments.reduce((sum, _, i) => sum + (c.payoutBySegment?.[i] ?? c.payout).reduce((a, b) => a + b, 0), 0);
    }
    if (c.kind === 'teamMatch' && c.mode === 'pool' && cfg.poolFunding !== 'contribute') out.push({ level: 'error', text: `${s.label}: 풀 시상 팀전에는 공동 GOLD 풀이 필요합니다.` });
    if ((c.kind === 'segmentRank') && (c.metric === 'peoria' || c.metric === 'newPeoria') && !(c.hiddenHoles?.length)) out.push({ level: 'error', text: `${s.label}: 숨김홀이 지정되지 않았습니다.`, fix: '숨김홀 자동 선정을 누르세요.' });
    if (c.kind === 'segmentRank' && c.metric === 'putts') out.push({ level: 'info', text: `${s.label}: 모든 홀에서 퍼트 수 입력이 필요합니다.` });
    if (c.kind === 'honestJohn' && round && Object.keys(round.predictions ?? {}).length < n) out.push({ level: 'warn', text: '어니스트 존: 예상 스코어를 입력하지 않은 참가자가 있습니다(해당자 제외).' });
    if (c.kind === 'bonus' && c.source === 'eventPool' && !(cfg.poolFunding === 'contribute' && cfg.eventReserve > 0)) out.push({ level: 'error', text: `${s.label}: 이벤트 풀이 없습니다.`, fix: '공동 풀 이벤트 확보량을 설정하거나 보너스 지급원을 "시스템 발행"으로 바꾸세요.' });
    if (c.kind === 'penalty' && (c.destination === 'pool' || c.destination === 'eventPool') && cfg.poolFunding !== 'contribute') out.push({ level: 'info', text: `${s.label}: 페널티가 공동 풀로 회수되어 종료 시 잔여 처리 규칙(${cfg.poolLeftover})으로 배분됩니다.` });
    if (c.kind === 'skins' && c.mode === 'perOpponent' && cfg.poolFunding === 'contribute' && cfg.floor === 'zero') out.push({ level: 'warn', text: `${s.label}: 공동 풀 적립 후 보유 GOLD가 0이라 0G 보호가 켜지면 개별 포인트 차감이 거의 일어나지 않습니다.`, fix: '공동 풀 스킨스를 쓰거나 공동 풀을 끄세요.' });
  }
  const kinds = cfg.slots.map((s) => s.comp.kind);
  if (kinds.filter((k) => k === 'penalty').length > 1) out.push({ level: 'warn', text: '페널티 모듈이 2개 이상입니다. 같은 이벤트가 이중 차감될 수 있습니다.', fix: '하나의 페널티 모듈(예: G7)로 합치세요.' });
  if (kinds.filter((k) => k === 'cards').length > 1) out.push({ level: 'warn', text: '카드 게임이 2개입니다.' });
  if (cfg.poolFunding === 'contribute') {
    const avail = pool - cfg.eventReserve;
    if (planned > avail) out.push({ level: 'error', text: `계획된 시상 ${planned}G가 일반 시상 풀 ${avail}G를 초과합니다.`, fix: '홀당 시상액을 줄이거나 시작 GOLD를 늘리세요.' });
    else if (planned > 0 && planned < avail) out.push({ level: 'info', text: `일반 시상 계획 ${planned}G / 풀 ${avail}G — 남는 ${avail - planned}G는 종료 시 '${leftName(cfg.poolLeftover)}' 처리됩니다.` });
  }
  return out;
}
function leftName(x: string) { return ({ splitEqual: '균등 배분', burn: '소멸', toLeader: '1위에게', returnEqual: '균등 반환' } as Record<string, string>)[x] ?? x; }

/** 페널티 예상 범위: 1인 최대 차감 가능량 */
export function penaltyRange(cfg: GameConfig): { perHoleMax: number; roundMax: number; lines: string[] } {
  let perHoleMax = 0;
  const lines: string[] = [];
  for (const s of cfg.slots) {
    const c = s.comp;
    if (c.kind === 'penalty') {
      const vals = c.items.map((i) => i.value).filter((v) => v > 0);
      let h = c.perHoleFirstOnly || c.mostSevereOnly ? Math.max(0, ...vals) : vals.reduce((a, b) => a + b, 0);
      if (!c.countRepeats) { /* 종류별 1회 */ } else lines.push(`${s.label}: 같은 이벤트 반복 시 횟수만큼 추가 차감(상한 없으면 무제한)`);
      if (c.perHoleCap != null) h = Math.min(h, c.perHoleCap);
      perHoleMax += h;
      const r = Math.min(c.roundCap ?? Infinity, h * 18);
      lines.push(`${s.label}: 홀당 최대 ${h}G, 라운드 최대 ${r}G`);
    }
    if (c.kind === 'cards') lines.push(`${s.label}: 카드 ${c.cards.length}장 × ${c.valueEach}G = 최대 ${c.cards.length * c.valueEach}G${c.resetAtTurn ? ' (전·후반 각각)' : ''}`);
  }
  if (cfg.perHoleLossCap != null) { perHoleMax = Math.min(perHoleMax, cfg.perHoleLossCap); lines.push(`전체 홀당 차감 상한 ${cfg.perHoleLossCap}G 적용`); }
  let roundMax = perHoleMax * 18;
  if (cfg.roundLossCap != null) { roundMax = Math.min(roundMax, cfg.roundLossCap); lines.push(`라운드 차감 상한 ${cfg.roundLossCap}G 적용`); }
  return { perHoleMax, roundMax, lines };
}

/** 가상 스코어 시뮬레이션: 핸디캡 기반 결정론적 랜덤 스코어로 N회 실행 */
export function simulate(cfg: GameConfig, players: Player[], holes: HoleInfo[], runs = 200, seed = 'sim') {
  const stats: Record<string, { min: number; max: number; sum: number }> = {};
  players.forEach((p) => (stats[p.id] = { min: Infinity, max: -Infinity, sum: 0 }));
  for (let r = 0; r < runs; r++) {
    const rnd = mulberry32(hashString(`${seed}|${r}`));
    const inputs: RoundData['inputs'] = {};
    for (const h of holes) {
      const scores: RoundData['inputs'][number]['scores'] = {};
      for (const p of players) {
        const exp = h.par + p.handicap / 18;
        const x = rnd() + rnd() + rnd() - 1.5; // 근사 정규
        const strokes = Math.max(1, Math.round(exp + x * 1.1));
        const putts = Math.min(strokes, Math.max(0, Math.round(1.9 + (rnd() - 0.5) * 1.6)));
        const events: Record<string, number> = {};
        if (rnd() < 0.06 + p.handicap / 400) events.OB = 1;
        if (rnd() < 0.12) events.BUNKER = 1;
        if (rnd() < 0.05) events.HAZARD = 1;
        if (rnd() < 0.04) events.TREE = 1;
        if (h.par === 3 && rnd() < 0.25) events.NEAREST = 1;
        scores[p.id] = { strokes, putts, events };
      }
      inputs[h.number] = { scores, wolfChoice: 'LONE' };
    }
    const preds: Record<string, number> = {};
    players.forEach((p) => (preds[p.id] = 72 + p.handicap));
    const res = compute(cfg, { players, holes, inputs, seed: `${seed}|${r}`, predictions: preds });
    for (const p of players) {
      const b = res.balances[p.id];
      const st = stats[p.id];
      st.min = Math.min(st.min, b); st.max = Math.max(st.max, b); st.sum += b;
    }
  }
  return players.map((p) => ({ id: p.id, name: p.name, min: stats[p.id].min, max: stats[p.id].max, avg: Math.round(stats[p.id].sum / runs) }));
}

let uidCounter = 0;
export function slot(gameId: string, label: string, comp: Component, role: 'main' | 'sub' = 'sub'): ComponentSlot {
  uidCounter++;
  return { uid: `${gameId}-${uidCounter.toString(36)}`, role, gameId, label, comp };
}

/** 특별 멀리건: 규정 멀리건을 다 쓴 뒤 GOLD를 내고 쓰는 멀리건. 낸 GOLD는 공동 풀로 */
export function specialMulliganSlot(price: number): ComponentSlot {
  return slot('special_mulligan', `특별 멀리건 ${price}G`, { kind: 'penalty', preset: 'specialMulligan', items: [{ code: 'SPECIAL_MULLIGAN', value: price }],
    perHoleFirstOnly: false, countRepeats: true, mostSevereOnly: false, destination: 'pool', target: { type: 'all' } });
}

export function baseConfig(partial: Partial<GameConfig> = {}): GameConfig {
  return {
    name: '오늘의 게임', ruleVersion: '2.0.0', startGold: 100, poolFunding: 'none', eventReserve: 0, floor: 'none',
    maxStrokes: 'doublePar', poolLeftover: 'splitEqual', slots: [], ...partial,
  };
}

/** 페리오/신페리오 숨김홀 자동 선정(시드 기반, 신페리오: 파 합 48 = 파3×2·파4×8·파5×2) */
export function pickHiddenHoles(holes: HoleInfo[], seed: string, mode: 'newPeoria' | 'peoria'): number[] {
  const rnd = mulberry32(hashString(`${seed}|hidden|${mode}`));
  const byPar = (par: number) => holes.filter((h) => h.par === par).map((h) => h.number).sort(() => 0);
  const take = (arr: number[], k: number) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, k);
  };
  const need = mode === 'newPeoria' ? { 3: 2, 4: 8, 5: 2 } : { 3: 1, 4: 4, 5: 1 };
  const out = [...take(byPar(3), need[3]), ...take(byPar(4), need[4]), ...take(byPar(5), need[5])];
  return out.sort((a, b) => a - b);
}
