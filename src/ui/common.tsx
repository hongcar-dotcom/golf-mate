import { createContext, useContext, type ReactNode } from 'react';
import type { AppState, Action, SavedRound } from './store';
import type { EngineResult } from '../engine/types';

export interface Ctx {
  state: AppState;
  dispatch: (a: Action) => void;
  go: (tab: Tab, sub?: string) => void;
  toast: (msg: string) => void;
  tab: Tab;
  sub: string;
}
export type Tab = 'home' | 'game' | 'score' | 'nineteen' | 'my';
export const AppCtx = createContext<Ctx>(null as never);
export const useApp = () => useContext(AppCtx);

export const G = (n: number) => `${Math.round(n * 100) / 100}G`;
export const signed = (n: number) => (n > 0 ? `+${G(n)}` : n < 0 ? `−${G(-n)}` : '±0G');

export function playerName(r: SavedRound, id: string) { return r.data.players.find((p) => p.id === id)?.name ?? id; }

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2><button className="btn sm ghost" onClick={onClose}>닫기</button></div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function ranking(res: EngineResult, ids: string[]) {
  return ids.slice().sort((a, b) => (res.balances[b] ?? 0) - (res.balances[a] ?? 0));
}

const I = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  game: 'M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zm1.5 4.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm7 4a1.5 1.5 0 100 3 1.5 1.5 0 000-3z',
  score: 'M6 3v18M6 4h11l-3 4 3 4H6',
  nineteen: 'M8 3v7a4 4 0 008 0V3M12 14v7M8 21h8',
  my: 'M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0',
};
export function Icon({ name }: { name: keyof typeof I }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[name]} /></svg>;
}

export function VBadge({ v }: { v: string }) {
  const label: Record<string, string> = { sourced: '출처 확인', official: '공식 방식', common: '해외 통용', 'kr-unverified': '미검증', original: '자체 창작' };
  return <span className={`badge v-${v}`}>{label[v] ?? v}</span>;
}
