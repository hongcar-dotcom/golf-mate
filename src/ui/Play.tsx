import { playerColor } from './rounds';
import { LiveBoard } from './Betting';
import { mulliganStatus } from '../lib/mulligan';
import { giveUpStrokes } from '../lib/rules';
import { useEffect, useMemo, useState } from 'react';
import { useApp, G, signed, playerName, ranking } from './common';
import { LiveBar, CheckLine, CellBy, HoleStrip, ReactBar, FeedList, useLive } from './Live';
import type { SavedRound } from './store';
import { compute, eventLabel, DERIVED_EVENTS, PUTT_EVENTS } from '../engine/engine';
import { scoreName } from '../engine/scoring';
import type { EventCode, HoleScore, ManualEvent, RoundData } from '../engine/types';
import { parseVoice } from '../lib/voice';
import { holeHighlights, teamBoard, type Badge } from '../lib/highlights';

type View = 'talk' | 'input' | 'board' | 'rank' | 'card' | 'why';

export function manualEventsFor(r: SavedRound): ManualEvent[] {
  const s = new Set<string>();
  for (const sl of r.config.slots) {
    const c = sl.comp;
    if (c.kind === 'penalty' || c.kind === 'bonus') c.items.forEach((i) => s.add(i.code));
    if (c.kind === 'cards') { c.cards.forEach((x) => s.add(x)); if (c.missionRemoves) s.add('MISSION_OK'); }
  }
  return [...s].filter((x) => !DERIVED_EVENTS.has(x)) as ManualEvent[];
}
export function needsPutts(r: SavedRound) {
  return r.config.slots.some((sl) => {
    const c = sl.comp;
    if (c.kind === 'segmentRank' && c.metric === 'putts') return true;
    if (c.kind === 'snake') return true;
    const codes: string[] = c.kind === 'penalty' || c.kind === 'bonus' ? c.items.map((i) => i.code) : c.kind === 'cards' ? c.cards : [];
    return codes.some((x) => PUTT_EVENTS.has(x));
  });
}
const PEN_CODES = new Set(['OB', 'BUNKER', 'HAZARD', 'TREE', 'CARTPATH', 'PRACTICE_SWING', 'ENGLISH', 'WHIFF', 'MULLIGAN', 'LOST_BALL', 'UNPLAYABLE', 'BUNKER_FAIL', 'BUNKER_TWICE', 'FAT', 'TOP', 'GREEN_OVER', 'MISSION_FAIL', 'SLOW_PLAY']);

export default function Play({ round: r }: { round: SavedRound }) {
  const { dispatch, go, toast } = useApp();
  const live = useLive();
  const [view, setView] = useState<View>('input');
  const [armWd, setArmWd] = useState<string | null>(null);
  const [cele, setCele] = useState<{ hole: number; items: { name: string; b: Badge }[] } | null>(null);
  useEffect(() => { if (!cele) return; const t = setTimeout(() => setCele(null), 2600); return () => clearTimeout(t); }, [cele]);
  const holes = r.data.holes;
  const h = r.currentHole;
  const hole = holes.find((x) => x.number === h)!;
  const hIdx = holes.indexOf(hole);
  const input = r.data.inputs[h];
  const active = r.data.players.filter((p) => (r.data.withdrawals?.[p.id] ?? Infinity) > h);
  const res = useMemo(() => compute(r.config, r.data), [r.config, r.data]);
  // 팀 미리보기: 현재 홀을 파로 채워 계산(팀은 직전 홀까지의 결과로만 결정됨)
  const preview = useMemo(() => {
    const filled: RoundData = JSON.parse(JSON.stringify(r.data));
    for (const x of holes.slice(0, hIdx + 1)) {
      filled.inputs[x.number] ??= { scores: {} };
      for (const p of active) filled.inputs[x.number].scores[p.id] ??= { strokes: x.par };
    }
    return compute(r.config, filled);
  }, [r.config, r.data, h]); // eslint-disable-line
  const teams = preview.teamsByHole[h];
  const manual = r.config.slots.some((s) => s.comp.kind === 'teamMatch' && s.comp.team.scheme === 'manual');
  const wolfSlot = r.config.slots.find((s) => s.comp.kind === 'lone' && s.comp.wolf);
  const events = manualEventsFor(r).filter((c) => c !== 'SPECIAL_MULLIGAN' && !(r.rules.mulligan && c === 'MULLIGAN'));
  const mul = r.rules.mulligan && (Object.values(r.rules.mulligan.front).some((x) => x > 0) || Object.values(r.rules.mulligan.back).some((x) => x > 0) || r.rules.mulligan.firstHoleFree || r.rules.mulligan.specialPrice > 0) ? r.rules.mulligan : null;
  const giveUp = ['last', 'lastPlus1', 'doublePar'].includes(r.rules.choices.giveUp) ? r.rules.choices.giveUp : null;
  const putts = needsPutts(r) || r.trackPutts;
  const saved = (pid: string): HoleScore | undefined => input?.scores[pid];
  const val = (pid: string) => saved(pid)?.strokes ?? hole.par;
  const setScore = (pid: string, sc: HoleScore) => dispatch({ t: 'setScore', id: r.id, hole: h, player: pid, score: sc });
  const cur = (pid: string): HoleScore => ({ strokes: val(pid), putts: saved(pid)?.putts ?? (putts ? 2 : null), events: saved(pid)?.events ?? {} });
  const holeDone = active.every((p) => saved(p.id)?.strokes != null);
  const pool = res.balances.POOL ?? 0;
  // 하이라이트: 현재 홀은 화면의 값(기본값 포함)으로 미리 보여 줌
  const liveInputs = useMemo(() => {
    const x: RoundData['inputs'] = { ...r.data.inputs };
    x[h] = { ...(x[h] ?? { scores: {} }), scores: { ...(x[h]?.scores ?? {}) } };
    for (const p of active) x[h].scores[p.id] = { ...(x[h].scores[p.id] ?? {}), strokes: x[h].scores[p.id]?.strokes ?? hole.par };
    return x;
  }, [r.data.inputs, h]); // eslint-disable-line
  const hl = useMemo(() => holeHighlights(r.data.players, holes, liveInputs), [r.data.players, holes, liveInputs]);
  const board = useMemo(() => teamBoard(holes, r.data.inputs, res.teamsByHole, res.reports, res.balances, preview.teamsByHole[h]), [holes, r.data.inputs, res, preview, h]);
  // 순위 변동: 직전 계산 홀 기준 ▲▼
  const prevRank = useMemo(() => {
    const ids = active.map((p) => p.id);
    const prev = res.history.length >= 2 ? res.history[res.history.length - 2].balances : null;
    if (!prev) return null;
    const o = ids.slice().sort((a, b) => (prev[b] ?? 0) - (prev[a] ?? 0));
    return Object.fromEntries(o.map((id, i) => [id, i]));
  }, [res]); // eslint-disable-line
  const prevTeams = hIdx > 0 ? preview.teamsByHole[holes[hIdx - 1].number] : undefined;
  const teamKey = (t?: [string[], string[]]) => (t ? t.map((x) => x.slice().sort().join('+')).sort().join('|') : '');
  const teamChanged = !!teams && !!prevTeams && teamKey(teams) !== teamKey(prevTeams);
  const nextHole = holes[hIdx + 1];
  const carryNow = Object.values(res.reports.find((x) => x.hole === holes[hIdx - 1]?.number)?.carry ?? {}).reduce((a, b) => a + b, 0);

  function confirmAndNext() {
    for (const p of active) if (saved(p.id)?.strokes == null) setScore(p.id, cur(p.id));
    // 함께하기: 점수 기록 뒤에 확인 표시(확인 시각이 마지막 수정 이후여야 유효)
    if (r.live) {
      const last = Math.max(0, ...active.map((p) => r.live!.stamps[`${h}_${p.id}`]?.at ?? 0)); // 방금 입력한 칸은 아직 반영 전이라 '내 확인'은 항상 새로
      const mine = live.checks[h]?.[live.device];
      if (mine == null || mine < last || !holeDone) live.confirmHole(h, `✅ ${h}번 홀 확인 · ${active.map((p) => `${p.name} ${val(p.id)}`).join(' · ')}`);
    }
    const row = hl.byHole[h];
    const items = active.flatMap((p) => (row?.[p.id]?.badges ?? []).filter((b) => b.tier >= 2).map((b) => ({ name: p.name, b })))
      .sort((a, b) => b.b.tier - a.b.tier);
    // 역전: 이번 홀 확정으로 단독 1위가 바뀌면 축하
    const filled: RoundData = JSON.parse(JSON.stringify(r.data));
    filled.inputs[h] ??= { scores: {} };
    for (const p of active) filled.inputs[h].scores[p.id] ??= cur(p.id);
    const after = compute(r.config, filled);
    const lead = (b: Record<string, number>) => { const o = active.map((p) => p.id).sort((x, y) => (b[y] ?? 0) - (b[x] ?? 0)); return (b[o[0]] ?? 0) > (b[o[1]] ?? 0) ? o[0] : null; };
    const before = lead(res.balances), now = lead(after.balances);
    if (now && before && now !== before && res.computedThrough > 0) items.unshift({ name: playerName(r, now), b: { icon: '🔄', text: '역전! 단독 선두', tier: 3 } });
    if (items.length) setCele({ hole: h, items });
    if (hIdx === holes.length - 1) {
      dispatch({ t: 'patchRound', id: r.id, patch: { status: 'done' }, audit: '라운딩 종료' });
      toast('18홀 완료! 결과를 확인하세요');
      go('score', r.id);
    } else dispatch({ t: 'patchRound', id: r.id, patch: { currentHole: holes[hIdx + 1].number } });
  }
  function voice() {
    const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!SR) { toast('이 브라우저에서는 음성 입력을 지원하지 않습니다'); return; }
    try {
      const rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = false;
      rec.onresult = (e) => {
        const text = e.results[0][0].transcript;
        const parsed = parseVoice(text, active, hole.par);
        Object.entries(parsed).forEach(([pid, s]) => setScore(pid, { ...cur(pid), strokes: s }));
        toast(Object.keys(parsed).length ? `"${text}" → ${Object.keys(parsed).length}명 입력` : `인식: "${text}" — 이름과 타수를 함께 말해 주세요`);
      };
      rec.onerror = () => toast('음성 입력을 사용할 수 없습니다(마이크 권한 확인)');
      rec.start();
    } catch { toast('음성 입력을 사용할 수 없습니다'); }
  }

  return (
    <>
      {cele && <Celebrate hole={cele.hole} items={cele.items} onClose={() => setCele(null)} />}
      <div className="playtop">
      <div className="holebar">
        <button aria-label="이전 홀" disabled={hIdx === 0} onClick={() => dispatch({ t: 'patchRound', id: r.id, patch: { currentHole: holes[hIdx - 1].number } })}>‹</button>
        <div className="h"><b className="num">{h}번 홀{res.bapanByHole[h] || preview.bapanByHole[h] ? <span className="bapanmark" title={(res.bapanByHole[h] ?? preview.bapanByHole[h]).why.join(', ')}> 🔥배판 ×{(res.bapanByHole[h] ?? preview.bapanByHole[h]).mult}</span> : null}</b><span>PAR {hole.par}{hole.white ? ` · 화이트 ${hole.white}m` : ''}{hole.obL || hole.obR ? ` · OB ${[hole.obL && '좌', hole.obR && '우'].filter(Boolean).join('·')}` : ''} · {r.courseName || 'GOLF MATE'}</span><span className="nexth">{nextHole ? `다음 ▸ ${nextHole.number}번 홀 PAR ${nextHole.par}` : '마지막 홀'} · {hIdx + 1}/{holes.length}</span></div>
        <button aria-label="다음 홀" disabled={hIdx === holes.length - 1 || !holeDone} onClick={() => dispatch({ t: 'patchRound', id: r.id, patch: { currentHole: holes[hIdx + 1].number } })}>›</button>
      </div>
      {board && board.fixed && <TeamBar r={r} b={board} />}
      <LiveBar r={r} />
      </div>
      <div className="status num" aria-live="polite">
        {r.config.poolFunding === 'contribute' && <span className="pill">공동 풀 {G(pool)}{res.balances.EVENT_POOL ? ` · 이벤트 ${G(res.balances.EVENT_POOL)}` : ''}</span>}
        {carryNow > 0 && <span className="pill">이월 {G(carryNow)}</span>}
        {ranking(res, active.map((p) => p.id)).map((pid, i) => {
          const mv = prevRank ? prevRank[pid] - i : 0;
          return <span key={`${pid}-${i}`} className={`pill ${mv > 0 ? 'up' : mv < 0 ? 'down' : ''}`}>{i + 1}. {playerName(r, pid)} {G(res.balances[pid])}{mv !== 0 && <span className={`mv ${mv > 0 ? 'good' : 'bad'}`} aria-label={mv > 0 ? `${mv}계단 상승` : `${-mv}계단 하락`}>{mv > 0 ? `▲${mv}` : `▼${-mv}`}</span>}</span>;
        })}
        <span className="pill">계산 {res.computedThrough}홀까지</span>
      </div>
      <div className="wrap">
        <div className="row" role="tablist">
          {([['input', '입력'], ...(r.live ? [['talk', `💬 톡${live.feed.length ? ` ${live.feed.length}` : ''}`]] as const : []), ['board', '판돈 현황'], ['rank', '순위'], ['card', '스코어카드'], ['why', '계산 근거']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={`chip ${view === k ? 'on' : ''}`} onClick={() => setView(k)}>{l}</button>)}
        </div>

        {view === 'talk' && <FeedList r={r} />}
        {view === 'input' && <>
          {r.live && <HoleStrip r={r} onPick={(n) => dispatch({ t: 'patchRound', id: r.id, patch: { currentHole: n } })} />}
          {teamChanged && <div className="teamchange" key={`tc${h}`} role="status">🔀 팀 체인지! 이번 홀부터 새 팀입니다</div>}
          {teams && <div className="card small" style={{ padding: 10 }}><b>이번 홀 팀</b> · <span style={{ color: 'var(--green)' }}>{teams[0].map((id) => playerName(r, id)).join('+')}</span> vs <span style={{ color: 'var(--gold2)' }}>{teams[1].map((id) => playerName(r, id)).join('+')}</span></div>}
          {manual && active.length === 4 && <div className="card" style={{ padding: 10 }}>
            <b className="small">팀 직접 선택(좌탄우탄·롱기짤): {active[0].name}의 파트너</b>
            <div className="events" style={{ marginTop: 6 }}>{active.slice(1).map((p) => {
              const on = input?.manualTeams?.[0].includes(p.id);
              return <button key={p.id} className={`chip ${on ? 'on' : ''}`} onClick={() => dispatch({ t: 'patchRound', id: r.id, patch: { data: { ...r.data, inputs: { ...r.data.inputs, [h]: { ...(input ?? { scores: {} }), manualTeams: [[active[0].id, p.id], active.slice(1).filter((x) => x.id !== p.id).map((x) => x.id)] } } } } })}>{p.name}</button>;
            })}</div>
          </div>}
          {wolfSlot && active.length === 4 && (() => {
            const wolf = active[hIdx % active.length];
            return <div className="card" style={{ padding: 10 }}>
              <b className="small">울프: {wolf.name} — 티샷 후 선택</b>
              <div className="events" style={{ marginTop: 6 }}>
                {active.filter((p) => p.id !== wolf.id).map((p) => <button key={p.id} className={`chip ${input?.wolfChoice === p.id ? 'on' : ''}`} onClick={() => dispatch({ t: 'patchRound', id: r.id, patch: { data: { ...r.data, inputs: { ...r.data.inputs, [h]: { ...(input ?? { scores: {} }), wolfChoice: p.id } } } } })}>{p.name}와 팀</button>)}
                <button className={`chip ${input?.wolfChoice === 'LONE' ? 'on' : ''}`} onClick={() => dispatch({ t: 'patchRound', id: r.id, patch: { data: { ...r.data, inputs: { ...r.data.inputs, [h]: { ...(input ?? { scores: {} }), wolfChoice: 'LONE' } } } } })}>론 울프</button>
              </div>
            </div>;
          })()}
          {active.map((p) => {
            const s = cur(p.id);
            const isDefault = saved(p.id)?.strokes == null;
            const d = s.strokes! - hole.par;
            const cls = d <= -1 ? 'sn-birdie' : d === 1 ? 'sn-bogey' : d >= 2 ? 'sn-worse' : '';
            const team = teams ? (teams[0].includes(p.id) ? 'teamA' : 'teamB') : '';
            const delta = res.reports.find((x) => x.hole === h)?.deltas[p.id];
            return (
              <div key={p.id} className={`prow ${team}`} style={{ ['--pc' as string]: playerColor(r.data.players.findIndex((x) => x.id === p.id)) }}>
                <div className="who"><b><span className="pdot" style={{ background: playerColor(r.data.players.findIndex((x) => x.id === p.id)) }} />{p.name}</b><span className="num gold">{G(res.balances[p.id])}{delta != null && delta !== 0 ? <span className={delta > 0 ? 'good' : 'bad'}> ({signed(delta)})</span> : null}</span></div>
                <div className="scoreline">
                  <button className="step-btn" aria-label={`${p.name} 타수 빼기`} onClick={() => setScore(p.id, { ...s, strokes: Math.max(1, s.strokes! - 1) })}>−</button>
                  <div className={`bigscore num ${isDefault ? 'default' : ''}`} aria-live="polite"><b>{s.strokes}</b><span className={cls}>{isDefault ? `${scoreName(s.strokes!, hole.par)} (기본값)` : scoreName(s.strokes!, hole.par)}</span></div>
                  <button className="step-btn" aria-label={`${p.name} 타수 더하기`} onClick={() => setScore(p.id, { ...s, strokes: Math.min(20, s.strokes! + 1) })}>+</button>
                </div>
                {putts && <div className="putt">퍼트
                  <button aria-label="퍼트 빼기" onClick={() => setScore(p.id, { ...s, putts: Math.max(0, (s.putts ?? 2) - 1) })}>−</button>
                  <b className="num">{s.putts ?? 2}</b>
                  <button aria-label="퍼트 더하기" onClick={() => setScore(p.id, { ...s, putts: Math.min(s.strokes!, (s.putts ?? 2) + 1) })}>+</button>
                  {(s.putts ?? 0) >= 3 && <span className="badge v-kr-unverified">3퍼트 자동 기록</span>}
                </div>}
                {events.length > 0 && <div className="events">
                  {events.map((code) => {
                    const n = s.events?.[code] ?? 0;
                    return <button key={code} className={`chip ${PEN_CODES.has(code) ? 'pen' : 'bon'} ${n ? 'on' : ''}`} aria-pressed={n > 0}
                      onClick={() => setScore(p.id, { ...s, events: { ...s.events, [code]: n >= 2 ? 0 : n + 1 } })}>{eventLabel(code)}{n > 1 ? <span className="cnt">×{n}</span> : null}</button>;
                  })}
                </div>}
                {(mul || giveUp) && <div className="playx">
                  {mul && (() => {
                    const st = mulliganStatus(mul, p.id, h, holes, r.data.inputs);
                    const used = s.events?.MULLIGAN ?? 0, sp = s.events?.SPECIAL_MULLIGAN ?? 0;
                    const canSpecial = !st.free && st.left === 0 && mul.specialPrice > 0;
                    return <>
                      <button className={`mbtn ${used || sp ? 'on' : ''}`} disabled={!st.free && st.left === 0 && !canSpecial} onClick={() => {
                        if (st.free || st.left > 0) setScore(p.id, { ...s, events: { ...s.events, MULLIGAN: used + 1 } });
                        else if (canSpecial) { setScore(p.id, { ...s, events: { ...s.events, SPECIAL_MULLIGAN: sp + 1 } }); toast(`${p.name} 특별 멀리건 −${mul.specialPrice}G`); }
                      }}>{st.free ? '멀리건 (첫 홀 프리)' : st.left > 0 ? `멀리건 · ${st.half} ${st.left}개 남음` : canSpecial ? `💸 특별 멀리건 ${mul.specialPrice}G` : `${st.half} 멀리건 소진`}
                        {used + sp > 0 && <span className="cnt"> ×{used + sp}</span>}</button>
                      {used + sp > 0 && <button className="mundo" aria-label={`${p.name} 멀리건 취소`} onClick={() => setScore(p.id, { ...s, events: { ...s.events, ...(sp ? { SPECIAL_MULLIGAN: sp - 1 } : { MULLIGAN: used - 1 }) } })}>↺</button>}
                    </>;
                  })()}
                  {giveUp && <button className="mbtn give" onClick={() => {
                    const others = active.filter((x) => x.id !== p.id).map((x) => val(x.id));
                    const v = giveUpStrokes(giveUp, hole.par, others)!;
                    setScore(p.id, { ...s, strokes: Math.min(20, v) });
                    toast(`${p.name} 홀 포기 → ${v}타 (${giveUp === 'doublePar' ? '양파' : giveUp === 'last' ? '꼴찌 점수' : '꼴찌 +1'}). 다른 분 점수를 먼저 넣고 누르세요`);
                  }}>🏳️ 홀 포기</button>}
                </div>}
                <CellBy r={r} h={h} pid={p.id} />
                <div className="row between small mute">
                  <span>오늘 {res.totals[p.id]?.gross ?? 0}타 / {res.totals[p.id]?.holes ?? 0}홀</span>
                  <button className="btn sm ghost" onClick={() => {
                    if (armWd !== p.id) { setArmWd(p.id); toast(`한 번 더 누르면 ${p.name} 님이 ${h}번 홀부터 기권 처리됩니다`); return; }
                    dispatch({ t: 'patchRound', id: r.id, patch: { data: { ...r.data, withdrawals: { ...r.data.withdrawals, [p.id]: h } } }, audit: `${p.name} ${h}홀부터 기권` }); setArmWd(null);
                  }}>{armWd === p.id ? '기권 확정' : '기권'}</button>
                </div>
              </div>
            );
          })}
          <CheckLine r={r} h={h} />
          {r.live && <ReactBar />}
          <HoleCard r={r} h={h} teams={teams} row={hl.byHole[h]} res={res} />
          <CardsBox r={r} res={res} />
          <div className="foot-actions">
            <div className="row">
              <button className="btn" onClick={voice} aria-label="음성으로 스코어 입력">음성</button>
              <button className="btn primary big grow" style={{ width: 'auto' }} onClick={confirmAndNext}>{hIdx === holes.length - 1 ? '확정 · 라운딩 종료' : holeDone ? '다음 홀 ›' : '확정 · 다음 홀 ›'}</button>
            </div>
            <p className="small mute" style={{ textAlign: 'center', margin: '6px 0 0' }}>회색 숫자는 파 기본값 — 확정하면 그대로 기록됩니다. OB·벙커 등은 직접 눌러 주세요(자동 추측 안 함).</p>
          </div>
        </>}

        {view === 'rank' && <div className="card">
          <h2>현재 순위</h2>
          <table className="t num"><thead><tr><th>순위</th><th>GOLD</th><th>타수</th><th>네트</th></tr></thead><tbody>
            {ranking(res, r.data.players.map((p) => p.id)).map((pid, i) => <tr key={pid}><td>{i + 1}. {playerName(r, pid)}</td><td>{G(res.balances[pid])}</td><td>{res.totals[pid].gross}</td><td>{res.totals[pid].net}</td></tr>)}
          </tbody></table>
          {res.incompleteHole && <p className="small mute">{res.incompleteHole}번 홀 미확정 — 그 이후 홀은 아직 계산하지 않습니다.</p>}
        </div>}

        {view === 'card' && <div className="card">
          <h2>스코어카드</h2>
          <div className="scroll"><table className="t num">
            <thead><tr><th>홀</th>{r.data.players.map((p) => <th key={p.id}>{p.name}</th>)}</tr></thead>
            <tbody>{holes.map((x) => <tr key={x.number} onClick={() => { dispatch({ t: 'patchRound', id: r.id, patch: { currentHole: x.number } }); setView('input'); }} style={{ cursor: 'pointer' }}>
              <td>{x.number} <span className="mute">(P{x.par})</span></td>
              {r.data.players.map((p) => { const v = r.data.inputs[x.number]?.scores[p.id]?.strokes; const ph = hl.byHole[x.number]?.[p.id];
                const d = v == null ? null : v - x.par;
                return <td key={p.id}><span className={`sc ${d == null ? '' : d <= -2 ? 'sc-eagle' : d === -1 ? 'sc-birdie' : d === 1 ? 'sc-bogey' : d >= 2 ? 'sc-double' : ''}`}>{v ?? '·'}</span>
                  {ph && ph.parRun === 4 ? <i className="scbadge" title="아우디">🚗</i> : ph && ph.parRun === 5 ? <i className="scbadge" title="올림픽">🏅</i> : ph && ph.birdieRun >= 2 ? <i className="scbadge" title="줄버디">🐦</i> : null}</td>; })}
            </tr>)}
              <tr><td><b>합계</b></td>{r.data.players.map((p) => <td key={p.id}><b>{res.totals[p.id].gross}</b></td>)}</tr></tbody>
          </table></div>
          <p className="small mute">○ 버디 · ◎ 이글 · □ 보기 · ▣ 더블 이상 · 🚗 아우디(4연속 파) · 🏅 올림픽(5연속 파) · 🐦 줄버디</p>
          <RecordBoard r={r} sum={hl.summary} />
          <p className="small mute">행을 누르면 해당 홀로 이동해 수정할 수 있습니다. 수정하면 전체 결과가 처음부터 다시 계산되고 감사 로그에 남습니다.</p>
        </div>}

        {view === 'board' && <LiveBoard r={r} res={res} />}
        {view === 'why' && <WhyBox r={r} res={res} />}
      </div>
    </>
  );
}

function TeamBar({ r, b }: { r: SavedRound; b: NonNullable<ReturnType<typeof teamBoard>> }) {
  const nm = (t: string[]) => t.map((id) => playerName(r, id)).join('·');
  const lead = b.wins[0] === b.wins[1] ? null : b.wins[0] > b.wins[1] ? 0 : 1;
  const up = Math.abs(b.wins[0] - b.wins[1]);
  return (
    <div className="teambar num" aria-live="polite">
      <div className={`tb tA ${lead === 0 ? 'lead' : ''}`}><span className="tn">{nm(b.teams[0])}</span><b className="tw">{b.wins[0]}<small>승</small></b><span className="ts">{b.strokes[0]}타 · {G(b.gold[0])}</span></div>
      <div className="tmid"><b>{lead == null ? (b.holes ? 'ALL SQUARE' : '시작!') : `${up} UP`}</b><span>{b.holes}홀 · 무 {b.halves}</span></div>
      <div className={`tb tB ${lead === 1 ? 'lead' : ''}`}><span className="tn">{nm(b.teams[1])}</span><b className="tw">{b.wins[1]}<small>승</small></b><span className="ts">{b.strokes[1]}타 · {G(b.gold[1])}</span></div>
    </div>
  );
}

const CONF = Array.from({ length: 24 }, (_, i) => i);
function Celebrate({ hole, items, onClose }: { hole: number; items: { name: string; b: Badge }[]; onClose: () => void }) {
  const top = items[0];
  return (
    <div className={`celebrate t${top.b.tier}`} role="alert" onClick={onClose}>
      <div className="confetti" aria-hidden>{CONF.map((i) => <i key={i} style={{ left: `${(i * 41) % 100}%`, animationDelay: `${(i % 6) * 0.05}s`, background: ['#f7d774', '#7fd1a0', '#ff8a7a', '#8ab4ff', '#fff'][i % 5] }} />)}</div>
      <div className="cbox">
        <div className="cicon">{top.b.icon}</div>
        <div className="cmain">{top.name} {top.b.text}</div>
        {items.slice(1, 5).map((x, i) => <div key={i} className="csub">{x.b.icon} {x.name} {x.b.text}</div>)}
        <div className="chole">{hole}번 홀 · 눌러서 닫기</div>
      </div>
    </div>
  );
}

function HoleCard({ r, h, teams, row, res }: { r: SavedRound; h: number; teams?: [string[], string[]]; row?: Record<string, import('../lib/highlights').PlayerHole>; res: ReturnType<typeof compute> }) {
  if (!row) return null;
  const rep = res.reports.find((x) => x.hole === h);
  const ids = r.data.players.map((p) => p.id).filter((id) => row[id]);
  const label = (uid: string) => r.config.slots.find((s) => s.uid === uid)?.label ?? (uid === 'bapan' ? '🔥 배판' : '');
  const teamSum = (t: string[]) => t.reduce((s, id) => s + (row[id]?.strokes ?? 0), 0);
  const deltas = rep ? ids.map((id) => [id, rep.deltas[id] ?? 0] as const).sort((a, b) => b[1] - a[1]) : [];
  const medal = ['🥇', '🥈', '🥉', '4️⃣'];
  return (
    <div className="card holecard">
      <h2>📣 {h}번 홀 {rep ? '결과' : '하이라이트'}</h2>
      {teams && <div className="hteams">
        <div className="tA"><span>{teams[0].map((id) => playerName(r, id)).join('·')}</span><b className="num">{teamSum(teams[0])}</b></div>
        <span className="vs">VS</span>
        <div className="tB"><b className="num">{teamSum(teams[1])}</b><span>{teams[1].map((id) => playerName(r, id)).join('·')}</span></div>
      </div>}
      <div className="hbadges">
        {ids.map((id) => <div key={id} className="hbrow"><b>{playerName(r, id)}</b>
          {row[id].badges.map((b, i) => <span key={i} className={`hb t${b.tier}`}>{b.icon} {b.text}</span>)}</div>)}
      </div>
      {rep && <>
        <div className="hdeltas num">{deltas.map(([id, v], i) => <span key={id} className={v > 0 ? 'good' : v < 0 ? 'bad' : 'mute'}>{v > 0 ? medal[i] ?? '' : ''} {playerName(r, id)} {signed(v)}</span>)}</div>
        {rep.lines.length > 0 && <ul className="small hlines">{rep.lines.slice(0, 6).map((l, i) => <li key={i}><b>{label(l.slot)}</b> {l.text}</li>)}</ul>}
      </>}
      {!rep && <p className="small mute" style={{ margin: '6px 0 0' }}>확정하면 이번 홀 {teams ? '팀·' : ''}개인 GOLD 결과가 여기에 떠요.</p>}
    </div>
  );
}

function RecordBoard({ r, sum }: { r: SavedRound; sum: Record<string, import('../lib/highlights').PlayerSummary> }) {
  return (
    <div className="scroll"><table className="t num recboard">
      <thead><tr><th>기록</th>{r.data.players.map((p) => <th key={p.id}>{p.name}</th>)}</tr></thead>
      <tbody>
        {([['🦅 이글+', 'eagles'], ['🐦 버디', 'birdies'], ['✅ 파', 'pars'], ['🙂 보기', 'bogeys'], ['😵 더블+', 'worse'], ['🔥 최장 연속 파', 'bestParRun'], ['🚗 아우디', 'audi'], ['🏅 올림픽', 'olympic'], ['🧅 양파', 'yangpa']] as const).map(([t, k]) => {
          const vals = r.data.players.map((p) => sum[p.id]?.[k] ?? 0);
          const best = k === 'worse' || k === 'bogeys' || k === 'yangpa' ? null : Math.max(...vals);
          return <tr key={k}><td>{t}</td>{vals.map((v, i) => <td key={i} className={best && v === best && v > 0 ? 'recbest' : ''}>{v}</td>)}</tr>;
        })}
      </tbody>
    </table></div>
  );
}

interface SpeechRec { lang: string; interimResults: boolean; onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void; onerror: () => void; start: () => void }

export function CardsBox({ r, res }: { r: SavedRound; res: ReturnType<typeof compute> }) {
  if (!res.cards.length) return null;
  const last = res.computedThrough;
  return (
    <div className="card">
      <h2 style={{ fontSize: 15 }}>카드 현황</h2>
      <div className="cards-row">
        {res.cards.map((c) => {
          const moved = c.history.some((x) => x.hole === last && x.to !== x.from);
          return <div key={c.code} className={`gcard ${moved ? 'moved' : ''}`}>{eventLabel(c.code as EventCode)}<br />{c.holder ? playerName(r, c.holder) : '중앙'}</div>;
        })}
      </div>
    </div>
  );
}

export function WhyBox({ r, res }: { r: SavedRound; res: ReturnType<typeof compute> }) {
  const label = (uid: string) => r.config.slots.find((s) => s.uid === uid)?.label ?? (uid === 'setup' ? '시작' : uid === 'settle' ? '종료 정산' : uid === 'bapan' ? '🔥 배판' : uid);
  const acc = (a: string) => (a === 'POOL' ? '공동 풀' : a === 'EVENT_POOL' ? '이벤트 풀' : a === 'PENALTY_POOL' ? '페널티 풀' : a === 'SYSTEM' ? '발행' : a === 'SINK' ? '소멸' : playerName(r, a));
  return (
    <div className="card">
      <h2>계산 근거</h2>
      <p className="small mute">발행 {G(res.issued)} · 소멸 {G(res.burned)} · 공동 풀 {G(res.balances.POOL)} · 무작위 편성 기록 {res.rngLog.length}건(시드 {r.data.seed})</p>
      {res.reports.slice().reverse().map((rep) => (
        <details key={rep.hole} className="adv" style={{ marginBottom: 6 }}>
          <summary>{rep.hole}번 홀 {Object.entries(rep.deltas).filter(([, v]) => v).map(([k, v]) => `${playerName(r, k)} ${signed(v)}`).join(' · ') || '변동 없음'}</summary>
          <ul className="small" style={{ paddingLeft: 18 }}>{rep.lines.map((l, i) => <li key={i}><b>{label(l.slot)}</b> {l.text}</li>)}</ul>
          <div className="ledger num">{res.ledger.filter((e) => e.hole === rep.hole).map((e) => <div key={e.seq}><span className="mute">#{e.seq}</span><span>{acc(e.from)} → {acc(e.to)} · {e.note}</span><b>{G(e.amount)}</b></div>)}</div>
        </details>
      ))}
      {res.rngLog.length > 0 && <details className="adv"><summary>무작위 편성 기록</summary><ul className="small">{res.rngLog.map((x) => <li key={x.seedKey}>{x.hole}홀: {x.result.split(' vs ').map((t) => t.split('+').map((id) => playerName(r, id)).join('+')).join(' vs ')}</li>)}</ul></details>}
    </div>
  );
}
