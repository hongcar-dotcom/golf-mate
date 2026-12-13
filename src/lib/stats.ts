// 개인 누적 통계·업적 배지·경기 MVP·개인 하이라이트.
// 게임 계산(엔진)과 분리된 "보여 주기" 전용 계산이며 GOLD 결과를 바꾸지 않는다.
import { compute } from '../engine/engine';
import type { RoundData, GameConfig } from '../engine/types';
import { holeHighlights, type Badge } from './highlights';

export interface RoundLike { id: string; status: string; startedAt: number | null; createdAt: number; config: GameConfig; data: RoundData }

export interface PlayerStats {
  name: string; rounds: number; full: number; avg: number | null; best: number | null;
  birdies: number; eagles: number; pars: number; audi: number; olympic: number;
  wins: number; winStreak: number; bestWinStreak: number; goldNet: number; scores: number[]; mvps: number;
}

/** 경기 MVP: 하이라이트 점수(화려한 기록 3점·좋은 기록 1점) + GOLD 1위 2점, 동점이면 타수 적은 사람 */
export function roundMvp(r: RoundLike, res = compute(r.config, r.data)) {
  const { byHole } = holeHighlights(r.data.players, r.data.holes, r.data.inputs);
  const pts: Record<string, number> = {};
  const top = Math.max(...r.data.players.map((p) => res.balances[p.id] ?? 0));
  for (const p of r.data.players) {
    let s = 0;
    for (const row of Object.values(byHole)) for (const b of row[p.id]?.badges ?? []) s += b.tier === 3 ? 3 : b.tier === 2 ? 1 : 0;
    if ((res.balances[p.id] ?? 0) === top) s += 2;
    pts[p.id] = s;
  }
  const order = r.data.players.slice().sort((a, b) => pts[b.id] - pts[a.id] || (res.totals[a.id]?.gross ?? 0) - (res.totals[b.id]?.gross ?? 0));
  const m = order[0];
  return m ? { id: m.id, name: m.name, points: pts[m.id] } : null;
}

/** 개인 하이라이트: 좋은 기록 이상(tier≥2)을 화려한 순으로 최대 n개 */
export function personalHighlights(data: RoundData, pid: string, n = 3): { hole: number; badge: Badge }[] {
  const { byHole } = holeHighlights(data.players, data.holes, data.inputs);
  const out: { hole: number; badge: Badge }[] = [];
  for (const h of data.holes) for (const b of byHole[h.number]?.[pid]?.badges ?? []) if (b.tier >= 2) out.push({ hole: h.number, badge: b });
  return out.sort((a, b) => b.badge.tier - a.badge.tier || a.hole - b.hole).slice(0, n);
}

/** 이름 기준 누적 통계(같은 이름 = 같은 사람). 완료된 라운딩만, 시간 순 */
export function playerStats(rounds: RoundLike[]): PlayerStats[] {
  const done = rounds.filter((r) => r.status === 'done').sort((a, b) => (a.startedAt ?? a.createdAt) - (b.startedAt ?? b.createdAt));
  const m: Record<string, PlayerStats & { _sum: number }> = {};
  for (const r of done) {
    const res = compute(r.config, r.data);
    const { summary } = holeHighlights(r.data.players, r.data.holes, r.data.inputs);
    const top = Math.max(...r.data.players.map((p) => res.balances[p.id] ?? 0));
    const mvp = roundMvp(r, res);
    for (const p of r.data.players) {
      const s = (m[p.name] ??= { name: p.name, rounds: 0, full: 0, avg: null, best: null, birdies: 0, eagles: 0, pars: 0, audi: 0, olympic: 0, wins: 0, winStreak: 0, bestWinStreak: 0, goldNet: 0, scores: [], mvps: 0, _sum: 0 });
      s.rounds++;
      const sm = summary[p.id];
      if (sm) { s.birdies += sm.birdies; s.eagles += sm.eagles; s.pars += sm.pars; s.audi += sm.audi; s.olympic += sm.olympic; }
      const holesPlayed = res.totals[p.id]?.holes ?? 0;
      if (holesPlayed === r.data.holes.length && r.data.holes.length === 18) {
        const g = res.totals[p.id].gross; s.full++; s._sum += g; s.scores.push(g); s.best = s.best == null ? g : Math.min(s.best, g);
      }
      const start = res.history[0]?.balances[p.id] ?? r.config.startGold;
      s.goldNet += (res.balances[p.id] ?? 0) - (r.config.poolFunding === 'contribute' ? r.config.startGold : start);
      if ((res.balances[p.id] ?? 0) === top) { s.wins++; s.winStreak++; s.bestWinStreak = Math.max(s.bestWinStreak, s.winStreak); } else s.winStreak = 0;
      if (mvp?.id === p.id) s.mvps++;
    }
  }
  return Object.values(m).map(({ _sum, ...s }) => ({ ...s, avg: s.full ? Math.round((_sum / s.full) * 10) / 10 : null }))
    .sort((a, b) => b.rounds - a.rounds || b.goldNet - a.goldNet);
}

export interface Achievement { id: string; icon: string; title: string; desc: string; got: boolean; progress?: string }
export function achievements(s: PlayerStats): Achievement[] {
  const A = (id: string, icon: string, title: string, desc: string, got: boolean, progress?: string): Achievement => ({ id, icon, title, desc, got, progress: got ? undefined : progress });
  return [
    A('first', '⛳', '첫 티샷', '첫 라운딩 완료', s.rounds >= 1, `${s.rounds}/1`),
    A('r10', '🗓️', '시즌 개근', '라운딩 10회', s.rounds >= 10, `${s.rounds}/10`),
    A('birdie1', '🐦', '첫 버디', '버디 1개', s.birdies >= 1, `${s.birdies}/1`),
    A('birdie10', '🐦', '버디 헌터', '누적 버디 10개', s.birdies >= 10, `${s.birdies}/10`),
    A('eagle', '🦅', '이글 클럽', '이글 이상 1개', s.eagles >= 1),
    A('audi', '🚗', '아우디 오너', '4연속 파 달성', s.audi >= 1),
    A('olympic', '🏅', '올림픽 메달', '5연속 파 달성', s.olympic >= 1),
    A('b100', '💯', '백돌이 탈출', '18홀 99타 이하', s.best != null && s.best < 100),
    A('b90', '🎯', '보기 플레이어', '18홀 89타 이하', s.best != null && s.best < 90),
    A('single', '💎', '싱글 골퍼', '18홀 81타 이하', s.best != null && s.best <= 81),
    A('win1', '🏆', '첫 우승', 'GOLD 1위 1회', s.wins >= 1),
    A('win3', '🔥', '3연승', '연속 3경기 1위', s.bestWinStreak >= 3, `${s.bestWinStreak}/3`),
    A('mvp', '⭐', 'MVP', '경기 MVP 선정', s.mvps >= 1),
  ];
}

/** 누가 "나"인지: 가장 많이 참가한 이름(동률이면 첫 번째) */
export function guessMe(stats: PlayerStats[]): PlayerStats | null {
  return stats.slice().sort((a, b) => b.rounds - a.rounds)[0] ?? null;
}
