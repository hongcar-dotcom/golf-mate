import { useCallback, useEffect, useState } from 'react';
import { useStore, IS_TEST } from './store';
import { AppCtx, Icon, useApp, type Tab } from './common';
import Home from './Home';
import Setup from './Setup';
import Play from './Play';
import Results from './Results';
import GameLib from './GameLib';
import Nineteen from './Nineteen';
import MyGolf from './MyGolf';
import { applyPrefs, loadPrefs, watchSystemTheme } from './prefs';
import { LiveCtx, useLiveProvider, Bubbles, JoinSheet } from './Live';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'HOME' }, { id: 'game', label: 'GAME' }, { id: 'score', label: 'SCORE' }, { id: 'nineteen', label: '19번 홀' }, { id: 'my', label: 'MY GOLF' },
];

function readHash(): { tab: Tab; sub: string } {
  const h = (typeof location !== 'undefined' ? location.hash.slice(1) : '') || 'home';
  const [tab, sub = ''] = h.split('-') as [Tab, string];
  return TABS.some((t) => t.id === tab) ? { tab, sub } : { tab: 'home', sub: '' };
}

export default function App() {
  const [state, rawDispatch] = useStore();
  const [{ tab, sub }, setRoute] = useState(readHash);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { applyPrefs(loadPrefs()); return watchSystemTheme(loadPrefs); }, []);
  // 숫자 칸을 누르면 기존 값이 통째로 선택되어 바로 새 숫자를 칠 수 있게
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLInputElement;
      if (el?.tagName === 'INPUT' && (el.type === 'number' || el.inputMode === 'numeric' || el.inputMode === 'decimal') && el.value)
        setTimeout(() => { try { el.select(); } catch { /* 일부 브라우저 미지원 */ } }, 0);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((t: Tab, s = '') => {
    const h = s ? `${t}-${s}` : t;
    try { history.replaceState(null, '', `#${h}`); } catch { /* 샌드박스 */ }
    setRoute({ tab: t, sub: s });
    window.scrollTo({ top: 0 });
  }, []);
  const toast = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2600); }, []);
  const { live, dispatch } = useLiveProvider(state, rawDispatch, toast);
  // 초대 링크(#join-코드)로 들어오면 참가 창을 띄움
  const [joinCode, setJoinCode] = useState<string | null>(() => (typeof location !== 'undefined' && location.hash.startsWith('#join-') ? location.hash.slice(6) : null));
  useEffect(() => {
    const on = () => { if (location.hash.startsWith('#join-')) setJoinCode(location.hash.slice(6)); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const active = state.rounds.find((r) => r.id === state.activeRoundId) ?? null;

  let body;
  if (tab === 'home') body = <Home />;
  else if (tab === 'game') body = sub === 'setup' ? <Setup /> : <GameLib />;
  else if (tab === 'score') {
    const r = sub ? state.rounds.find((x) => x.id === sub) : active;
    body = !r ? <NoRound /> : r.status === 'setup' ? <Setup /> : r.status === 'playing' && !sub ? <Play round={r} /> : <Results round={r} />;
  } else if (tab === 'nineteen') body = <Nineteen />;
  else body = <MyGolf />;

  return (
    <LiveCtx.Provider value={live}>
    <AppCtx.Provider value={{ state, dispatch, go, toast, tab, sub, openJoin: () => setJoinCode('') }}>
      {IS_TEST && <div className="testbar" role="note">테스트 버전 — 실제 앱 기록과 분리되어 있습니다</div>}
      <div className="app">{body}</div>
      <nav className="nav" aria-label="주 메뉴"><div className="in">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.id} />{t.label}
          </button>
        ))}
      </div></nav>
      {msg && <div className="toast" role="status">{msg}</div>}
      <Bubbles />
      <JoinSheet open={joinCode != null} initial={joinCode ?? ''} onClose={() => { setJoinCode(null); if (location.hash.startsWith('#join-')) go('score'); }} />
    </AppCtx.Provider>
    </LiveCtx.Provider>
  );
}

function NoRound() {
  const { go } = useApp();
  return (
    <>
      <header className="top"><h1>SCORE</h1></header>
      <div className="wrap"><div className="card">
        <h2>진행 중인 라운딩이 없습니다</h2>
        <p className="mute">오늘 라운딩을 시작하면 이곳에서 스코어를 입력합니다.</p>
        <button className="btn primary big" onClick={() => go('game', 'setup')}>오늘 라운딩 시작</button>
      </div></div>
    </>
  );
}
