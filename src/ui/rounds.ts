import type { SavedRound, AppState } from './store';
import { uid } from './store';
import { defaultHoles } from '../engine/composer';
import { composeGames } from '../engine/catalog';
import { newSeed } from '../engine/rng';
import { RULE_PRESETS } from '../lib/rules';
import type { Player } from '../engine/types';

export function blankPlayers(n = 4): Player[] {
  return Array.from({ length: n }, (_, i) => ({ id: uid('p'), name: `골퍼${i + 1}`, handicap: 18 }));
}

export function newDraft(state: AppState, from?: SavedRound): SavedRound {
  const players = from ? from.data.players.map((p) => ({ ...p })) : blankPlayers(4);
  const holes = from ? from.data.holes.map((h) => ({ ...h })) : defaultHoles();
  const seed = newSeed();
  const gameIds = from ? from.gameIds : ['skins_pool'];
  const preset = RULE_PRESETS.find((p) => p.id === (from?.rules.presetId ?? 'amateur'))!;
  return {
    id: uid('r'), createdAt: Date.now(), startedAt: null, courseName: from?.courseName ?? '', courseId: from?.courseId, mode: from?.mode ?? 'field',
    data: { players, holes, inputs: {}, seed, predictions: {} },
    config: from ? JSON.parse(JSON.stringify(from.config)) : composeGames(gameIds, { players, holes, seed }),
    gameIds,
    rules: { presetId: preset.id, choices: { ...(from?.rules.choices ?? preset.choices) }, version: 1, agreedBy: [], agreedAt: null, history: [], official: false },
    currentHole: 1, expenses: [], audit: [{ at: Date.now(), by: 'host', action: '라운딩 생성', detail: from ? '지난 라운딩 다시 하기' : '' }],
    status: 'setup', trackPutts: true, titlesPublic: true, groupId: from?.groupId, consentGender: from?.consentGender ?? false,
  };
  void state;
}
