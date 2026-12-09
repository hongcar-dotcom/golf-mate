// 라운딩 종료 시상식(규칙 기반). 모욕적 표현 금지, 공개 여부 선택 가능.
import type { EngineResult, Player, RoundData } from '../engine/types';

export interface Award { id: string; title: string; who: string[]; why: string; sensitive?: boolean }

export function makeAwards(round: RoundData, res: EngineResult): Award[] {
  const ps = round.players;
  const out: Award[] = [];
  const name = (id: string) => ps.find((p) => p.id === id)?.name ?? id;
  const best = (f: (p: Player) => number, higher = true) => {
    const vals = ps.map((p) => ({ id: p.id, v: f(p) })).filter((x) => Number.isFinite(x.v));
    if (!vals.length) return { ids: [] as string[], v: 0 };
    const target = higher ? Math.max(...vals.map((x) => x.v)) : Math.min(...vals.map((x) => x.v));
    return { ids: vals.filter((x) => x.v === target).map((x) => x.id), v: target };
  };
  const ev = (p: Player, k: string) => res.totals[p.id]?.events[k] ?? 0;
  const gold = (p: Player) => res.balances[p.id] ?? 0;

  const g = best(gold);
  out.push({ id: 'gold', title: '오늘의 황금손', who: g.ids, why: `최종 ${g.v}G` });
  const b = best((p) => ev(p, 'BIRDIE') + ev(p, 'EAGLE') * 2 + ev(p, 'HOLE_IN_ONE') * 3);
  if (b.v > 0) out.push({ id: 'birdie', title: '버디 부자', who: b.ids, why: `버디 이상 ${b.v}점(이글 2점)` });
  const ps2 = best((p) => ev(p, 'PAR'));
  if (ps2.v > 0) out.push({ id: 'par', title: '파 세이브 장인', who: ps2.ids, why: `파 ${ps2.v}개` });
  const putts = best((p) => (res.totals[p.id]?.putts ? res.totals[p.id].putts : Infinity), false);
  if (putts.ids.length && Number.isFinite(putts.v) && putts.v > 0) out.push({ id: 'putt', title: '퍼팅의 신', who: putts.ids, why: `총 ${putts.v}퍼트` });
  const revolt = best((p) => {
    if (!p.recentScores?.length) return -Infinity;
    const avg = p.recentScores.reduce((s, x) => s + x, 0) / p.recentScores.length;
    return Math.round(avg - (res.totals[p.id]?.gross ?? avg));
  });
  if (revolt.ids.length && revolt.v > 0) out.push({ id: 'revolt', title: '백돌이의 반란', who: revolt.ids, why: `최근 평균보다 ${revolt.v}타 개선` });
  const lucky = best((p) => ev(p, 'NEAREST') + ev(p, 'LONGEST') + ev(p, 'CHIP_IN') + ev(p, 'NO_PUTT') + ev(p, 'SAND_SAVE'));
  if (lucky.v > 0) out.push({ id: 'lucky', title: '오늘의 행운왕', who: lucky.ids, why: `니어·롱기·칩인 등 ${lucky.v}회` });
  const bunker = best((p) => ev(p, 'BUNKER'));
  if (bunker.v >= 2) out.push({ id: 'bunker', title: '벙커 VIP', who: bunker.ids, why: `벙커 ${bunker.v}회 방문(모래 체험 감사)`, sensitive: true });
  const bounce = best((p) => ev(p, 'BOUNCE_BACK'));
  if (bounce.v > 0) out.push({ id: 'bounce', title: '위기탈출왕', who: bounce.ids, why: `바운스 백 ${bounce.v}회` });

  // 전반의 왕·후반의 반전
  const h9 = res.history.find((x) => x.hole === 9);
  const last = res.history[res.history.length - 1];
  if (h9 && last && res.finished) {
    const front = best((p) => h9.balances[p.id] - (res.history[0].balances[p.id] ?? 0));
    const back = best((p) => last.balances[p.id] - h9.balances[p.id]);
    out.push({ id: 'front', title: '전반의 왕', who: front.ids, why: `전반 ${signed(front.v)}G` });
    out.push({ id: 'back', title: '후반의 반전', who: back.ids, why: `후반 ${signed(back.v)}G` });
  }
  // 역전의 순간: 선두가 바뀐 마지막 홀
  let leader: string | null = null;
  let flip: { hole: number; id: string } | null = null;
  for (const h of res.history.slice(1)) {
    const max = Math.max(...ps.map((p) => h.balances[p.id]));
    const leaders = ps.filter((p) => h.balances[p.id] === max).map((p) => p.id);
    if (leaders.length === 1 && leaders[0] !== leader) { if (leader) flip = { hole: h.hole, id: leaders[0] }; leader = leaders[0]; }
  }
  if (flip) out.push({ id: 'comeback', title: '역전의 순간', who: [flip.id], why: `${flip.hole === 19 ? '최종 정산' : `${flip.hole}번 홀`}에서 선두 탈환` });
  // 가장 좋은 파트너(팀 게임)
  const pairWins: Record<string, number> = {};
  for (const rep of res.reports) {
    if (!rep.teams) continue;
    for (const t of rep.teams) {
      const gain = t.reduce((s, id) => s + (rep.deltas[id] ?? 0), 0);
      if (gain > 0) { const k = t.slice().sort().join('|'); pairWins[k] = (pairWins[k] ?? 0) + gain; }
    }
  }
  const bestPair = Object.entries(pairWins).sort((a, b) => b[1] - a[1])[0];
  if (bestPair) out.push({ id: 'partner', title: '가장 좋은 파트너', who: bestPair[0].split('|'), why: `함께 ${bestPair[1]}G 합작` });
  // 19번 홀 회장님: 명예 칭호(비용 부담과 무관)
  const mood = best((p) => Object.entries(res.totals[p.id]?.events ?? {}).filter(([k]) => ['NEAREST', 'LONGEST', 'CHIP_IN', 'BIRDIE', 'MISSION_OK'].includes(k)).reduce((s, [, v]) => s + v, 0) + gold(p) / 1000);
  out.push({ id: 'chair', title: '19번 홀 회장님', who: mood.ids.slice(0, 1), why: '건배사 담당 명예 칭호 — 비용 부담과 무관' });
  // 전원 공동 수상은 의미가 없으므로 제외(황금손·회장님 제외)
  return out.filter((a) => a.who.length && (a.who.length < ps.length || a.id === 'gold')).map((a) => ({ ...a, who: a.who.map(name) }));
}

function signed(v: number) { return v > 0 ? `+${v}` : `${v}`; }
