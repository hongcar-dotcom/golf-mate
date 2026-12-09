import type { PlayerId, TeamSpec } from './types';
import { seededShuffle } from './rng';

export type Teams = [PlayerId[], PlayerId[]];

/** 4명 기본 조합 3가지: AB-CD, AC-BD, AD-BC */
export function pairings(ids: PlayerId[]): Teams[] {
  const [a, b, c, d] = ids;
  return [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ];
}

function sameTeam(t: PlayerId[], u: PlayerId[]) {
  return t.length === u.length && t.every((x) => u.includes(x));
}

/** fixedA 조합을 첫 번째로 오도록 재배열 */
function orderedPairings(ids: PlayerId[], firstA?: PlayerId[]): Teams[] {
  const ps = pairings(ids);
  if (!firstA || firstA.length !== 2) return ps;
  const idx = ps.findIndex(([A, B]) => sameTeam(A, firstA) || sameTeam(B, firstA));
  if (idx <= 0) return ps;
  return [ps[idx], ...ps.filter((_, i) => i !== idx)];
}

export interface TeamCtx {
  slotUid: string;
  seed: string;
  /** 직전 홀 그로스 스코어 */
  prevHole: Record<PlayerId, number> | null;
  /** 직전 홀까지 누적 그로스 */
  cumulative: Record<PlayerId, number>;
  manual?: Teams;
  log: (seedKey: string, result: string) => void;
}

function normalize(ids: PlayerId[], A: PlayerId[]): Teams {
  const a = ids.filter((x) => A.includes(x));
  const b = ids.filter((x) => !A.includes(x));
  return [a, b];
}

function randomTeams(ids: PlayerId[], key: string, ctx: TeamCtx): Teams {
  const sh = seededShuffle(ids, key);
  const t = normalize(ids, sh.slice(0, 2));
  ctx.log(key, `${t[0].join('+')} vs ${t[1].join('+')}`);
  return t;
}

function rankIds(ids: PlayerId[], primary: Record<PlayerId, number>, secondary: Record<PlayerId, number>): PlayerId[] {
  return ids.slice().sort((x, y) =>
    (primary[x] - primary[y]) || ((secondary[x] ?? 0) - (secondary[y] ?? 0)) || (ids.indexOf(x) - ids.indexOf(y)));
}

/**
 * 홀별 팀 결정. 4명이 아니면 null.
 * 동타 순위 결정: (직전 홀) → 누적 타수 → 등록 순서. 결정론적.
 */
export function teamsForHole(spec: TeamSpec, hole: number, ids: PlayerId[], ctx: TeamCtx): Teams | null {
  if (ids.length !== 4) return null;
  const every = Math.max(1, spec.every ?? 3);
  switch (spec.scheme) {
    case 'fixed':
      return normalize(ids, spec.fixedA?.length === 2 ? spec.fixedA : ids.slice(0, 2));
    case 'frontBack': {
      const ps = orderedPairings(ids, spec.fixedA);
      if (hole <= 9) return ps[0];
      return spec.backA?.length === 2 ? normalize(ids, spec.backA) : ps[1];
    }
    case 'rotate': {
      const seg = Math.floor((hole - 1) / every);
      return orderedPairings(ids, spec.fixedA)[seg % 3];
    }
    case 'random': {
      const seg = Math.floor((hole - 1) / every);
      return randomTeams(ids, `${ctx.seed}|${ctx.slotUid}|seg${seg}`, ctx);
    }
    case 'draw':
      return randomTeams(ids, `${ctx.seed}|${ctx.slotUid}|hole${hole}`, ctx);
    case 'prevHole14':
    case 'prevHole12':
    case 'cumulative14': {
      const firstHole = spec.scheme === 'cumulative14' ? hole === 1 : !ctx.prevHole;
      if (firstHole) {
        return spec.fixedA?.length === 2 ? normalize(ids, spec.fixedA) : randomTeams(ids, `${ctx.seed}|${ctx.slotUid}|hole1`, ctx);
      }
      const r = spec.scheme === 'cumulative14'
        ? rankIds(ids, ctx.cumulative, {})
        : rankIds(ids, ctx.prevHole!, ctx.cumulative);
      return spec.scheme === 'prevHole12' ? normalize(ids, [r[0], r[1]]) : normalize(ids, [r[0], r[3]]);
    }
    case 'manual': {
      if (!ctx.manual) return null;
      const [A, B] = ctx.manual;
      if (A.length !== 2 || B.length !== 2 || ![...A, ...B].every((x) => ids.includes(x))) return null;
      return normalize(ids, A);
    }
  }
}

/** 3홀 교체 편성표가 각 파트너와 균등한지 확인용: 파트너별 함께한 구간 수 */
export function partnerMatrix(schedule: Teams[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const [A, B] of schedule) for (const t of [A, B]) {
    const k = t.slice().sort().join('-');
    m[k] = (m[k] ?? 0) + 1;
  }
  return m;
}
