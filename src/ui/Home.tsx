import { useMemo } from 'react';
import { useApp, G, copyText, Icon } from './common';
import { newDraft } from './rounds';
import { compute } from '../engine/engine';
import { storageAvailable } from './store';
import { playerStats, guessMe } from '../lib/stats';

/** 평균 타수 흐름(최근 10경기) — 낮을수록 좋으므로 위쪽이 좋은 점수 */
function Trend({ scores }: { scores: number[] }) {
  const s = scores.slice(-10);
  if (s.length < 2) return <p className="small mute" style={{ margin: 0 }}>18홀 기록이 2경기 이상 쌓이면 타수 흐름 그래프가 나타납니다.</p>;
  const W = 320, H = 96, P = 12;
  const lo = Math.min(...s) - 2, hi = Math.max(...s) + 2;
  const x = (i: number) => P + (i * (W - 2 * P)) / (s.length - 1);
  const y = (v: number) => P + ((v - lo) * (H - 2 * P)) / (hi - lo);
  const d = s.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`최근 ${s.length}경기 타수: ${s.join(', ')}`}>
      <path className="ta" d={`${d} L${x(s.length - 1)} ${H} L${x(0)} ${H}Z`} />
      <path className="tl" d={d} />
      {s.map((v, i) => <g key={i}><circle className="tp" cx={x(i)} cy={y(v)} r={i === s.length - 1 ? 5 : 3.5} />
        {(i === s.length - 1 || v === Math.min(...s)) && <text x={x(i)} y={y(v) - 9} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor" fontFamily="Outfit, sans-serif">{v}</text>}</g>)}
    </svg>
  );
}

export default function Home() {
  const { state, dispatch, go, toast, openJoin } = useApp();
  const playing = state.rounds.find((r) => r.status === 'playing');
  const done = state.rounds.filter((r) => r.status === 'done');
  const last = state.rounds.find((r) => r.status !== 'setup');
  const stats = useMemo(() => playerStats(state.rounds), [state.rounds]);
  const me = guessMe(stats);

  const start = () => {
    // 새 라운딩은 항상 빈 설정부터(시작 안 한 이전 설정은 정리)
    for (const r of state.rounds) if (r.status === 'setup') dispatch({ t: 'deleteRound', id: r.id });
    const d = newDraft(state); dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id });
    go('game', 'setup');
  };
  // 바로가기(골프장·AI 추천)는 작성 중인 설정이 있으면 이어서
  const resume = () => {
    const draft = state.rounds.find((r) => r.status === 'setup');
    if (draft) { dispatch({ t: 'setActive', id: draft.id }); go('game', 'setup'); } else start();
  };
  const again = () => {
    if (!last) return;
    const d = newDraft(state, last);
    dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); go('game', 'setup');
    toast('지난 라운딩의 참가자·게임·룰을 불러왔습니다');
  };
  const invite = async () => toast((await copyText('GOLF MATE로 오늘 라운딩 게임·스코어를 같이 기록해요! 1번 홀부터 19번 홀까지 ⛳')) ? '초대 문구를 복사했습니다' : '복사가 차단되었습니다');

  const live = playing ? (() => {
    const res = compute(playing.config, playing.data);
    const ids = playing.data.players.map((p) => p.id);
    const lead = ids.slice().sort((a, b) => (res.balances[b] ?? 0) - (res.balances[a] ?? 0))[0];
    const n = playing.data.holes.length;
    const doneHoles = playing.data.holes.filter((h) => ids.every((id) => playing.data.inputs[h.number]?.scores[id]?.strokes != null)).length;
    return { lead: playing.data.players.find((p) => p.id === lead), gold: res.balances[lead] ?? 0, n, doneHoles };
  })() : null;

  const quick: { icon: Parameters<typeof Icon>[0]['name']; label: string; on: () => void; off?: boolean }[] = [
    { icon: 'replay', label: '지난 라운딩 다시', on: again, off: !last },
    { icon: 'gps', label: '골프장 찾기', on: resume },
    { icon: 'spark', label: 'AI 게임 추천', on: resume },
    { icon: 'invite', label: '친구 초대', on: invite },
    { icon: 'group', label: `우리 모임 ${state.groups.length}`, on: () => go('my', 'groups') },
    { icon: 'tool', label: '게임 제작소', on: () => go('game', 'workshop') },
    { icon: 'book', label: '게임 도감', on: () => go('game') },
    { icon: 'trophy', label: '기록·배지', on: () => go('my', 'stats') },
  ];

  return (
    <div className="dash">
      <header className="dhead">
        <span className="brand">GOLF MATE</span>
        <button className="ibtn" aria-label="화면 설정" onClick={() => go('my', 'settings')}><Icon name="gear" /></button>
      </header>
      <section className="dhero">
        <p className="sub" style={{ margin: 0 }}>{me ? `${me.name}님, 오늘도 굿샷!` : '1번 홀부터 19번 홀까지'}</p>
        <h1>승부는 18홀까지,<br />우정은 19번 홀부터.</h1>
        {playing && live && (
          <div className="livecard" aria-label="진행 중 라운딩">
            <div className="lrow"><span className="live"><i />LIVE</span><span className="small">{playing.courseName || playing.config.name}</span></div>
            <div className="lrow">
              <span className="lhole num">{playing.currentHole}<small>번 홀</small></span>
              {live.lead && <span className="num" style={{ textAlign: 'right' }}>1위 <b>{live.lead.name}</b><br /><b style={{ fontSize: 20 }}>{G(live.gold)}</b></span>}
            </div>
            <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={live.n} aria-valuenow={live.doneHoles} aria-label={`${live.doneHoles}/${live.n}홀 입력`}><i style={{ width: `${(live.doneHoles / live.n) * 100}%` }} /></div>
          </div>
        )}
        {playing
          ? <button className="cta" onClick={() => { dispatch({ t: 'setActive', id: playing.id }); go('score'); }}><Icon name="play" />이어서 스코어 입력</button>
          : <button className="cta" onClick={start}><Icon name="play" />오늘 라운딩 시작</button>}
        {playing && <button className="cta sec" onClick={start}>새 라운딩 준비</button>}
        <button className="cta sec" onClick={() => openJoin?.()}>🔑 코드로 참가 · 동반자 방 들어가기</button>
      </section>
      <div className="wrap">
        {!storageAvailable() && <div className="card lv-warn small">이 브라우저에서는 저장소를 사용할 수 없어 새로고침하면 기록이 사라질 수 있습니다.</div>}

        {me && <>
          <div className="sectit"><h2>{me.name}님의 기록</h2><button onClick={() => go('my', 'stats')}>전체 보기 ›</button></div>
          <div className="kpis num">
            <div className="kpi"><b>{me.avg ?? '–'}</b><span>평균 타수</span></div>
            <div className="kpi"><b>{me.best ?? '–'}</b><span>베스트</span></div>
            <div className="kpi"><b>{me.birdies}</b><span>버디</span></div>
            <div className="kpi"><b>{me.wins}</b><span>우승</span></div>
          </div>
          <div className="card trend"><h2 style={{ marginBottom: 4 }}>타수 흐름</h2><Trend scores={me.scores} /></div>
        </>}

        <div className="sectit"><h2>바로가기</h2></div>
        <div className="qgrid">
          {quick.map((q) => <button key={q.label} className="qbtn" onClick={q.on} disabled={q.off}><span className="qi"><Icon name={q.icon} /></span>{q.label}</button>)}
        </div>

        <div className="sectit"><h2>최근 경기</h2><button onClick={() => go('my', 'history')}>전체 {done.length}경기 ›</button></div>
        {done.length === 0 && <div className="card mute small">완료된 라운딩이 여기에 표시됩니다.</div>}
        {done.slice(0, 3).map((r) => {
          const res = compute(r.config, r.data);
          const top = r.data.players.slice().sort((a, b) => res.balances[b.id] - res.balances[a.id])[0];
          const d = new Date(r.startedAt ?? r.createdAt);
          return <button key={r.id} className="rcard" onClick={() => go('score', r.id)}>
            <span className="rdate num">{d.getDate()}<small>{d.getMonth() + 1}월</small></span>
            <span><b>{r.courseName || '라운딩'}</b><br /><span className="small mute">{r.config.name}</span></span>
            <span className="small num" style={{ textAlign: 'right' }}>🏆 {top?.name}<br /><b>{G(res.balances[top?.id ?? ''] ?? 0)}</b></span>
          </button>;
        })}
        <button className="btn" onClick={() => go('nineteen')}>🍻 19번 홀 · 맛집·귀가</button>
        <p className="small mute" style={{ textAlign: 'center' }}>GOLD는 게임 내부 가상 점수입니다. 구매·환전·현금성 이전이 불가하며 실제 비용과 분리됩니다.</p>
      </div>
    </div>
  );
}
