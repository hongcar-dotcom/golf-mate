import type { SavedRound, AppState } from './store';
import { uid } from './store';
import { defaultHoles } from '../engine/composer';
import { composeGames } from '../engine/catalog';
import { newSeed } from '../engine/rng';
import { RULE_PRESETS } from '../lib/rules';
import type { Player } from '../engine/types';

/** 참가자 4명 고유 색(1~4사분면) */
export const PLAYER_COLORS = ['#2f6fd6', '#d9484f', '#e3b008', '#1f9d55', '#8e44ad']; // 파랑·빨강·노랑·초록·보라(5인)
export const playerColor = (i: number) => PLAYER_COLORS[((i % 5) + 5) % 5];
/** 자동으로 붙은 기본 이름(골퍼1 등)인지 — 누르면 비워 바로 입력할 수 있게 */
export const isDefaultName = (name: string) => /^골퍼\s?\d+$/.test(name.trim());
/** 이름 입력을 비운 채 나가면 기본 이름으로 되돌림 */
export const finalizeName = (name: string, i: number) => name.trim() || `골퍼${i + 1}`;
/** 핸디캡 입력값 정리(0~54 정수, 비우면 기본 18) */
export const parseHandicap = (raw: string, fallback = 18) => {
  const n = parseInt(raw.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(54, n)) : fallback;
};

/** 최근 스코어 칸 3개(문자열) → 유효한 스코어(50~159)만 */
export const parseRecentScores = (raw: string[]) => raw.map((x) => parseInt(x, 10)).filter((x) => x > 50 && x < 160);
/** 최근 3경기 평균(소수 1자리), 없으면 null */
export const recentAverage = (scores?: number[]) => {
  const xs = (scores ?? []).slice(-3);
  return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
};

export function blankPlayers(n = 4): Player[] {
  return Array.from({ length: n }, (_, i) => ({ id: uid('p'), name: `골퍼${i + 1}`, handicap: 18 }));
}

export function newDraft(state: AppState, from?: SavedRound): SavedRound {
  const players = from ? from.data.players.map((p) => ({ ...p })) : blankPlayers(4);
  const holes = from ? from.data.holes.map((h) => ({ ...h })) : defaultHoles();
  const seed = newSeed();
  const gameIds = from ? from.gameIds : ['skins_pool'];
  const preset = RULE_PRESETS.find((p) => p.id === (from?.rules.presetId ?? 'amateur')) ?? RULE_PRESETS[3];
  return {
    id: uid('r'), createdAt: Date.now(), startedAt: null, courseName: from?.courseName ?? '', courseId: from?.courseId, mode: from?.mode ?? 'field',
    data: { players, holes, inputs: {}, seed, predictions: {} },
    config: from ? JSON.parse(JSON.stringify(from.config)) : composeGames(gameIds, { players, holes, seed }),
    gameIds,
    rules: { presetId: preset.id, choices: { ...(from?.rules.choices ?? preset.choices), mulligan: 'none' }, version: 1, agreedBy: [], agreedAt: null, history: [], official: false },
    currentHole: 1, expenses: [], audit: [{ at: Date.now(), by: 'host', action: '라운딩 생성', detail: from ? '지난 라운딩 다시 하기' : '' }],
    status: 'setup', trackPutts: true, titlesPublic: true, groupId: from?.groupId, consentGender: from?.consentGender ?? false,
  };
  void state;
}
