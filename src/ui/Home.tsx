import { useApp, G, copyText } from './common';
import { newDraft } from './rounds';
import { compute } from '../engine/engine';
import { storageAvailable } from './store';

export default function Home() {
  const { state, dispatch, go, toast } = useApp();
  const playing = state.rounds.find((r) => r.status === 'playing');
  const done = state.rounds.filter((r) => r.status === 'done');
  const last = state.rounds.find((r) => r.status !== 'setup');

  const start = () => {
    const draft = state.rounds.find((r) => r.status === 'setup');
    if (draft) dispatch({ t: 'setActive', id: draft.id });
    else { const d = newDraft(state); dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); }
    go('game', 'setup');
  };
  const again = () => {
    if (!last) return;
    const d = newDraft(state, last);
    dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); go('game', 'setup');
    toast('지난 라운딩의 참가자·게임·룰을 불러왔습니다');
  };

  return (
    <>
      <section className="hero">
        <div className="row between"><span className="brand num" style={{ color: 'var(--gold)', fontWeight: 700, letterSpacing: '.02em' }}>GOLF MATE 2.0</span><span className="small" style={{ color: '#e6dcc4' }}>1번 홀부터 19번 홀까지</span></div>
        <h2>승부는 18홀까지,<br />우정은 19번 홀부터.</h2>
        <p>참가자 등록부터 게임·룰 결정까지 1분, 계산은 자동으로.</p>
        <svg className="scene" viewBox="0 0 360 120" aria-hidden="true">
          <defs>
            <linearGradient id="hill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2f7a57" /><stop offset="1" stopColor="#17543f" /></linearGradient>
            <radialGradient id="lamp" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#f3e3b8" stopOpacity=".9" /><stop offset="1" stopColor="#c9a96e" stopOpacity="0" /></radialGradient>
          </defs>
          <path d="M0 92 C70 64 140 70 200 84 S320 98 360 80 V120 H0Z" fill="url(#hill)" />
          <ellipse cx="150" cy="86" rx="62" ry="11" fill="#3f9a6c" /><ellipse cx="150" cy="84" rx="58" ry="8" fill="#56b483" opacity=".6" />
          <ellipse cx="166" cy="86" rx="4" ry="1.6" fill="#0b2a20" />
          <line x1="166" y1="86" x2="166" y2="30" stroke="#f7f2e6" strokeWidth="2" />
          <path d="M167 31 L196 39 L167 47Z" fill="#c9a96e" />
          <circle cx="118" cy="84" r="3.2" fill="#fff" />
          <circle cx="306" cy="44" r="34" fill="url(#lamp)" />
          <rect x="286" y="52" width="40" height="30" rx="3" fill="#0b2a20" /><path d="M280 54 L306 38 L332 54Z" fill="#0b2a20" />
          <rect x="294" y="60" width="9" height="9" fill="#f3e3b8" /><rect x="309" y="60" width="9" height="9" fill="#f3e3b8" />
          <text x="306" y="98" textAnchor="middle" fontSize="11" fill="#e6dcc4" fontFamily="Outfit, sans-serif">19th</text>
        </svg>
      </section>
      <div className="wrap">
        {!storageAvailable() && <div className="card lv-warn small">이 브라우저에서는 저장소를 사용할 수 없어 새로고침하면 기록이 사라질 수 있습니다.</div>}
        {playing ? (
          <button className="btn gold big" onClick={() => { dispatch({ t: 'setActive', id: playing.id }); go('score'); }}>
            진행 중 라운딩 이어하기 · {playing.currentHole}번 홀
          </button>
        ) : null}
        <button className="btn primary big" onClick={start}>오늘 라운딩 시작</button>
        <div className="tiles">
          <button className="tile" onClick={again} disabled={!last}>지난 라운딩 다시 하기<small>{last ? last.config.name : '기록 없음'}</small></button>
          <button className="tile" onClick={() => { start(); }}>골프장 자동 찾기<small>설정 2단계 GPS</small></button>
          <button className="tile" onClick={async () => toast((await copyText('GOLF MATE로 오늘 라운딩 게임·스코어를 같이 기록해요! 1번 홀부터 19번 홀까지 ⛳')) ? '초대 문구를 복사했습니다' : '복사가 차단되었습니다')}>친구 초대<small>초대 문구 복사</small></button>
          <button className="tile" onClick={start}>AI 게임 추천<small>공정·재미·편안 3안</small></button>
          <button className="tile" onClick={() => go('my', 'groups')}>우리 모임<small>{state.groups.length}개 모임 DNA</small></button>
          <button className="tile" onClick={() => go('game', 'workshop')}>게임 제작소<small>나만의 게임</small></button>
          <button className="tile" onClick={() => go('nineteen')}>19번 홀<small>맛집·귀가</small></button>
          <button className="tile" onClick={() => go('game')}>게임 도감<small>국내·해외 게임</small></button>
          <button className="tile" onClick={() => go('my', 'history')}>지난 경기 결과<small>{done.length}경기</small></button>
        </div>
        {done.slice(0, 3).map((r) => {
          const res = compute(r.config, r.data);
          const top = r.data.players.slice().sort((a, b) => res.balances[b.id] - res.balances[a.id])[0];
          return <button key={r.id} className="li" onClick={() => go('score', r.id)}>
            <span><b>{r.courseName || '라운딩'}</b> · {new Date(r.startedAt ?? r.createdAt).toLocaleDateString('ko-KR')}<br /><span className="small mute">{r.config.name}</span></span>
            <span className="small">1위 {top?.name} {G(res.balances[top?.id ?? ''] ?? 0)}</span>
          </button>;
        })}
        <p className="small mute" style={{ textAlign: 'center' }}>GOLD는 게임 내부 가상 점수입니다. 구매·환전·현금성 이전이 불가하며 실제 비용과 분리됩니다.</p>
      </div>
    </>
  );
}
