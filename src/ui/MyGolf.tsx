import { useMemo, useState } from 'react';
import { useApp, G, copyText } from './common';
import { uid, emptyState, type AppState, type Group } from './store';
import { compute } from '../engine/engine';
import { GAMES_BY_ID, composeGames } from '../engine/catalog';
import { RULE_PRESETS } from '../lib/rules';
import { newDraft } from './rounds';
import { playerStats, achievements, guessMe } from '../lib/stats';
import { loadPrefs, savePrefs, type UiPrefs } from './prefs';

function StatsTab() {
  const { state } = useApp();
  const stats = useMemo(() => playerStats(state.rounds), [state.rounds]);
  const [who, setWho] = useState(() => guessMe(stats)?.name ?? '');
  const s = stats.find((x) => x.name === who) ?? stats[0];
  if (!s) return <div className="card mute">완료된 라운딩이 생기면 개인 기록·업적 배지·랭킹이 쌓입니다.</div>;
  const ach = achievements(s);
  const got = ach.filter((a) => a.got).length;
  const ranks: [string, string, (x: typeof s) => number, (x: typeof s) => string][] = [
    ['gold', '누적 GOLD', (x) => x.goldNet, (x) => `${x.goldNet >= 0 ? '+' : ''}${G(x.goldNet)}`],
    ['avg', '평균 타수(18홀)', (x) => (x.avg == null ? -999 : -x.avg), (x) => (x.avg == null ? '–' : `${x.avg}타`)],
    ['birdie', '버디 수', (x) => x.birdies, (x) => `${x.birdies}개`],
  ];
  return (
    <>
      <div className="card">
        <label className="small mute" htmlFor="who">골퍼 선택</label>
        <select id="who" value={s.name} onChange={(e) => setWho(e.target.value)}>{stats.map((x) => <option key={x.name}>{x.name}</option>)}</select>
        <div className="kpis num" style={{ marginTop: 12 }}>
          <div className="kpi"><b>{s.rounds}</b><span>라운딩</span></div>
          <div className="kpi"><b>{s.avg ?? '–'}</b><span>평균 타수</span></div>
          <div className="kpi"><b>{s.best ?? '–'}</b><span>베스트</span></div>
          <div className="kpi"><b>{s.wins}</b><span>우승</span></div>
          <div className="kpi"><b>{s.birdies}</b><span>버디</span></div>
          <div className="kpi"><b>{s.eagles}</b><span>이글</span></div>
          <div className="kpi"><b>{s.mvps}</b><span>MVP</span></div>
          <div className="kpi"><b>{s.goldNet >= 0 ? '+' : ''}{s.goldNet}</b><span>누적 GOLD</span></div>
        </div>
      </div>
      <div className="card">
        <h2>업적 배지 <span className="small mute num">{got}/{ach.length}</span></h2>
        <div className="achgrid">
          {ach.map((a) => <div key={a.id} className={`ach ${a.got ? 'on' : 'off'}`} aria-label={`${a.title} ${a.got ? '획득' : '미획득'}`}>
            <span className="ai" aria-hidden="true">{a.icon}</span><b>{a.title}</b><small>{a.got ? '✓ 획득' : a.progress ?? a.desc}</small>
          </div>)}
        </div>
      </div>
      {ranks.map(([k, title, key, fmt]) => (
        <div key={k} className="card">
          <h2>🏅 {title} 랭킹</h2>
          {stats.slice().sort((a, b) => key(b) - key(a)).slice(0, 5).map((x, i) => (
            <div key={x.name} className="rankrow num"><span className="rk">{i + 1}</span><span><b>{x.name}</b> <span className="small mute">{x.rounds}경기</span></span><b>{fmt(x)}</b></div>
          ))}
        </div>
      ))}
      <p className="small mute">같은 이름은 같은 사람으로 합산합니다. 평균·베스트는 18홀을 모두 친 경기만 계산합니다. GOLD는 가상 점수입니다.</p>
    </>
  );
}

function Settings() {
  const [p, setP] = useState<UiPrefs>(loadPrefs);
  const set = (q: Partial<UiPrefs>) => { const n = { ...p, ...q }; setP(n); savePrefs(n); };
  const Seg = <K extends keyof UiPrefs>({ k, opts }: { k: K; opts: [UiPrefs[K], string][] }) => (
    <div className="seg" role="radiogroup">{opts.map(([v, l]) => <button key={String(v)} role="radio" aria-checked={p[k] === v} className={p[k] === v ? 'on' : ''} onClick={() => set({ [k]: v } as Partial<UiPrefs>)}>{l}</button>)}</div>
  );
  return (
    <>
      <div className="card"><h2>테마</h2>
        <Seg k="theme" opts={[['auto', '자동'], ['light', '☀️ 야외 라이트'], ['dark', '🌙 다크 그린']]} />
        <p className="small mute">햇빛 아래에서는 '야외 라이트'가 가장 잘 보입니다. 자동은 휴대폰 설정을 따릅니다.</p>
      </div>
      <div className="card"><h2>글자 크기</h2><Seg k="text" opts={[['normal', '보통'], ['large', '크게']]} /></div>
      <div className="card"><h2>애니메이션</h2><Seg k="motion" opts={[['auto', '켜기'], ['reduce', '줄이기']]} />
        <p className="small mute">줄이면 버디 축하·시상식·순위 변동 효과가 움직임 없이 표시됩니다.</p>
      </div>
      <p className="small mute">화면 설정은 이 기기에만 저장되며 경기 기록과는 별도입니다.</p>
    </>
  );
}

export default function MyGolf() {
  const { sub, go } = useApp();
  const tab = sub || 'history';
  const tabs: [string, string][] = [['history', '지난 경기'], ['stats', '기록·배지'], ['groups', '우리 모임'], ['friends', '골프 친구'], ['courses', '골프장'], ['data', '데이터·개인정보'], ['settings', '화면 설정']];
  return (
    <>
      <header className="top"><h1>MY GOLF</h1></header>
      <div className="wrap">
        <div className="steps">{tabs.map(([k, l]) => <button key={k} className={`step ${tab === k ? 'on' : ''}`} onClick={() => go('my', k)}>{l}</button>)}</div>
        {tab === 'history' && <History />}
        {tab === 'groups' && <Groups />}
        {tab === 'friends' && <Friends />}
        {tab === 'courses' && <Courses />}
        {tab === 'data' && <Data />}
        {tab === 'stats' && <StatsTab />}
        {tab === 'settings' && <Settings />}
      </div>
    </>
  );
}

function History() {
  const { state, go, dispatch } = useApp();
  const rounds = state.rounds.filter((r) => r.status !== 'setup');
  const season = useMemo(() => {
    const m: Record<string, { name: string; gold: number; rounds: number; wins: number; strokes: number }> = {};
    for (const r of rounds.filter((x) => x.status === 'done')) {
      const res = compute(r.config, r.data);
      const top = Math.max(...r.data.players.map((p) => res.balances[p.id]));
      for (const p of r.data.players) {
        const k = p.name;
        m[k] ??= { name: p.name, gold: 0, rounds: 0, wins: 0, strokes: 0 };
        m[k].gold += res.balances[p.id] - r.config.startGold; m[k].rounds++; m[k].strokes += res.totals[p.id].gross;
        if (res.balances[p.id] === top) m[k].wins++;
      }
    }
    return Object.values(m).sort((a, b) => b.gold - a.gold);
  }, [rounds]);
  return (
    <>
      {season.length > 0 && <div className="card">
        <h2>시즌 랭킹 (누적 GOLD 성적)</h2>
        <table className="t num"><thead><tr><th>골퍼</th><th>경기</th><th>1위</th><th>평균타</th><th>누적</th></tr></thead><tbody>
          {season.map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.rounds}</td><td>{s.wins}</td><td>{Math.round(s.strokes / s.rounds)}</td><td>{s.gold >= 0 ? '+' : ''}{G(s.gold)}</td></tr>)}
        </tbody></table>
        <p className="small mute">각 라운딩의 GOLD는 해당 경기 성적으로만 보존되며, 다음 라운딩은 새로 시작합니다. 누적값은 명예 랭킹용입니다.</p>
      </div>}
      <div className="list">
        {rounds.length === 0 && <div className="card mute">아직 기록이 없습니다.</div>}
        {rounds.map((r) => {
          const res = compute(r.config, r.data);
          return <div key={r.id} className="li">
            <button style={{ all: 'unset', cursor: 'pointer' }} onClick={() => go('score', r.id)}>
              <b>{r.courseName || '라운딩'}</b> <span className="badge">{r.status === 'done' ? '완료' : '진행 중'}</span><br />
              <span className="small mute">{new Date(r.startedAt ?? r.createdAt).toLocaleDateString('ko-KR')} · {r.config.name} · {r.rules.official ? '공식 기록' : '친목 특례'}</span><br />
              <span className="small">{r.data.players.map((p) => `${p.name} ${G(res.balances[p.id])}`).join(' · ')}</span>
            </button>
            <button className="btn sm" onClick={() => { const d = newDraft(state, r); dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); go('game', 'setup'); }}>다시 하기</button>
          </div>;
        })}
      </div>
    </>
  );
}

function Groups() {
  const { state, dispatch, go } = useApp();
  const [edit, setEdit] = useState<Group | null>(null);
  const dna = (g: Group) => {
    const rs = state.rounds.filter((r) => r.groupId === g.id && r.status === 'done');
    const games: Record<string, number> = {};
    let strokes = 0, n = 0;
    for (const r of rs) {
      r.gameIds.forEach((id) => (games[id] = (games[id] ?? 0) + 1));
      const res = compute(r.config, r.data);
      r.data.players.forEach((p) => { strokes += res.totals[p.id].gross; n++; });
    }
    return { rounds: rs.length, avg: n ? Math.round(strokes / n) : null, top: Object.entries(games).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => GAMES_BY_ID[id]?.nameKo ?? id), courses: [...new Set(rs.map((r) => r.courseName).filter(Boolean))] };
  };
  return (
    <>
      <button className="btn primary" onClick={() => setEdit({ id: uid('g'), name: '새 모임', memberIds: [], defaultGames: ['skins_pool'], rulePreset: 'amateur', regular19: [], note: '' })}>+ 모임 만들기</button>
      {state.groups.map((g) => {
        const d = dna(g);
        return <div key={g.id} className="card">
          <div className="row between"><h2 style={{ margin: 0 }}>{g.name}</h2><button className="btn sm" onClick={() => setEdit(g)}>편집</button></div>
          <p className="small">멤버: {g.memberIds.map((id) => state.friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ') || '없음'}</p>
          <p className="small">우리 모임 골프 DNA · 라운딩 {d.rounds}회{d.avg ? ` · 평균 ${d.avg}타` : ''}{d.top.length ? ` · 자주 하는 게임 ${d.top.join(', ')}` : ''}{d.courses.length ? ` · 골프장 ${d.courses.join(', ')}` : ''}</p>
          <p className="small mute">기본 게임: {g.defaultGames.map((id) => GAMES_BY_ID[id]?.nameKo).join(' + ')} · 기본 룰: {RULE_PRESETS.find((p) => p.id === g.rulePreset)?.name} · 단골 19번 홀 {g.regular19.length}곳</p>
          <button className="btn gold" onClick={() => {
            const members = g.memberIds.map((id) => state.friends.find((f) => f.id === id)).filter(Boolean) as typeof state.friends;
            const d0 = newDraft(state);
            if (members.length >= 2) d0.data.players = members.slice(0, 4).map((m) => ({ ...m }));
            const preset = RULE_PRESETS.find((p) => p.id === g.rulePreset)!;
            d0.gameIds = g.defaultGames; d0.config = composeGames(g.defaultGames, { players: d0.data.players, holes: d0.data.holes, seed: d0.data.seed });
            d0.rules = { ...d0.rules, presetId: preset.id, choices: { ...preset.choices } }; d0.groupId = g.id;
            dispatch({ t: 'upsertRound', round: d0 }); dispatch({ t: 'setActive', id: d0.id }); go('game', 'setup');
          }}>원터치로 라운딩 준비</button>
        </div>;
      })}
      {edit && <div className="modal" role="dialog" aria-modal="true" onClick={() => setEdit(null)}><div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>모임 편집</h2>
        <label className="f">모임 이름<input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
        <h3>고정 멤버(골프 친구에서 선택, 최대 4명)</h3>
        <div className="events">{state.friends.map((f) => <button key={f.id} className={`chip ${edit.memberIds.includes(f.id) ? 'on' : ''}`} onClick={() => setEdit({ ...edit, memberIds: edit.memberIds.includes(f.id) ? edit.memberIds.filter((x) => x !== f.id) : [...edit.memberIds, f.id].slice(-4) })}>{f.name}</button>)}</div>
        {!state.friends.length && <p className="small mute">골프 친구 탭에서 먼저 친구를 추가하세요.</p>}
        <label className="f" style={{ marginTop: 8 }}>기본 게임<select value={edit.defaultGames[0]} onChange={(e) => setEdit({ ...edit, defaultGames: [e.target.value] })}>
          {Object.values(GAMES_BY_ID).filter((g) => g.implementation === 'engine').map((g) => <option key={g.id} value={g.id}>{g.nameKo}</option>)}</select></label>
        <label className="f" style={{ marginTop: 8 }}>기본 룰<select value={edit.rulePreset} onChange={(e) => setEdit({ ...edit, rulePreset: e.target.value })}>{RULE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="f" style={{ marginTop: 8 }}>메모(선호 룰·페널티·식당 취향)<textarea value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></label>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn primary grow" onClick={() => { dispatch({ t: 'upsertGroup', g: edit }); setEdit(null); }}>저장</button>
          <button className="btn ghost" onClick={() => { dispatch({ t: 'deleteGroup', id: edit.id }); setEdit(null); }}>삭제</button>
        </div>
      </div></div>}
    </>
  );
}

function Friends() {
  const { state, dispatch } = useApp();
  const [name, setName] = useState('');
  const [hc, setHc] = useState('18');
  return (
    <>
      <div className="card">
        <h2>골프 친구</h2>
        <div className="grid2"><label className="f">이름·닉네임<input type="text" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="f">게임 핸디캡<input type="number" value={hc} onChange={(e) => setHc(e.target.value)} /></label></div>
        <button className="btn primary" style={{ marginTop: 8 }} disabled={!name.trim()} onClick={() => { dispatch({ t: 'upsertFriend', p: { id: uid('p'), name: name.trim(), handicap: Number(hc) || 0 } }); setName(''); }}>추가</button>
      </div>
      <div className="list">{state.friends.map((f) => <div key={f.id} className="li"><span><b>{f.name}</b> <span className="small mute">핸디 {f.handicap}{f.recentScores?.length ? ` · 최근 ${f.recentScores.join(',')}` : ''}{f.style ? ` · ${f.style}` : ''}</span></span>
        <button className="btn sm ghost" onClick={() => dispatch({ t: 'deleteFriend', id: f.id })}>삭제</button></div>)}</div>
    </>
  );
}

function Courses() {
  const { state } = useApp();
  return (
    <div className="card">
      <h2>골프장</h2>
      <p className="small">국내 골프장 데이터베이스는 아직 연결되지 않았습니다. 공공데이터·공식 자료·제휴 데이터의 이용 조건 확인 후 연동할 예정이며, 그 전까지는 사용자가 직접 추가한 골프장만 표시합니다(실제 데이터처럼 임의 생성하지 않음).</p>
      <div className="list">{state.courses.map((c) => <div key={c.id} className="li"><span><b>{c.name}</b><br /><span className="small mute">파 {c.holes.reduce((s, h) => s + h.par, 0)} · {c.holes.length}홀 · 출처: {c.source} · {new Date(c.addedAt).toLocaleDateString('ko-KR')}</span></span></div>)}</div>
      {!state.courses.length && <p className="small mute">라운딩 설정 2단계에서 "이 골프장 저장"으로 추가하세요.</p>}
    </div>
  );
}

function Data() {
  const { state, dispatch, toast } = useApp();
  const [txt, setTxt] = useState('');
  const [arm, setArm] = useState(false);
  return (
    <>
      <div className="card">
        <h2>개인정보·위치정보</h2>
        <ul className="small" style={{ paddingLeft: 18 }}>
          <li>모든 기록은 이 기기의 브라우저 저장소에만 보관됩니다(서버 전송 없음).</li>
          <li>위치는 골프장 찾기·19번 홀 버튼을 누를 때만 1회 요청하고 저장하지 않습니다.</li>
          <li>성별은 참가자 전원 동의 시에만 팀 편성에 사용합니다. 나이·성별만으로 핸디캡을 부여하지 않습니다.</li>
          <li>GOLD는 가상 점수로 구매·환전·현금성 이전이 불가합니다. 출시 전 법률·앱스토어 정책 검토가 필요합니다(적법성을 보장하지 않음).</li>
        </ul>
      </div>
      <div className="card">
        <h2>백업·가져오기</h2>
        <div className="row">
          <button className="btn" onClick={async () => toast((await copyText(JSON.stringify(state))) ? '전체 데이터를 복사했습니다(백업)' : '복사가 차단되었습니다')}>전체 데이터 복사</button>
        </div>
        <label className="f" style={{ marginTop: 8 }}>붙여넣기(백업 또는 친구가 공유한 게임)<textarea value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
        <button className="btn primary" style={{ marginTop: 8 }} disabled={!txt.trim()} onClick={() => {
          try {
            const j = JSON.parse(txt);
            if (j.golfmateGame) { dispatch({ t: 'upsertGame', g: { id: uid('g'), name: j.name, desc: j.desc ?? '', config: j.config, baseGameIds: [], createdAt: Date.now() } }); toast('게임을 추가했습니다'); }
            else if (j.v === 2 && Array.isArray(j.rounds)) { dispatch({ t: 'replace', s: { ...emptyState(), ...(j as AppState) } }); toast('백업을 복원했습니다'); }
            else toast('알 수 없는 형식입니다');
            setTxt('');
          } catch { toast('JSON 형식이 올바르지 않습니다'); }
        }}>가져오기</button>
      </div>
      <div className="card">
        <h2>전체 삭제</h2>
        <button className="btn" style={{ color: 'var(--bad)' }} onClick={() => { if (!arm) { setArm(true); toast('한 번 더 누르면 모든 기록이 삭제됩니다'); return; } dispatch({ t: 'replace', s: emptyState() }); setArm(false); toast('삭제했습니다'); }}>{arm ? '정말 모두 삭제' : '모든 기록 삭제'}</button>
      </div>
    </>
  );
}
