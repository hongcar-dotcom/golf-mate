import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, G, signed, playerName, ranking, copyText } from './common';
import type { SavedRound } from './store';
import { uid } from './store';
import { compute, eventLabel } from '../engine/engine';
import { makeAwards } from '../lib/awards';
import { settleExpenses, type ExpenseItem } from '../engine/expenses';
import { CardsBox, WhyBox } from './Play';
import { RuleCard } from './RuleCard';
import { SettleShare } from './Betting';
import { Ceremony, useCeremony } from './Ceremony';
import { roundMvp, personalHighlights } from '../lib/stats';

const COLORS = ['#0f3d2e', '#c9a96e', '#3f7cac', '#b3261e', '#8e44ad'];

export default function Results({ round: r }: { round: SavedRound }) {
  const { dispatch, go, toast } = useApp();
  const res = useMemo(() => compute(r.config, r.data), [r.config, r.data]);
  const awards = useMemo(() => makeAwards(r.data, res), [r.data, res]);
  const [tab, setTab] = useState<'result' | 'awards' | 'why' | 'cost'>('result');
  const cer = useCeremony(r);
  const mvp = useMemo(() => roundMvp(r, res), [r, res]);
  const hls = useMemo(() => r.data.players.map((p) => ({ p, list: personalHighlights(r.data, p.id, 3) })), [r.data]);
  const order = ranking(res, r.data.players.map((p) => p.id));
  const front = (pid: string) => r.data.holes.slice(0, 9).reduce((s, h) => s + (r.data.inputs[h.number]?.scores[pid]?.strokes ?? 0), 0);
  const back = (pid: string) => r.data.holes.slice(9).reduce((s, h) => s + (r.data.inputs[h.number]?.scores[pid]?.strokes ?? 0), 0);
  const visibleAwards = awards.filter((a) => r.titlesPublic || !a.sensitive);
  const penalties = res.ledger.filter((e) => e.type === 'penalty' || e.type === 'card');
  const bonuses = res.ledger.filter((e) => e.type === 'bonus');
  const topEvent = Object.entries(r.data.players.reduce((m, p) => { for (const [k, v] of Object.entries(res.totals[p.id].events)) if (['OB', 'BUNKER', 'HAZARD', 'TREE', 'NEAREST', 'CHIP_IN', 'WHIFF'].includes(k)) m[k] = (m[k] ?? 0) + v; return m; }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])[0];

  const summary = [
    `⛳ GOLF MATE 결과 — ${r.courseName || '라운딩'} ${new Date(r.startedAt ?? r.createdAt).toLocaleDateString('ko-KR')}`,
    `게임: ${r.config.name}`,
    ...order.map((pid, i) => `${i + 1}위 ${playerName(r, pid)} ${G(res.balances[pid])} (${res.totals[pid].gross}타)`),
    ...visibleAwards.slice(0, 5).map((a) => `🏅 ${a.title}: ${a.who.join(', ')}`),
    'GOLD는 게임 내 가상 점수이며 현금과 교환되지 않습니다.',
    '승부는 18홀까지, 우정은 19번 홀부터.',
  ].join('\n');

  return (
    <>
      {cer.show && <Ceremony r={r} res={res} onClose={cer.close} />}
      <header className="top"><h1>{r.status === 'done' ? '라운딩 결과' : `진행 중 결과 (${res.computedThrough}홀)`}</h1>
        {r.status === 'playing' && <button onClick={() => go('score')}>입력으로</button>}
        {r.status === 'done' && <button onClick={() => { dispatch({ t: 'patchRound', id: r.id, patch: { status: 'playing' }, audit: '종료 취소(정정)' }); dispatch({ t: 'setActive', id: r.id }); go('score'); }}>정정</button>}
      </header>
      <div className="wrap">
        <div className="row" role="tablist">
          {([['result', '결과'], ['awards', '시상식'], ['why', '계산 근거'], ['cost', '공동 비용']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {tab === 'result' && <>
          <div className="card">
            <div className="podium num" aria-label="최종 GOLD 순위">
              {[order[1], order[0], order[2]].map((pid, i) => pid ? <div key={pid} className={['p2', 'p1', 'p3'][i]}><div className="small">{['2위', '1위', '3위'][i]}</div><b>{playerName(r, pid)}</b><div>{G(res.balances[pid])}</div></div> : <div key={i} style={{ visibility: 'hidden' }} />)}
            </div>
            <button className="btn gold" style={{ width: '100%', marginTop: 8 }} onClick={cer.open}>🏆 시상식 다시 보기</button>
            <p className="small mute" style={{ marginBottom: 0 }}>{r.rules.official ? '공식 규칙 기반 기록' : '친목 특례 적용 기록'} · 게임 규칙 v{r.config.ruleVersion} · 룰 v{r.rules.version}</p>
          </div>
          {mvp && <div className="card mvpcard">
            <span className="star" aria-hidden="true">⭐</span>
            <span><span className="small mute">오늘의 MVP</span><br /><b style={{ fontSize: 22 }}>{mvp.name}</b><br /><span className="small mute">화려한 기록과 GOLD 성적을 합산해 선정</span></span>
          </div>}
          {hls.some((x) => x.list.length) && <div className="card">
            <h2>✨ 개인 하이라이트</h2>
            <div className="hilist">{hls.map(({ p, list }) => <div key={p.id} className="hirow"><b>{p.name}</b>
              {list.length ? <div className="row">{list.map((x, i) => <span key={i} className={`hb t${x.badge.tier}`}>{x.badge.icon} {x.hole}번 {x.badge.text}</span>)}</div> : <span className="small mute">다음 라운딩의 주인공!</span>}
            </div>)}</div>
          </div>}
          <div className="card">
            <h2>최종 성적</h2>
            <div className="scroll"><table className="t num"><thead><tr><th>참가자</th><th>타수</th><th>전반</th><th>후반</th><th>네트</th><th>GOLD</th><th>오늘</th></tr></thead><tbody>
              {order.map((pid) => { const start = res.history[0]?.balances[pid] ?? 0; return <tr key={pid}><td>{playerName(r, pid)}</td><td>{res.totals[pid].gross}</td><td>{front(pid)}</td><td>{back(pid)}</td><td>{res.totals[pid].net}</td><td><b>{G(res.balances[pid])}</b></td><td className={res.balances[pid] - start >= 0 ? 'good' : 'bad'}>{signed(res.balances[pid] - (r.config.poolFunding === 'contribute' ? r.config.startGold : start))}</td></tr>; })}
            </tbody></table></div>
          </div>
          <div className="card"><h2>GOLD 흐름</h2><GoldChart r={r} res={res} /></div>
          <CardsBox r={r} res={res} />
          <div className="card">
            <h2>보너스·페널티</h2>
            <p className="small">보너스 {bonuses.length}건 {G(bonuses.reduce((s, e) => s + e.amount, 0))} · 페널티·카드 {penalties.length}건 {G(penalties.reduce((s, e) => s + e.amount, 0))}</p>
            {topEvent && <p className="small">가장 많이 웃게 한 이벤트: <b>{eventLabel(topEvent[0])}</b> {topEvent[1]}회</p>}
            <details className="adv"><summary>전체 내역</summary><ul className="small" style={{ paddingLeft: 18 }}>{[...bonuses, ...penalties].sort((a, b) => a.seq - b.seq).map((e) => <li key={e.seq}>{e.note} — {e.type === 'bonus' ? playerName(r, e.to as string) : playerName(r, e.from as string)} {G(e.amount)}</li>)}</ul></details>
          </div>
          <div className="card">
            <h2>공유</h2>
            <p className="small mute">앱이 없는 동반자에게는 결과 문구를 카카오톡으로 보내세요.</p>
            <pre className="small" style={{ whiteSpace: 'pre-wrap', background: 'var(--soft)', padding: 10, borderRadius: 10 }}>{summary}</pre>
            <div className="row">
              <button className="btn gold" onClick={async () => toast((await copyText(summary)) ? '결과를 복사했습니다' : '복사가 차단되었습니다 — 위 문구를 길게 눌러 복사하세요')}>결과 복사</button>
              <button className="btn" onClick={() => go('nineteen')}>19번 홀로 이동</button>
            </div>
          </div>
          <SettleShare r={r} res={res} />
          <RuleCard r={r} />
        </>}
        {tab === 'awards' && <div className="card">
          <h2>AI 시상식</h2>
          <label className="check"><input type="checkbox" checked={r.titlesPublic} onChange={(e) => dispatch({ t: 'patchRound', id: r.id, patch: { titlesPublic: e.target.checked } })} /><span className="small">장난스러운 칭호(벙커 VIP 등)도 공개</span></label>
          {visibleAwards.map((a) => <div key={a.id} className="award"><div className="medal">{a.title.slice(0, 1)}</div><div><b>{a.title}</b> — {a.who.join(', ')}<div className="small mute">{a.why}</div></div></div>)}
          <p className="small mute">규칙 기반으로 생성된 칭호입니다. "19번 홀 회장님"은 명예 칭호이며 비용 부담과 무관합니다.</p>
        </div>}
        {tab === 'why' && <WhyBox r={r} res={res} />}
        {tab === 'cost' && <Expenses r={r} />}
      </div>
    </>
  );
}

function GoldChart({ r, res }: { r: SavedRound; res: ReturnType<typeof compute> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => setW(ref.current?.clientWidth ?? 320));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const H = 220, L = 40, R = 12, T = 12, B = 26;
  const hist = res.history;
  const all = hist.flatMap((x) => Object.values(x.balances));
  const lo = Math.min(...all, 0), hi = Math.max(...all, 1);
  const x = (i: number) => L + (i / Math.max(1, hist.length - 1)) * (w - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  return (
    <>
      <div ref={ref} className="fig" role="img" aria-label="홀별 GOLD 변화 그래프">
        <svg viewBox={`0 0 ${w} ${H}`}>
          {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={L - 6} y={y(v) + 4} fontSize="11" textAnchor="end" fill="var(--mute)">{Math.round(v)}</text></g>)}
          {hist.map((hh, i) => (i % (w < 400 ? 6 : 3) === 0 || hh.hole === 19) ? <text key={i} x={x(i)} y={H - 8} fontSize="11" textAnchor="middle" fill="var(--mute)">{hh.hole === 0 ? '시작' : hh.hole === 19 ? '정산' : hh.hole}</text> : null)}
          {r.data.players.map((p, k) => <polyline key={p.id} fill="none" stroke={COLORS[k % 5]} strokeWidth="2.5" points={hist.map((hh, i) => `${x(i)},${y(hh.balances[p.id])}`).join(' ')} />)}
        </svg>
      </div>
      <div className="row small">{r.data.players.map((p, k) => <span key={p.id}><span style={{ display: 'inline-block', width: 12, height: 4, background: COLORS[k % 5], verticalAlign: 'middle', marginRight: 4 }} />{p.name}</span>)}</div>
    </>
  );
}

const PRESET_COSTS = ['캐디피', '카트비', '그린피', '식사비', '음료비', '그늘집', '교통비', '대리운전'];

export function Expenses({ r }: { r: SavedRound }) {
  const { dispatch, toast } = useApp();
  const people = r.data.players.map((p) => p.id);
  const items = r.expenses;
  const set = (expenses: ExpenseItem[]) => dispatch({ t: 'patchRound', id: r.id, patch: { expenses } });
  const res = settleExpenses(people, items);
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  const text = [`💳 공동 비용 분담 — ${r.courseName || '라운딩'}`, ...items.map((i) => `· ${i.label} ${won(i.amount)} (결제 ${playerName(r, i.payer)})`), `합계 ${won(res.total)}`,
    ...people.map((p) => `${playerName(r, p)} 부담 ${won(res.shares[p])}`), ...res.transfers.map((t) => `→ ${playerName(r, t.from)} → ${playerName(r, t.to)} ${won(t.amount)}`)].join('\n');
  return (
    <div className="card">
      <h2>공동 비용 분담</h2>
      <p className="small mute">영수증과 참가자 합의에 따른 실제 비용 기록입니다. 게임 GOLD 결과와 연결되지 않으며 GOLD로 결제할 수 없습니다. 송금·결제 기능은 없습니다.</p>
      <div className="events" style={{ marginBottom: 8 }}>
        {PRESET_COSTS.map((l) => <button key={l} className="chip" onClick={() => set([...items, { id: uid('e'), label: l, amount: 0, payer: people[0], split: 'equal', participants: [] }])}>+ {l}</button>)}
      </div>
      <div className="list">
        {items.map((it, i) => {
          const up = (p: Partial<ExpenseItem>) => set(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
          return (
            <div key={it.id} className="card" style={{ padding: 12 }}>
              <div className="grid2">
                <label className="f">항목<input type="text" value={it.label} onChange={(e) => up({ label: e.target.value })} /></label>
                <label className="f">금액(원)<input type="number" inputMode="numeric" value={it.amount || ''} onChange={(e) => up({ amount: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
                <label className="f">결제한 사람<select value={it.payer} onChange={(e) => up({ payer: e.target.value })}>{people.map((p) => <option key={p} value={p}>{playerName(r, p)}</option>)}</select></label>
                <label className="f">분담 방식<select value={it.split} onChange={(e) => up({ split: e.target.value as ExpenseItem['split'] })}><option value="equal">균등 분담</option><option value="assigned">지정인 부담</option><option value="ratio">비율 분담</option></select></label>
                {it.split === 'assigned' && <label className="f">부담자<select value={it.assignedTo ?? ''} onChange={(e) => up({ assignedTo: e.target.value })}><option value="">선택</option>{people.map((p) => <option key={p} value={p}>{playerName(r, p)}</option>)}</select></label>}
              </div>
              {it.split === 'equal' && <div className="events" style={{ marginTop: 6 }}>{people.map((p) => {
                const on = !it.participants.length || it.participants.includes(p);
                return <button key={p} className={`chip ${on ? 'on' : ''}`} onClick={() => { const cur = it.participants.length ? it.participants : people; up({ participants: on ? cur.filter((x) => x !== p) : [...cur, p] }); }}>{playerName(r, p)}</button>;
              })}</div>}
              {it.split === 'ratio' && <div className="grid2" style={{ marginTop: 6 }}>{people.map((p) => <label key={p} className="f">{playerName(r, p)} 비율<input type="number" value={it.ratios?.[p] ?? ''} onChange={(e) => up({ ratios: { ...it.ratios, [p]: Number(e.target.value) || 0 } })} /></label>)}</div>}
              <button className="btn sm ghost" onClick={() => set(items.filter((_, j) => j !== i))}>삭제</button>
            </div>
          );
        })}
      </div>
      {items.length > 0 && <>
        <table className="t num" style={{ marginTop: 10 }}><thead><tr><th>참가자</th><th>결제</th><th>부담</th><th>차액</th></tr></thead><tbody>
          {people.map((p) => <tr key={p}><td>{playerName(r, p)}</td><td>{won(res.paid[p])}</td><td>{won(res.shares[p])}</td><td className={res.balance[p] >= 0 ? 'good' : 'bad'}>{won(res.balance[p])}</td></tr>)}
          <tr><td><b>합계</b></td><td><b>{won(res.total)}</b></td><td><b>{won(Object.values(res.shares).reduce((s, x) => s + x, 0))}</b></td><td /></tr>
        </tbody></table>
        {res.errors.map((e, i) => <p key={i} className="small bad">{e}</p>)}
        {!res.errors.length && <p className="small good">검증: 부담 합계 = 비용 합계 ({won(res.total)})</p>}
        <h3>정리 방법(합의용)</h3>
        <ul className="small" style={{ paddingLeft: 18 }}>{res.transfers.map((t, i) => <li key={i}>{playerName(r, t.from)} → {playerName(r, t.to)} {won(t.amount)}</li>)}</ul>
        <button className="btn gold" onClick={async () => toast((await copyText(text)) ? '비용 분담 내역을 복사했습니다' : '복사가 차단되었습니다')}>분담 내역 복사</button>
      </>}
      <p className="small mute">개평·뽀찌 문화는 금전 대신 감사 배지·위로 포인트(페널티 풀 → 최하위 위로)로 표현됩니다.</p>
    </div>
  );
}
