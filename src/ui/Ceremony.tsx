import { useState } from 'react';
import type { SavedRound } from './store';
import type { compute } from '../engine/engine';
import { G, playerName, ranking } from './common';
import { roundMvp } from '../lib/stats';

type Res = ReturnType<typeof compute>;

/** 결과 형식 판단: 고정 2:2 팀전 → 팀 시상, 1:3 → 독고다이 시상, 그 외 개인 시상 */
export function ceremonyData(r: SavedRound, res: Res) {
  const ids = r.data.players.map((p) => p.id);
  const comps = r.config.slots.filter((s) => s.role === 'main').map((s) => s.comp);
  const fixed = comps.map((c) => (c.kind === 'teamMatch' ? c.team : c.kind === 'skins' ? c.team : undefined)).find((t) => t && t.scheme === 'fixed');
  const lastHole = r.data.holes[r.data.holes.length - 1]?.number;
  const teams = fixed ? (res.teamsByHole[lastHole] ?? Object.values(res.teamsByHole)[0]) : undefined;
  if (teams && ids.length === 4) {
    const sum = (t: string[]) => t.reduce((s, id) => s + (res.balances[id] ?? 0), 0);
    const [a, b] = [sum(teams[0]), sum(teams[1])];
    const tie = a === b;
    const [win, lose] = a >= b ? [teams[0], teams[1]] : [teams[1], teams[0]];
    return { kind: 'team' as const, title: tie ? '🤝 무승부! 우정 승리' : '🏆 우승 팀', winners: win, winGold: Math.max(a, b), runners: [lose], runGold: Math.min(a, b), tie };
  }
  const order = ranking(res, ids);
  const lone = comps.some((c) => c.kind === 'lone');
  const top = order.filter((id) => res.balances[id] === res.balances[order[0]]);
  return { kind: lone ? ('lone' as const) : ('solo' as const), title: lone ? '🐺 독고다이 챔피언' : '🏆 오늘의 챔피언', winners: top, winGold: res.balances[order[0]] ?? 0,
    runners: order.filter((id) => !top.includes(id)).map((id) => [id]), runGold: 0, tie: top.length > 1 };
}

const CONFETTI = Array.from({ length: 28 }, (_, i) => i);

export function Ceremony({ r, res, onClose }: { r: SavedRound; res: Res; onClose: () => void }) {
  const d = ceremonyData(r, res);
  const names = d.winners.map((id) => playerName(r, id)).join(' · ');
  const mvp = roundMvp(r, res);
  return (
    <div className="ceremony" role="dialog" aria-label="시상식" onClick={onClose}>
      <div className="rays" aria-hidden />
      <div className="confetti" aria-hidden>{CONFETTI.map((i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.04}s`, background: ['#f7d774', '#ffffff', '#e9a93a', '#7fd1a0', '#ff8a7a'][i % 5] }} />)}</div>
      <div className="cbody">
        <div className="clabel">🎺 GOLF MATE 시상식 · {r.config.name}</div>
        <div className="trophy">🏆</div>
        <div className="ctitle">{d.title}</div>
        <div className="cname">{names}</div>
        <div className="cgold num">{d.kind === 'team' ? `팀 합계 ${G(d.winGold)}` : G(d.winGold)}</div>
        <div className="crun">
          {d.runners.slice(0, 3).map((t, i) => <span key={i}>{d.kind === 'team' ? (d.tie ? '공동 · ' : 'VS · ') : ['🥈 ', '🥉 ', '4위 '][i]}{t.map((id) => playerName(r, id)).join(' · ')} {d.kind === 'team' ? G(d.runGold) : G(res.balances[t[0]] ?? 0)}</span>)}
        </div>
        {mvp && <div className="cmvp">⭐ 오늘의 MVP · {mvp.name}</div>}
        <button className="btn gold cclose" onClick={onClose}>결과 자세히 보기</button>
      </div>
    </div>
  );
}

/** 결과 화면 진입 시 한 번 자동으로(라운딩별) 띄움 */
export function useCeremony(r: SavedRound) {
  const key = `golfmate.ceremony.${r.id}`;
  const [show, setShow] = useState(() => { try { return r.status === 'done' && !sessionStorage.getItem(key); } catch { return r.status === 'done'; } });
  const close = () => { setShow(false); try { sessionStorage.setItem(key, '1'); } catch { /* 무시 */ } };
  return { show, open: () => setShow(true), close };
}
