// 스코어 하이라이트: 타수만으로 확실히 알 수 있는 기록만 강조(추측 없음).
// 아우디 = 4연속 파(링 4개), 올림픽 = 5연속 파(오륜), 줄버디 = 연속 버디, 양파 = 더블파.
import type { HoleInfo, HoleInput, Player } from '../engine/types';

export interface Badge { icon: string; text: string; tier: 1 | 2 | 3 } // 3 = 가장 화려하게
export interface PlayerHole { strokes: number; d: number; parRun: number; birdieRun: number; badges: Badge[] }
export interface PlayerSummary { birdies: number; pars: number; bogeys: number; worse: number; eagles: number; bestParRun: number; audi: number; olympic: number; yangpa: number }

export function scoreBadge(strokes: number, par: number): Badge {
  const d = strokes - par;
  if (strokes === 1) return { icon: '🎯', text: '홀인원!!!', tier: 3 };
  if (d <= -3) return { icon: '🦢', text: '알바트로스!!', tier: 3 };
  if (d === -2) return { icon: '🦅', text: '이글!', tier: 3 };
  if (d === -1) return { icon: '🐦', text: '버디', tier: 2 };
  if (d === 0) return { icon: '✅', text: '파', tier: 1 };
  if (strokes >= par * 2) return { icon: '🧅', text: '양파(더블파)', tier: 1 };
  if (d === 1) return { icon: '🙂', text: '보기', tier: 1 };
  if (d === 2) return { icon: '😅', text: '더블보기', tier: 1 };
  return { icon: '😵', text: '트리플 이상', tier: 1 };
}

/** 홀 순서대로 각 참가자의 기록·연속 기록·배지 계산. 타수가 비면 그 사람은 그 홀부터 멈춤 */
export function holeHighlights(players: Player[], holes: HoleInfo[], inputs: Record<number, HoleInput>) {
  const byHole: Record<number, Record<string, PlayerHole>> = {};
  const summary: Record<string, PlayerSummary> = {};
  const run: Record<string, { par: number; birdie: number; prevBad: boolean; stop: boolean }> = {};
  for (const p of players) {
    summary[p.id] = { birdies: 0, pars: 0, bogeys: 0, worse: 0, eagles: 0, bestParRun: 0, audi: 0, olympic: 0, yangpa: 0 };
    run[p.id] = { par: 0, birdie: 0, prevBad: false, stop: false };
  }
  let firstBirdie = false;
  const firstPar: Record<string, boolean> = {};
  for (const h of holes) {
    const row: Record<string, PlayerHole> = {};
    for (const p of players) {
      const st = run[p.id];
      const g = inputs[h.number]?.scores[p.id]?.strokes;
      if (st.stop || g == null) { st.stop = true; continue; }
      const d = g - h.par;
      const badges: Badge[] = [scoreBadge(g, h.par)];
      const sm = summary[p.id];
      if (d <= -2) sm.eagles++; else if (d === -1) sm.birdies++; else if (d === 0) sm.pars++; else if (d === 1) sm.bogeys++; else sm.worse++;
      if (g >= h.par * 2) sm.yangpa++;
      st.par = d <= 0 ? st.par + 1 : 0;
      st.birdie = d <= -1 ? st.birdie + 1 : 0;
      sm.bestParRun = Math.max(sm.bestParRun, st.par);
      if (st.par === 3) badges.push({ icon: '🔥', text: '3연속 파 — 아우디까지 1홀!', tier: 1 });
      if (st.par === 4) { badges.push({ icon: '🚗', text: '아우디! 4연속 파', tier: 3 }); sm.audi++; }
      if (st.par === 5) { badges.push({ icon: '🏅', text: '올림픽! 5연속 파', tier: 3 }); sm.olympic++; }
      if (st.par >= 6) badges.push({ icon: '🚀', text: `${st.par}연속 파 행진`, tier: 3 });
      if (st.birdie >= 2) badges.push({ icon: '🐦', text: `줄버디 ${st.birdie}연속!`, tier: 3 });
      if (d <= 0 && !firstPar[p.id]) { firstPar[p.id] = true; if (d === 0) badges.push({ icon: '🎉', text: '오늘의 첫 파!', tier: 2 }); }
      if (d <= -1 && st.prevBad) badges.push({ icon: '↩️', text: '바운스 백(보기 뒤 버디)', tier: 2 });
      st.prevBad = d >= 1;
      row[p.id] = { strokes: g, d, parRun: st.par, birdieRun: st.birdie, badges };
    }
    const ids = Object.keys(row);
    if (!firstBirdie) {
      const bs = ids.filter((id) => row[id].d <= -1);
      if (bs.length) { bs.forEach((id) => row[id].badges.push({ icon: '✨', text: '오늘의 첫 버디', tier: 2 })); firstBirdie = true; }
    }
    if (ids.length === players.length && ids.length >= 2) {
      const min = Math.min(...ids.map((id) => row[id].strokes));
      const top = ids.filter((id) => row[id].strokes === min);
      if (top.length === 1) row[top[0]].badges.push({ icon: '👑', text: '이번 홀 단독 1등', tier: 2 });
    }
    byHole[h.number] = row;
  }
  return { byHole, summary };
}

/** 한 줄 축하 멘트(가장 화려한 배지 기준). 없으면 null */
export function headline(players: Player[], row: Record<string, PlayerHole> | undefined): string | null {
  if (!row) return null;
  let best: { tier: number; text: string } | null = null;
  for (const p of players) {
    const ph = row[p.id];
    if (!ph) continue;
    for (const b of ph.badges) if (b.tier >= 2 && (!best || b.tier > best.tier)) best = { tier: b.tier, text: `${b.icon} ${p.name} ${b.text}` };
  }
  return best?.text ?? null;
}

export interface TeamBoard { teams: [string[], string[]]; strokes: [number, number]; wins: [number, number]; halves: number; holes: number; gold: [number, number]; fixed: boolean }

/** 2:2 누적 점수판: 계산된 홀까지 팀 누적 타수, 홀 매치 승·무(그 홀 팀 GOLD 증감으로 판정), 팀 GOLD 합계.
 *  팀이 홀마다 바뀌면(교체·뽑기) fixed=false — 누적 타수·승수 대신 이번 홀 팀만 의미가 있음 */
export function teamBoard(
  holes: HoleInfo[], inputs: Record<number, HoleInput>, teamsByHole: Record<number, [string[], string[]]>,
  reports: { hole: number; deltas: Record<string, number> }[], balances: Record<string, number>, current?: [string[], string[]],
): TeamBoard | null {
  const key = (t: [string[], string[]]) => [t[0].slice().sort().join(','), t[1].slice().sort().join(',')].sort().join('|');
  const done = reports.map((r) => r.hole).filter((h) => teamsByHole[h]);
  const base = current ?? (done.length ? teamsByHole[done[done.length - 1]] : undefined);
  if (!base || base[0].length !== 2 || base[1].length !== 2) return null;
  const fixed = done.every((h) => key(teamsByHole[h]) === key(base));
  const inA = (id: string) => base[0].includes(id);
  const strokes: [number, number] = [0, 0], wins: [number, number] = [0, 0];
  let halves = 0;
  for (const h of holes) {
    const rep = reports.find((r) => r.hole === h.number);
    if (!rep || !teamsByHole[h.number]) continue;
    const t = teamsByHole[h.number];
    const sum = (ids: string[]) => ids.reduce((s, id) => s + (rep.deltas[id] ?? 0), 0);
    for (const id of [...base[0], ...base[1]]) strokes[inA(id) ? 0 : 1] += inputs[h.number]?.scores[id]?.strokes ?? 0;
    const a = sum(t[0]), b = sum(t[1]);
    // 이 홀의 팀이 기준 팀과 같은 방향인지(교체 게임에서도 A팀=첫 번째 팀 기준)
    const same = t[0].every(inA);
    if (Math.abs(a - b) < 1e-9) halves++; else if ((a > b) === same) wins[0]++; else wins[1]++;
  }
  const gold: [number, number] = [base[0].reduce((s, id) => s + (balances[id] ?? 0), 0), base[1].reduce((s, id) => s + (balances[id] ?? 0), 0)];
  return { teams: base, strokes, wins, halves, holes: done.length, gold, fixed };
}
