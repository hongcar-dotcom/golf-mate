import { useEffect, useReducer } from 'react';
import type { GameConfig, Player, RoundData, HoleInfo, HoleScore } from '../engine/types';
import type { ExpenseItem } from '../engine/expenses';
import type { AuditEntry } from '../engine/sync';

/** 멀리건: 참가자별 전·후반 개수, 첫 홀 자유, 특별 멀리건 GOLD 가격 */
export type { MulliganCfg } from '../lib/mulligan';
import type { MulliganCfg } from '../lib/mulligan';
export interface RuleAgreement { mulligan?: MulliganCfg; presetId: string; choices: Record<string, string>; version: number; agreedBy: string[]; agreedAt: number | null; history: { at: number; presetId: string; version: number }[]; official: boolean }

/** 함께하기(실시간 방) 연결 정보 — 선택 필드라 예전 기록 변환 불필요 */
export interface LiveInfo { code: string; me?: string; stamps: Record<string, { at: number; by: string }>; metaAt: number }

export interface SavedRound {
  id: string;
  live?: LiveInfo;
  /** 19번 홀 귀가 차량(선택): 참가자별 운전·동승, 차 대수 직접 입력값 */
  cars?: Record<string, import('../lib/nineteen').CarPlan>;
  carTotal?: number | null;
  createdAt: number;
  startedAt: number | null;
  courseName: string;
  courseId?: string;
  /** 선택한 전반·후반 코스 이름, 골프장 위치(자동 저장용) */
  /** 공공데이터 골프장 정보(예: 춘천시 · 27홀 · 회원제) */
  courseInfo?: string;
  front?: string; back?: string; courseLoc?: { lat: number; lng: number } | null;
  mode: 'field' | 'screen';
  data: RoundData;
  config: GameConfig;
  gameIds: string[];
  rules: RuleAgreement;
  currentHole: number;
  expenses: ExpenseItem[];
  audit: AuditEntry[];
  status: 'setup' | 'playing' | 'done';
  trackPutts: boolean;
  titlesPublic: boolean;
  groupId?: string;
  consentGender: boolean;
}

export interface Course { id: string; name: string; region: string; holes: HoleInfo[]; source: string; addedAt: number;
  /** 저장 당시 휴대폰 위치(가까운 골프장 자동 선택용) */ lat?: number | null; lng?: number | null;
  /** 9홀 코스들(예: 동·서·남). 없으면 holes를 OUT/IN으로 사용 */ nines?: { name: string; holes: HoleInfo[] }[] }
export interface Group { id: string; name: string; memberIds: string[]; defaultGames: string[]; rulePreset: string; regular19: string[]; note: string }
export interface CustomGame { id: string; name: string; desc: string; config: GameConfig; baseGameIds: string[]; createdAt: number }

export interface AppState {
  v: 2;
  rounds: SavedRound[];
  activeRoundId: string | null;
  friends: Player[];
  groups: Group[];
  courses: Course[];
  customGames: CustomGame[];
}

/** 테스트 앱(/test/)은 실제 앱 기록과 섞이지 않도록 별도 저장 공간을 쓴다 */
export const IS_TEST = typeof location !== 'undefined' && /\/test(\/|$)/.test(location.pathname);
const KEY = IS_TEST ? 'golfmate.v2.test' : 'golfmate.v2';
export const emptyState = (): AppState => ({ v: 2, rounds: [], activeRoundId: null, friends: [], groups: [], courses: [], customGames: [] });

export function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyState();
    const s = JSON.parse(raw);
    return { ...emptyState(), ...s, v: 2 };
  } catch { return emptyState(); }
}
let storageOk = true;
export function save(s: AppState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); storageOk = true; } catch { storageOk = false; }
}
export const storageAvailable = () => storageOk;

export type Action =
  | { t: 'upsertRound'; round: SavedRound }
  | { t: 'setActive'; id: string | null }
  | { t: 'deleteRound'; id: string }
  | { t: 'setScore'; id: string; hole: number; player: string; score: HoleScore; by?: string }
  | { t: 'patchRound'; id: string; patch: Partial<SavedRound>; audit?: string }
  | { t: 'upsertFriend'; p: Player }
  | { t: 'deleteFriend'; id: string }
  | { t: 'upsertGroup'; g: Group }
  | { t: 'deleteGroup'; id: string }
  | { t: 'upsertCourse'; c: Course }
  | { t: 'upsertGame'; g: CustomGame }
  | { t: 'deleteGame'; id: string }
  | { t: 'replace'; s: AppState }
  | { t: 'liveSet'; id: string; live: LiveInfo | undefined }
  | { t: 'liveStamp'; id: string; key: string; stamp: { at: number; by: string } }
  | { t: 'liveCells'; id: string; cells: { hole: number; pid: string; key: string; value: HoleScore | null; stamp: { at: number; by: string }; who: string }[] }
  | { t: 'liveMeta'; id: string; meta: SavedRound; at: number };

export function reducer(s: AppState, a: Action): AppState {
  const now = Date.now();
  const mapRound = (id: string, f: (r: SavedRound) => SavedRound) => ({ ...s, rounds: s.rounds.map((r) => (r.id === id ? f(r) : r)) });
  switch (a.t) {
    case 'upsertRound': return { ...s, rounds: s.rounds.some((r) => r.id === a.round.id) ? s.rounds.map((r) => (r.id === a.round.id ? a.round : r)) : [a.round, ...s.rounds] };
    case 'setActive': return { ...s, activeRoundId: a.id };
    case 'deleteRound': return { ...s, rounds: s.rounds.filter((r) => r.id !== a.id), activeRoundId: s.activeRoundId === a.id ? null : s.activeRoundId };
    case 'setScore': return mapRound(a.id, (r) => {
      const prev = r.data.inputs[a.hole]?.scores[a.player];
      const inputs = { ...r.data.inputs, [a.hole]: { ...(r.data.inputs[a.hole] ?? { scores: {} }), scores: { ...(r.data.inputs[a.hole]?.scores ?? {}), [a.player]: a.score } } };
      const changed = prev && JSON.stringify(prev) !== JSON.stringify(a.score);
      return { ...r, data: { ...r.data, inputs }, audit: changed ? [...r.audit, { at: now, by: a.by ?? 'host', action: '스코어 정정', detail: `${a.hole}홀 ${a.player}: ${prev?.strokes}→${a.score.strokes}` }] : r.audit };
    });
    case 'patchRound': return mapRound(a.id, (r) => ({ ...r, ...a.patch, audit: a.audit ? [...r.audit, { at: now, by: 'host', action: a.audit, detail: '' }] : r.audit }));
    case 'upsertFriend': return { ...s, friends: s.friends.some((f) => f.id === a.p.id) ? s.friends.map((f) => (f.id === a.p.id ? a.p : f)) : [...s.friends, a.p] };
    case 'deleteFriend': return { ...s, friends: s.friends.filter((f) => f.id !== a.id) };
    case 'upsertGroup': return { ...s, groups: s.groups.some((g) => g.id === a.g.id) ? s.groups.map((g) => (g.id === a.g.id ? a.g : g)) : [...s.groups, a.g] };
    case 'deleteGroup': return { ...s, groups: s.groups.filter((g) => g.id !== a.id) };
    case 'upsertCourse': return { ...s, courses: s.courses.some((c) => c.id === a.c.id) ? s.courses.map((c) => (c.id === a.c.id ? a.c : c)) : [...s.courses, a.c] };
    case 'upsertGame': return { ...s, customGames: s.customGames.some((g) => g.id === a.g.id) ? s.customGames.map((g) => (g.id === a.g.id ? a.g : g)) : [...s.customGames, a.g] };
    case 'deleteGame': return { ...s, customGames: s.customGames.filter((g) => g.id !== a.id) };
    case 'replace': return a.s;
    case 'liveSet': return mapRound(a.id, (r) => ({ ...r, live: a.live }));
    case 'liveStamp': return mapRound(a.id, (r) => (r.live ? { ...r, live: { ...r.live, stamps: { ...r.live.stamps, [a.key]: a.stamp } } } : r));
    case 'liveCells': return mapRound(a.id, (r) => {
      if (!r.live) return r;
      const inputs = { ...r.data.inputs };
      const stamps = { ...r.live.stamps };
      const audit = [...r.audit];
      for (const c of a.cells) {
        const prev = inputs[c.hole]?.scores[c.pid];
        const scores = { ...(inputs[c.hole]?.scores ?? {}) };
        if (c.value) scores[c.pid] = c.value; else delete scores[c.pid];
        inputs[c.hole] = { ...(inputs[c.hole] ?? { scores: {} }), scores };
        stamps[c.key] = c.stamp;
        if (prev && c.value && prev.strokes !== c.value.strokes) audit.push({ at: c.stamp.at, by: c.who, action: '스코어 정정(함께하기)', detail: `${c.hole}홀 ${c.pid}: ${prev.strokes}→${c.value.strokes}` });
      }
      return { ...r, data: { ...r.data, inputs }, audit, live: { ...r.live, stamps } };
    });
    case 'liveMeta': return mapRound(a.id, (r) => {
      if (!r.live || a.at <= r.live.metaAt) return r;
      const m = a.meta as SavedRound & { holeExtras?: Record<number, { manualTeams?: [string[], string[]]; wolfChoice?: string }> };
      const inputs = { ...r.data.inputs };
      for (const [h, x] of Object.entries(m.holeExtras ?? {})) {
        const hn = Number(h);
        inputs[hn] = { ...(inputs[hn] ?? { scores: {} }), manualTeams: x.manualTeams, wolfChoice: x.wolfChoice as never };
      }
      const { holeExtras: _x, ...rest } = m; void _x;
      return { ...r, ...rest, id: r.id, data: { ...rest.data, inputs }, currentHole: r.currentHole, audit: r.audit, live: { ...r.live, metaAt: a.at } };
    });
  }
}

export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  useEffect(() => { save(state); }, [state]);
  return [state, dispatch] as const;
}

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
