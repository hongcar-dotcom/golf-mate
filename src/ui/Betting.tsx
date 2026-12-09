import { useEffect, useRef, useState } from 'react';
import type { BapanRule, EngineResult, GameConfig } from '../engine/types';
import type { SavedRound } from './store';
import { playerColor } from './rounds';
import { G, signed, playerName, useApp } from './common';
import { settlementRows, rankHistory } from '../lib/settle';

export const DEFAULT_BAPAN: BapanRule = { birdie: true, triplePlus: false, allTie: true, par3: false, stack: false, maxMult: 2 };

/** 한국식 배판 설정(게임 단계) */
export function BapanEditor({ config, onChange }: { config: GameConfig; onChange: (c: GameConfig) => void }) {
  const b = config.bapan;
  const set = (p: Partial<BapanRule>) => onChange({ ...config, bapan: { ...(b ?? DEFAULT_BAPAN), ...p } });
  const chip = (on: boolean, label: string, fn: () => void) => <button type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={fn}>{label}</button>;
  return (
    <div className="card bapan">
      <div className="row between">
        <h3 style={{ margin: 0 }}>🔥 배판</h3>
        <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={!!b} onChange={(e) => onChange({ ...config, bapan: e.target.checked ? (b ?? DEFAULT_BAPAN) : undefined })} /><span>사용</span></label>
      </div>
      <p className="small mute" style={{ margin: '4px 0 8px' }}>조건이 생기면 다음 홀 판돈(스킨·타당·매치·팀전)이 두 배가 됩니다. 보너스·벌칙은 그대로입니다.</p>
      {b && <>
        <div className="small" style={{ marginBottom: 4 }}>언제 배판?</div>
        <div className="row wrap">
          {chip(b.birdie, '버디 나오면', () => set({ birdie: !b.birdie }))}
          {chip(b.allTie, '전원 동타면', () => set({ allTie: !b.allTie }))}
          {chip(b.triplePlus, '트리플 이상 나오면', () => set({ triplePlus: !b.triplePlus }))}
          {chip(b.par3, '파3 홀은 항상', () => set({ par3: !b.par3 }))}
        </div>
        <div className="small" style={{ margin: '8px 0 4px' }}>조건이 겹치면?</div>
        <div className="row wrap">
          {chip(!b.stack, '×2 한 번만', () => set({ stack: false }))}
          {chip(b.stack && b.maxMult === 4, '겹치면 ×4까지', () => set({ stack: true, maxMult: 4 }))}
          {chip(b.stack && b.maxMult === 8, '×8까지', () => set({ stack: true, maxMult: 8 }))}
        </div>
        {!b.birdie && !b.allTie && !b.triplePlus && !b.par3 && <p className="small bad" style={{ margin: '6px 0 0' }}>조건을 하나 이상 골라야 배판이 생깁니다.</p>}
      </>}
    </div>
  );
}

/** 실시간 판돈 현황판: 누적 GOLD 그래프 + 순위 변동 + 배판 표시 */
export function LiveBoard({ r, res }: { r: SavedRound; res: EngineResult }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  useEffect(() => {
    if (!ref.current) return;
    setW(ref.current.clientWidth || 340);
    const ro = new ResizeObserver(() => setW(ref.current?.clientWidth ?? 340));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const ids = r.data.players.map((p) => p.id);
  const colorOf = (pid: string) => playerColor(r.data.players.findIndex((p) => p.id === pid));
  const hist = res.history;
  const ranks = rankHistory(res, ids);
  const rows = settlementRows(r.config, res, ids);
  const lastRank = ranks[ranks.length - 1]?.rank ?? {};
  const prevRank = ranks[ranks.length - 2]?.rank ?? lastRank;
  const lastRep = res.reports.find((x) => x.hole === res.computedThrough);
  const H = 210, L = 38, R = 10, T = 14, B = 24;
  const all = hist.flatMap((x) => ids.map((p) => x.balances[p] ?? 0));
  const lo = Math.min(...all, 0), hi = Math.max(...all, 1);
  const x = (i: number) => L + (i / Math.max(1, hist.length - 1)) * (w - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const bapanHoles = Object.entries(res.bapanByHole).map(([h, v]) => ({ hole: Number(h), ...v }));
  if (hist.length < 2) return <div className="card"><h2>실시간 판돈 현황판</h2><p className="small mute">첫 홀을 확정하면 그래프가 그려집니다.</p></div>;
  return (
    <>
      <div className="card">
        <h2 style={{ marginBottom: 6 }}>실시간 판돈 현황판</h2>
        <div className="board">
          {rows.map((row) => {
            const mv = (prevRank[row.pid] ?? row.rank) - row.rank;
            const d = lastRep?.deltas[row.pid] ?? 0;
            return (
              <div key={row.pid} className="brow" style={{ borderLeftColor: colorOf(row.pid) }}>
                <span className="brank num">{row.rank}</span>
                <span className="bname">{playerName(r, row.pid)}{mv > 0 ? <span className="good"> ▲{mv}</span> : mv < 0 ? <span className="bad"> ▼{-mv}</span> : null}</span>
                <span className="num bgold"><b>{G(row.final)}</b>{(() => { const ch = res.finished ? row.change : Math.round((row.final - (hist[0].balances[row.pid] ?? 0)) * 100) / 100; return <span className={ch >= 0 ? 'good' : 'bad'}> {signed(ch)}</span>; })()}</span>
                <span className="small mute">{res.computedThrough}홀 {d ? <span className={d > 0 ? 'good' : 'bad'}>{signed(d)}</span> : '±0'}</span>
              </div>
            );
          })}
        </div>
        <div ref={ref} className="fig" role="img" aria-label="홀별 누적 GOLD 그래프">
          <svg viewBox={`0 0 ${w} ${H}`}>
            {bapanHoles.map((b) => { const i = hist.findIndex((hh) => hh.hole === b.hole); return i > 0 ? <rect key={b.hole} x={x(i - 1)} y={T} width={x(i) - x(i - 1)} height={H - T - B} fill="#ff7a00" opacity={0.13} /> : null; })}
            {[lo, (lo + hi) / 2, hi].map((v, k) => <g key={k}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={L - 5} y={y(v) + 4} fontSize="10" textAnchor="end" fill="var(--mute)">{Math.round(v)}</text></g>)}
            {hist.map((hh, i) => (i % (w < 400 ? 3 : 1) === 0 || i === hist.length - 1) ? <text key={i} x={x(i)} y={H - 7} fontSize="10" textAnchor="middle" fill="var(--mute)">{hh.hole === 0 ? '시작' : hh.hole === 19 ? '정산' : hh.hole}</text> : null)}
            {ids.map((pid) => <polyline key={pid} fill="none" stroke={colorOf(pid)} strokeWidth="2.6" strokeLinejoin="round" points={hist.map((hh, i) => `${x(i)},${y(hh.balances[pid] ?? 0)}`).join(' ')} />)}
            {ids.map((pid) => <circle key={pid} cx={x(hist.length - 1)} cy={y(hist[hist.length - 1].balances[pid] ?? 0)} r="4" fill={colorOf(pid)} />)}
          </svg>
        </div>
        {bapanHoles.length > 0 && <p className="small" style={{ margin: '4px 0 0' }}><span className="bapanmark">🔥 배판</span> {bapanHoles.map((b) => `${b.hole}번 ×${b.mult}`).join(' · ')}</p>}
      </div>
      <div className="card">
        <h2>홀별 GOLD 주고받기</h2>
        <div className="scroll"><table className="t num small"><thead><tr><th>홀</th>{ids.map((pid) => <th key={pid} style={{ color: colorOf(pid) }}>{playerName(r, pid)}</th>)}</tr></thead><tbody>
          {res.reports.filter((rep) => rep.hole >= 1 && rep.hole <= 18).map((rep) => <tr key={rep.hole}><td>{rep.hole}{res.bapanByHole[rep.hole] ? ` 🔥×${res.bapanByHole[rep.hole].mult}` : ''}</td>
            {ids.map((pid) => { const d = rep.deltas[pid] ?? 0; return <td key={pid} className={d > 0 ? 'good' : d < 0 ? 'bad' : 'mute'}>{d ? signed(d) : '·'}</td>; })}</tr>)}
        </tbody></table></div>
      </div>
    </>
  );
}

/** 카카오톡 공유용 정산표 이미지 */
export function drawSettleCard(r: SavedRound, res: EngineResult): HTMLCanvasElement {
  const ids = r.data.players.map((p) => p.id);
  const rows = settlementRows(r.config, res, ids);
  const W = 1080, pad = 60;
  const rowH = 190;
  const bapan = Object.entries(res.bapanByHole);
  const H = 300 + rows.length * rowH + (bapan.length ? 70 : 0) + 130;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const font = (wt: number, px: number) => `${wt} ${px}px "Noto Sans KR", system-ui, sans-serif`;
  const fit = (t: string, max: number) => { let s = t; while (g.measureText(s).width > max && s.length > 2) s = s.slice(0, -1); return s === t ? t : s + '…'; };
  g.fillStyle = '#0f3d2e'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c9a96e'; g.lineWidth = 6; g.strokeRect(22, 22, W - 44, H - 44);
  g.fillStyle = '#c9a96e'; g.font = font(800, 58); g.fillText('GOLF MATE 정산표', pad, pad + 70);
  g.fillStyle = '#e6dcc4'; g.font = font(500, 32);
  const date = new Date(r.startedAt ?? r.createdAt).toLocaleDateString('ko-KR');
  g.fillText(fit(`${r.courseName || '라운딩'} · ${date} · ${res.finished ? '18홀 완료' : `${res.computedThrough}홀까지`}`, W - pad * 2), pad, pad + 130);
  g.fillText(fit(`게임: ${r.config.name}`, W - pad * 2), pad, pad + 176);
  let yy = 290;
  const medal = ['🥇', '🥈', '🥉', '4'];
  for (const row of rows) {
    const idx = r.data.players.findIndex((p) => p.id === row.pid);
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(pad, yy - 10, W - pad * 2, rowH - 22);
    g.fillStyle = playerColor(idx); g.fillRect(pad, yy - 10, 14, rowH - 22);
    g.fillStyle = '#f7f2e6'; g.font = font(800, 50);
    g.fillText(`${row.rank <= 3 ? medal[row.rank - 1] : `${row.rank}위`} ${fit(playerName(r, row.pid), 420)}`, pad + 36, yy + 52);
    g.textAlign = 'right';
    g.fillStyle = '#c9a96e'; g.font = font(800, 54); g.fillText(`${G(row.final)}`, W - pad - 24, yy + 52);
    g.fillStyle = row.change >= 0 ? '#7ee0a1' : '#ff8f8f'; g.font = font(700, 34); g.fillText(signed(row.change), W - pad - 24, yy + 100);
    g.textAlign = 'left';
    g.fillStyle = '#d8cfb8'; g.font = font(500, 30);
    const why = row.byGame.slice(0, 3).map((b) => `${b.label} ${signed(b.amount)}`).join(' · ') || '변동 없음';
    g.fillText(fit(why, W - pad * 2 - 260), pad + 36, yy + 100);
    g.fillText(`${res.totals[row.pid]?.gross ?? 0}타`, pad + 36, yy + 145);
    yy += rowH;
  }
  if (bapan.length) {
    g.fillStyle = '#ffb36b'; g.font = font(700, 32);
    const byMult: Record<number, string[]> = {};
    for (const [h, v] of bapan) (byMult[v.mult] ??= []).push(h);
    g.fillText(fit(`🔥 배판 ${Object.entries(byMult).map(([m, hs]) => `×${m}: ${hs.join('·')}번`).join(' / ')}`, W - pad * 2), pad, yy + 20);
    yy += 70;
  }
  g.fillStyle = '#c9a96e'; g.font = font(500, 28);
  g.fillText('GOLD는 게임 내 가상 점수이며 현금과 교환되지 않습니다.', pad, yy + 30);
  g.fillText('승부는 18홀까지, 우정은 19번 홀부터.', pad, yy + 74);
  return c;
}

export function SettleShare({ r, res }: { r: SavedRound; res: EngineResult }) {
  const { toast } = useApp();
  const [img, setImg] = useState<string | null>(null);
  async function share() {
    const c = drawSettleCard(r, res);
    const url = c.toDataURL('image/png');
    setImg(url);
    try {
      const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      const file = blob ? new File([blob], 'golfmate-정산표.png', { type: 'image/png' }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (file && nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: 'GOLF MATE 정산표' });
        return;
      }
    } catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    toast('아래 이미지를 길게 눌러 저장한 뒤 카카오톡에 보내세요');
  }
  return (
    <div className="card">
      <h2>정산표 이미지</h2>
      <p className="small mute">사람별 최종 GOLD와 이유를 한 장으로 만들어 카카오톡에 보냅니다. (가상 점수)</p>
      <button className="btn gold" onClick={share}>📸 정산표 만들어 공유</button>
      {img && <img src={img} alt="정산표 이미지" style={{ width: '100%', marginTop: 10, borderRadius: 10 }} />}
    </div>
  );
}
