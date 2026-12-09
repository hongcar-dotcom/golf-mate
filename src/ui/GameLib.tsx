import { useMemo, useState } from 'react';
import { useApp, VBadge, copyText } from './common';
import { GAMES, GAMES_BY_ID, composeGames, type GameDef } from '../engine/catalog';
import { simulate, defaultHoles, validateConfig, penaltyRange } from '../engine/composer';
import { ConfigEditor } from './ConfigEditor';
import { uid } from './store';
import { newDraft } from './rounds';
import type { GameConfig, Player } from '../engine/types';

const CATS = ['전체', '개인전', '2:2 팀전', '특수 게임', '페널티', '보너스', '카드', '자체 창작'];
const SAMPLE: Player[] = [
  { id: 'A', name: 'A(핸디 8)', handicap: 8 }, { id: 'B', name: 'B(핸디 18)', handicap: 18 },
  { id: 'C', name: 'C(핸디 24)', handicap: 24 }, { id: 'D', name: 'D(핸디 30)', handicap: 30 },
];

export default function GameLib() {
  const { sub } = useApp();
  const [mode, setMode] = useState<'lib' | 'workshop'>(sub === 'workshop' ? 'workshop' : 'lib');
  return (
    <>
      <header className="top"><h1>GAME</h1></header>
      <div className="wrap">
        <div className="row" role="tablist">
          <button role="tab" aria-selected={mode === 'lib'} className={`chip ${mode === 'lib' ? 'on' : ''}`} onClick={() => setMode('lib')}>게임 도감</button>
          <button role="tab" aria-selected={mode === 'workshop'} className={`chip ${mode === 'workshop' ? 'on' : ''}`} onClick={() => setMode('workshop')}>나만의 게임 제작소</button>
        </div>
        {mode === 'lib' ? <Library /> : <Workshop />}
      </div>
    </>
  );
}

function Library() {
  const { state, dispatch, go } = useApp();
  const [cat, setCat] = useState('전체');
  const [q, setQ] = useState('');
  const [onlyEngine, setOnlyEngine] = useState(false);
  const [open, setOpen] = useState<GameDef | null>(null);
  const list = GAMES.filter((g) => (cat === '전체' || g.category === cat) && (!onlyEngine || g.implementation === 'engine')
    && (g.nameKo + g.nameEn + (g.aliases ?? []).join()).toLowerCase().includes(q.toLowerCase()));
  const engineN = GAMES.filter((g) => g.implementation === 'engine').length;
  return (
    <>
      <div className="card">
        <p className="small" style={{ marginTop: 0 }}>등록 {GAMES.length}개 · 계산 엔진 작동 <b>{engineN}개</b> · 설명 전용 {GAMES.length - engineN}개. "미검증"은 국내 통용 명칭이지만 공개 출처로 계산식을 확인하지 못한 게임으로, 모임 규칙에 맞게 조정해 사용하세요.</p>
        <input type="search" placeholder="게임 이름 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="steps" style={{ marginTop: 8 }}>{CATS.map((c) => <button key={c} className={`step ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
        <label className="check"><input type="checkbox" checked={onlyEngine} onChange={(e) => setOnlyEngine(e.target.checked)} /><span>계산 엔진 작동 게임만</span></label>
      </div>
      <div className="list">
        {list.map((g) => (
          <button key={g.id} className="li" onClick={() => setOpen(g)}>
            <span><b>{g.nameKo}</b> <VBadge v={g.verification} /> {g.implementation === 'description' && <span className="badge desc">설명 전용</span>}<br />
              <span className="small mute">{g.category} · {g.players} · 복잡도 {g.complexity}/5{g.nameEn && g.nameEn !== '—' ? ` · ${g.nameEn}` : ''}</span></span>
            <span className="small">›</span>
          </button>
        ))}
      </div>
      {open && <div className="modal" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <div className="row between"><h2 style={{ margin: 0, fontSize: 19 }}>{open.nameKo}</h2><button className="btn sm ghost" onClick={() => setOpen(null)}>닫기</button></div>
          <p className="small"><VBadge v={open.verification} /> {open.implementation === 'engine' ? <span className="badge v-official">계산 엔진 작동</span> : <span className="badge desc">설명 전용 — 계산 미지원</span>}</p>
          <table className="t small"><tbody>
            {([['영어명', open.nameEn], ['별칭', open.aliases?.join(', ')], ['기원·지역', open.origin], ['분류', open.category], ['인원', open.players], ['팀 구성', open.teamMethod], ['승리 조건', open.winCondition],
              ['홀별 계산', open.holeFormula], ['라운드 계산', open.roundFormula], ['핸디캡', open.handicap], ['동점', open.tie], ['이월', open.carry], ['보너스 호환', open.bonusCompat], ['페널티 호환', open.penaltyCompat],
              ['변동 제한', open.maxChange], ['계산 예시', open.example], ['추천 구성', open.recommendedFor], ['재미 요소', open.fun], ['실력차 적합성', open.skillGapFit]] as [string, string | undefined][])
              .filter(([, v]) => v).map(([k, v]) => <tr key={k}><td style={{ whiteSpace: 'normal', width: '32%' }} className="mute">{k}</td><td style={{ whiteSpace: 'normal', textAlign: 'left' }}>{v}</td></tr>)}
          </tbody></table>
          <h3>출처</h3>
          {open.sources.length ? <ul className="small" style={{ paddingLeft: 18 }}>{open.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> (확인 {s.checkedOn})</li>)}</ul>
            : <p className="small mute">{open.verification === 'original' ? 'GOLF MATE 자체 창작 프리셋' : '공개 출처 미확인 — 미검증 게임'}</p>}
          {open.implementation === 'engine' && <button className="btn primary big" onClick={() => {
            const d = newDraft(state);
            d.gameIds = [open.id];
            d.config = composeGames([open.id], { players: d.data.players, holes: d.data.holes, seed: d.data.seed });
            dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); go('game', 'setup');
          }}>이 게임으로 라운딩 시작</button>}
        </div>
      </div>}
    </>
  );
}

function Workshop() {
  const { state, dispatch, toast } = useApp();
  const holes = useMemo(() => defaultHoles(), []);
  const [name, setName] = useState('우리 모임 스페셜');
  const [desc, setDesc] = useState('');
  const [base, setBase] = useState<string[]>(['skins']);
  const [cfg, setCfg] = useState<GameConfig>(() => composeGames(['skins'], { players: SAMPLE, holes, seed: 'workshop' }));
  const [sim, setSim] = useState<ReturnType<typeof simulate> | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const engineGames = GAMES.filter((g) => g.implementation === 'engine');
  const errors = validateConfig(cfg, SAMPLE).filter((c) => c.level === 'error');
  return (
    <>
      <div className="card">
        <h2>나만의 게임 제작소</h2>
        <div className="grid2">
          <label className="f">게임 이름<input type="text" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="f">기본 게임<select value={base[0]} onChange={(e) => { const ids = [e.target.value]; setBase(ids); setCfg(composeGames(ids, { players: SAMPLE, holes, seed: 'workshop' })); setSim(null); }}>
            {engineGames.map((g) => <option key={g.id} value={g.id}>{g.nameKo}</option>)}
          </select></label>
        </div>
        <label className="f" style={{ marginTop: 8 }}>설명<input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="예: 스킨스 + 오빠삼삼해, 버디 5G" /></label>
      </div>
      <div className="card">
        <h2>규칙 조합</h2>
        <ConfigEditor config={cfg} players={SAMPLE} holes={holes} seed="workshop" onChange={(c) => { setCfg(c); setSim(null); }} />
      </div>
      <div className="card">
        <h2>가상 스코어 시뮬레이션</h2>
        <p className="small mute">핸디캡 8·18·24·30 골퍼 4명이 200라운드를 친다고 가정한 결정론적 시뮬레이션(같은 설정 → 같은 결과).</p>
        <button className="btn" disabled={errors.length > 0} onClick={() => setSim(simulate({ ...cfg, slots: cfg.slots.filter((s) => s.comp.kind !== 'teamMatch' || s.comp.team.scheme !== 'manual') }, SAMPLE, holes, 200, name))}>시뮬레이션 실행</button>
        {sim && <table className="t num" style={{ marginTop: 8 }}><thead><tr><th>골퍼</th><th>최저</th><th>평균</th><th>최고</th></tr></thead><tbody>
          {sim.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.min}G</td><td>{s.avg}G</td><td>{s.max}G</td></tr>)}</tbody></table>}
        <p className="small mute">1인 최대 페널티: 홀당 {penaltyRange(cfg).perHoleMax}G</p>
      </div>
      <div className="row">
        <button className="btn primary grow" disabled={errors.length > 0 || !name.trim()} onClick={() => {
          const id = editId ?? uid('g');
          dispatch({ t: 'upsertGame', g: { id, name: name.trim(), desc, config: { ...cfg, name: name.trim() }, baseGameIds: base, createdAt: Date.now() } });
          setEditId(id); toast('게임을 저장했습니다 — 라운딩 설정의 빠른 시작에 표시됩니다');
        }}>게임 저장</button>
        <button className="btn" onClick={async () => toast((await copyText(JSON.stringify({ golfmateGame: 1, name, desc, config: cfg }))) ? '게임 설정을 복사했습니다 — 친구가 MY GOLF > 데이터 가져오기로 추가할 수 있습니다' : '복사가 차단되었습니다')}>친구에게 공유</button>
      </div>
      {state.customGames.length > 0 && <div className="card">
        <h2>내가 만든 게임</h2>
        <div className="list">{state.customGames.map((g) => <div key={g.id} className="li">
          <span><b>{g.name}</b><br /><span className="small mute">{g.desc || g.config.slots.map((s) => s.label).join(' + ')}</span></span>
          <span className="row">
            <button className="btn sm" onClick={() => { setEditId(g.id); setName(g.name); setDesc(g.desc); setBase(g.baseGameIds); setCfg(g.config); setSim(null); }}>수정</button>
            <button className="btn sm ghost" onClick={() => dispatch({ t: 'deleteGame', id: g.id })}>삭제</button>
          </span>
        </div>)}</div>
        <p className="small mute">커뮤니티 공유(검수·동의 절차)는 서버 연동 후 제공 예정입니다.</p>
      </div>}
      {GAMES_BY_ID[base[0]] && <p className="small mute">기본 게임: {GAMES_BY_ID[base[0]].nameKo} ({GAMES_BY_ID[base[0]].verification === 'original' ? 'GOLF MATE 창작' : '기존 게임'}). 사용자가 만든 게임은 "사용자 정의 게임"으로 표시됩니다.</p>}
    </>
  );
}
