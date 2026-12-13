import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { AppState, Action, SavedRound } from './store';
import type { EngineResult } from '../engine/types';

export interface Ctx {
  state: AppState;
  dispatch: (a: Action) => void;
  go: (tab: Tab, sub?: string) => void;
  toast: (msg: string) => void;
  tab: Tab;
  sub: string;
  /** 함께하기: 코드로 참가 창 열기 */
  openJoin?: () => void;
}
export type Tab = 'home' | 'game' | 'score' | 'nineteen' | 'my';
export const AppCtx = createContext<Ctx>(null as never);
export const useApp = () => useContext(AppCtx);

export const G = (n: number) => `${Math.round(n * 100) / 100}G`;
export const signed = (n: number) => (n > 0 ? `+${G(n)}` : n < 0 ? `−${G(-n)}` : '±0G');

export function playerName(r: SavedRound, id: string) { return r.data.players.find((p) => p.id === id)?.name ?? id; }

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  // 화면 최상위에 띄움(고정 헤더 안에서 열어도 하단 메뉴에 가려지지 않게)
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2><button className="btn sm ghost" onClick={onClose}>닫기</button></div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>,
    document.body,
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
  replay: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4',
  gps: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  invite: 'M15 19a6 6 0 00-12 0M9 11a4 4 0 100-8 4 4 0 000 8zM19 8v6M16 11h6',
  spark: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z',
  group: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14.5a6.5 6.5 0 013.5 5.5',
  tool: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  trophy: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 21h8M9 17h6',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
  play: 'M7 4l13 8-13 8z',
};
export function Icon({ name }: { name: keyof typeof I }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[name]} /></svg>;
}

export function VBadge({ v }: { v: string }) {
  const label: Record<string, string> = { sourced: '출처 확인', official: '공식 방식', common: '해외 통용', 'kr-unverified': '미검증', original: '자체 창작' };
  return <span className={`badge v-${v}`}>{label[v] ?? v}</span>;
}
