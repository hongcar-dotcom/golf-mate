// 규칙 기반 오늘의 게임 추천(AI 없이도 동작). 점수는 아래의 투명한 휴리스틱으로만 계산하고,
// 게임 GOLD 결과를 만들거나 바꾸지 않는다.
import type { Player } from '../engine/types';
import { GAMES_BY_ID, composeGames } from '../engine/catalog';
import { defaultHoles } from '../engine/composer';
import { bestTeams } from './fun';

export type Relation = 'friends' | 'colleagues' | 'business' | 'firstMeet' | 'club' | 'couples' | 'family' | 'some' | 'date';
export interface Situation { relation: Relation; competitive: 'low' | 'mid' | 'high'; dinner: boolean; drinking: boolean }

export interface Recommendation {
  kind: 'fair' | 'fun' | 'comfy';
  title: string;
  gameIds: string[];
  reason: string[];
  team: string;
  handicap: string;
  startGold: number;
  penalty: string;
  bonus: string;
  rulePreset: string;
  complexity: number;
  fairness: number;
  beginnerFit: number;
  nineteen: string;
  formula: string;
  plan?: TeamPlan;
}

export function estimateHandicap(p: Player): number {
  if (p.recentScores?.length) return Math.max(0, Math.round(p.recentScores.slice(-3).reduce((s, x) => s + x, 0) / Math.min(3, p.recentScores.length) - 72));
  return Math.max(0, Math.round(p.handicap));
}

export function recommend(players: Player[], sit: Situation): Recommendation[] {
  const n = players.length;
  const hcs = players.map(estimateHandicap);
  const spread = n ? Math.max(...hcs) - Math.min(...hcs) : 0;
  const four = n === 4;
  const polite = sit.relation === 'business' || sit.relation === 'firstMeet';
  const complexityOf = (ids: string[]) => Math.min(5, Math.max(...ids.map((i) => GAMES_BY_ID[i]?.complexity ?? 1)) + (ids.length > 2 ? 1 : 0));
  // 공정성 휴리스틱: 100 − 실력차×가중치(네트면 0.4, 그로스면 2.5) − 무작위성 보정
  const fairness = (net: boolean, rotate: boolean) => Math.max(10, Math.round(100 - spread * (net ? 0.4 : 2.5) + (rotate ? 5 : 0)));
  const beginner = (protect: boolean, ids: string[]) => Math.max(10, Math.min(100, Math.round(70 + (protect ? 20 : 0) - (complexityOf(ids) - 1) * 10 - (spread > 10 && !protect ? 10 : 0))));
  const nineteenType = sit.relation === 'business' ? '프라이빗 룸 한정식·한우(조용한 대화)' : sit.relation === 'some' || sit.relation === 'date' ? '분위기 좋은 와인바·파스타(음주 시 대리운전)' : sit.relation === 'couples' || sit.relation === 'family' ? '부부동반 친목: 브런치·한정식' : sit.drinking ? '단체석 고깃집 + 대리운전 연계' : '귀갓길 국밥·해장국';

  const three = n === 3;
  const fairIds = four ? (spread >= 10 ? ['team_hc'] : ['rot3']) : three ? ['nines'] : ['skins_hc'];
  const funIds = four ? (polite ? ['ppopgi', 'nearest', 'audi'] : sit.competitive === 'high' ? ['hussein13', 'oppa33h', 'trash'] : ['vegas_kr', 'cards5', 'nearest'])
    : three ? (polite ? ['split_sixes', 'nearest'] : ['split_sixes', 'oppa33h', 'trash']) : polite ? ['skins', 'nearest'] : ['skins', 'oppa33h', 'nearest'];
  const comfyIds = ['gm_boss_fun', 'honest', 'audi'];

  const recs: Recommendation[] = [
    { kind: 'fair', title: '가장 공정한 게임', gameIds: fairIds,
      reason: [spread >= 10 ? `핸디캡 차이 ${spread}타 → 네트(핸디캡) 적용 팀전` : `실력차 ${spread}타로 크지 않음 → 3홀마다 파트너를 바꿔 운 요소 분산`, four ? '모든 참가자가 서로 한 팀이 됨' : '인원이 4명이 아니어서 개인 핸디캡 스킨스'],
      team: four ? (spread >= 10 ? '고정팀(고수+초보 혼합 권장)' : '3홀 교체 AB-CD→AC-BD→AD-BC') : '개인전', handicap: spread >= 10 ? '홀 SI 기준 네트' : '없음(스크라치)',
      startGold: 100, penalty: '없음', bonus: '없음', rulePreset: sit.competitive === 'high' ? 'tight' : 'amateur',
      complexity: complexityOf(fairIds), fairness: fairness(spread >= 10, !(spread >= 10) && four), beginnerFit: beginner(false, fairIds), nineteen: nineteenType,
      formula: `공정성 = 100 − 실력차(${spread})×${spread >= 10 ? '0.4(네트)' : '2.5(그로스)'}${four && spread < 10 ? ' + 5(파트너 교체)' : ''}` },
    { kind: 'fun', title: '가장 재미있는 게임', gameIds: funIds,
      reason: [polite ? '접대·첫 만남: 창피를 주는 페널티 제외, 뽑기로 웃음 요소 + 아우디 연속 파 보너스' : sit.competitive === 'high' && four ? '매 홀 한 명이 3명과 맞서는 독고다이 + 오빠삼삼해 벌칙 + 트래시 보너스' : four ? '매 홀 뽑기 라스베이거스 + 카드가 오가는 5장의 카드로 끝까지 긴장' : three ? '3명 전용 스플릿 식스(4-2-0)로 매 홀 순위 싸움' : '스킨스 이월 + 벌칙으로 반전', '니어리스트·보너스로 한 방 역전'],
      team: four ? (polite ? '매 홀 뽑기' : sit.competitive === 'high' ? '매 홀 1:3 교대' : '매 홀 뽑기') : '개인전', handicap: '없음', startGold: 100,
      penalty: polite ? '없음' : four && sit.competitive !== 'high' ? '5장의 카드(보유 카드당 −5G)' : '오빠삼삼해(홀당 5G 상한)', bonus: polite ? '니어리스트 +10G · 아우디/올림픽' : '니어리스트·트래시',
      rulePreset: polite ? 'business' : 'fun', complexity: complexityOf(funIds), fairness: fairness(false, true), beginnerFit: beginner(false, funIds), nineteen: nineteenType,
      formula: `공정성 = 100 − 실력차(${spread})×2.5 + 5(교체/뽑기)` },
    { kind: 'comfy', title: '가장 편안한 게임', gameIds: comfyIds,
      reason: ['핸디캡 스킨스 + 동점 공동 시상으로 잃을 부담 최소', '0G 보호·홀당 3G·라운드 30G 상한', '어니스트 존으로 자기 실력 예측 대결 + 아우디(4연속 파) 보너스'],
      team: '개인전', handicap: '홀 SI 기준 네트', startGold: 100, penalty: '없음', bonus: '바운스 백 +5G, 파 +1G, 아우디 +10G',
      rulePreset: sit.relation === 'couples' || sit.relation === 'family' || sit.relation === 'some' || sit.relation === 'date' ? 'couple' : polite ? 'business' : 'fun',
      complexity: complexityOf(comfyIds), fairness: fairness(true, false), beginnerFit: beginner(true, comfyIds), nineteen: nineteenType,
      formula: `공정성 = 100 − 실력차(${spread})×0.4(네트), 초보 적합도 +20(보호 모드)` },
  ];
  return recs.map((x, i) => ({ ...x, title: `추천 ${i + 1} · ${x.title}`, plan: teamPlan(x.gameIds, players) }));
}

export interface TeamPlan { icon: string; text: string; order?: string[]; teams?: [string[], string[]] }

/** 추천 게임에 맞는 팀 구성: 실제로 짜 본 설정(팀 방식)을 보고 고정팀·교체는 찰떡궁합 팀으로 시작, 1:3은 핸디 최강자부터 */
export function teamPlan(gameIds: string[], players: Player[]): TeamPlan {
  const nm = (id: string) => players.find((p) => p.id === id)?.name ?? '';
  const holes = defaultHoles();
  let cfg;
  try { cfg = composeGames(gameIds, { players, holes, seed: 'plan' }); } catch { return { icon: '🏆', text: '개인전 — 각자도생' }; }
  const comps = cfg.slots.map((s) => s.comp);
  const tm = comps.map((c) => (c.kind === 'teamMatch' ? c.team : c.kind === 'skins' ? c.team : undefined)).find(Boolean);
  if (comps.some((c) => c.kind === 'lone') && players.length >= 3) {
    const order = players.slice().sort((a, b) => a.handicap - b.handicap).map((p) => p.id);
    return { icon: '🐺', text: `1:3 독고다이 — 1번 홀은 핸디 최강자 ${nm(order[0])}부터, 매 홀 돌아가며 혼자 ${players.length - 1}명과 승부`, order };
  }
  if (tm && players.length === 4) {
    if (tm.scheme === 'draw' || tm.scheme === 'random') return { icon: '🎲', text: '매 홀 제비뽑기로 짝꿍 결정 — 오늘의 운명은 하늘에' };
    const b = bestTeams(players);
    if (b) {
      const vs = `${b.teams[0].map(nm).join('·')} vs ${b.teams[1].map(nm).join('·')}`;
      const order = [...b.teams[0], ...b.teams[1]];
      if (tm.scheme === 'fixed') return { icon: '💞', text: `찰떡궁합 고정팀: ${vs} (핸디 합 ${b.hcp[0]}:${b.hcp[1]})`, order, teams: b.teams };
      if (tm.scheme === 'rotate') return { icon: '🔄', text: `첫 ${tm.every ?? 3}홀은 찰떡궁합 팀(${vs})으로 시작, ${tm.every ?? 3}홀마다 짝꿍 교체`, order, teams: b.teams };
      return { icon: '🤝', text: `시작 팀: ${vs}`, order, teams: b.teams };
    }
  }
  return { icon: '🏆', text: `개인전 — ${players.length}명 모두 라이벌, 각자도생` };
}

/** 최근 3경기 평균 기반 목표(예상) 스코어 추천 */
export function suggestPrediction(p: Player): number | null {
  if (!p.recentScores?.length) return p.handicap ? 72 + Math.round(p.handicap) : null;
  const last = p.recentScores.slice(-3);
  return Math.round(last.reduce((s, x) => s + x, 0) / last.length);
}
