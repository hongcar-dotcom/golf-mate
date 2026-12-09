import { useEffect, useMemo, useState } from 'react';
import { useApp, VBadge } from './common';
import { uid, type SavedRound } from './store';
import { newDraft, playerColor, isDefaultName, finalizeName, parseHandicap, parseRecentScores, recentAverage } from './rounds';
import { ConfigEditor } from './ConfigEditor';
import { GAMES, GAMES_BY_ID, composeGames } from '../engine/catalog';
import { validateConfig, defaultHoles, DEFAULT_PARS_72 } from '../engine/composer';
import { FALLBACK_SI } from '../engine/scoring';
import { recommend, suggestPrediction, estimateHandicap, type Relation, type Situation } from '../lib/recommend';
import { RULE_ITEMS, RULE_PRESETS, isOfficialRecord, maxStrokesFromRules, ruleSummary } from '../lib/rules';
import { getLocation, mapLinks } from '../lib/nineteen';
import type { Player } from '../engine/types';
import { RuleCard } from './RuleCard';

const STEPS = ['참가자', '골프장', '게임', '오늘의 룰', '시작'];
const STYLES = ['진검승부형', '승부욕 강한형', '전략형', '명랑골프형', '접대골프형', '실력향상형', '초보골퍼', '친목형'];
const QUICK = [
  { ids: ['skins_pool'], title: '한국 클래식 스킨스', sub: '400G 풀 · 홀당 20G · 니어리스트' },
  { ids: ['369'], title: '369 개인전', sub: '3홀 구간 30/20/10G' },
  { ids: ['team_skins'], title: '2:2 팀 스킨스', sub: '베스트볼 · 기여도 배분' },
  { ids: ['rot3', 'nearest'], title: '3홀 파트너 교체', sub: '모두와 2번씩 한 팀' },
  { ids: ['skins', 'oppa33h'], title: '스킨스 + 오빠삼삼해', sub: '가장 대중적인 조합' },
  { ids: ['gm_boss_fun', 'honest'], title: '사장님 명랑골프', sub: '부담 적은 보호 모드' },
];

export default function Setup() {
  const { state, dispatch, go, toast } = useApp();
  const draft = state.rounds.find((r) => r.id === state.activeRoundId && r.status === 'setup');
  useEffect(() => {
    if (!draft) { const d = newDraft(state); dispatch({ t: 'upsertRound', round: d }); dispatch({ t: 'setActive', id: d.id }); }
  }, [draft]); // eslint-disable-line
  const [step, setStep] = useState(0);
  const [armCancel, setArmCancel] = useState(false);
  const go2 = (i: number) => {
    setStep(i); window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => document.querySelectorAll('.steps .step')[i]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }), 50);
  };
  if (!draft) return null;
  const r = draft;
  const upd = (patch: Partial<SavedRound>) => dispatch({ t: 'upsertRound', round: { ...r, ...patch } });
  const rebuild = (ids: string[], players = r.data.players, holes = r.data.holes, extra: Partial<SavedRound> = {}) =>
    upd({ gameIds: ids, config: composeGames(ids, { players, holes, seed: r.data.seed }), ...extra, data: { ...r.data, players, holes } });

  const errors = validateConfig(r.config, r.data.players).filter((c) => c.level === 'error');
  const allAgreed = r.data.players.every((p) => r.rules.agreedBy.includes(p.id));

  return (
    <>
      <header className="top"><h1><span className="brand">GOLF MATE</span> · 오늘 라운딩</h1>
        <button onClick={() => { if (armCancel) { dispatch({ t: 'deleteRound', id: r.id }); go('home'); } else { setArmCancel(true); toast('한 번 더 누르면 설정을 취소합니다'); setTimeout(() => setArmCancel(false), 3000); } }}>{armCancel ? '정말 취소' : '취소'}</button></header>
      <div className="wrap">
        <div className="steps" role="tablist">
          {STEPS.map((s, i) => <button key={s} role="tab" aria-selected={i === step} className={`step ${i === step ? 'on' : i < step ? 'done' : ''}`} onClick={() => go2(i)}>{i < step ? '✓' : i + 1}. {s}</button>)}
        </div>
        {step === 0 && <PlayersStep r={r} upd={upd} rebuild={rebuild} />}
        {step === 1 && <CourseStep r={r} upd={upd} rebuild={rebuild} />}
        {step === 2 && <GameStep r={r} upd={upd} rebuild={rebuild} />}
        {step === 3 && <RulesStep r={r} upd={upd} />}
        {step === 4 && (
          <div className="card">
            <h2>시작 전 확인</h2>
            <RuleCard r={r} />
            <ul className="check-list" style={{ marginTop: 12 }}>
              {errors.map((e, i) => <li key={i} className="lv-error">{e.text}</li>)}
              {!allAgreed && <li className="lv-warn">모든 참가자의 룰 동의가 필요합니다. <button className="btn sm" style={{ marginLeft: 6 }} onClick={() => go2(3)}>동의하러 가기</button></li>}
              {!r.courseName && <li className="lv-info">골프장 이름이 비어 있습니다(선택).</li>}
              <li className="lv-info">시작 후에는 게임 규칙·예상 스코어를 변경할 수 없습니다.</li>
            </ul>
            <button className="btn primary big" style={{ marginTop: 12 }} disabled={errors.length > 0 || !allAgreed}
              onClick={() => {
                const now = Date.now();
                upd({ status: 'playing', startedAt: now, currentHole: r.data.holes[0].number,
                  config: { ...r.config, maxStrokes: r.config.maxStrokes ?? maxStrokesFromRules(r.rules.choices) },
                  rules: { ...r.rules, agreedAt: now, official: isOfficialRecord(r.rules.choices) },
                  audit: [...r.audit, { at: now, by: 'host', action: '라운딩 시작', detail: `규칙 v${r.rules.version} · 게임 ${r.config.ruleVersion} · 시드 ${r.data.seed}` }] });
                go('score');
              }}>라운딩 시작</button>
          </div>
        )}
        <div className="wizbar">
          <button className="btn" disabled={step === 0} onClick={() => go2(step - 1)}>← 이전</button>
          <span className="wizdots" aria-hidden>{STEPS.map((_, i) => <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />)}</span>
          {step < 4 ? <button className="btn gold" onClick={() => { go2(step + 1); if (step === 2 && errors.length) toast('게임 설정에 수정할 항목이 있습니다'); }}>다음: {STEPS[step + 1]} →</button>
            : <span style={{ minWidth: 80 }} />}
        </div>
      </div>
    </>
  );
}

type StepProps = { r: SavedRound; upd: (p: Partial<SavedRound>) => void; rebuild: (ids: string[], players?: Player[], holes?: SavedRound['data']['holes'], extra?: Partial<SavedRound>) => void };
function PlayerTile({ p, i, canDelete, consentGender, edit, onDelete, onSave }: {
  p: Player; i: number; canDelete: boolean; consentGender: boolean;
  edit: (x: Partial<Player>) => void; onDelete: () => void; onSave: () => void;
}) {
  const [hcp, setHcp] = useState<string | null>(null); // 입력 중인 핸디캡 문자열
  const [more, setMore] = useState(false);
  // 최근 스코어 3칸: 입력 중(예: '9')에도 숫자가 지워지지 않도록 칸별 문자열로 보관
  const [rs, setRs] = useState<string[]>(() => [0, 1, 2].map((k) => (p.recentScores?.[k] != null ? String(p.recentScores[k]) : '')));
  const setScoreAt = (k: number, v: string) => {
    const next = rs.map((x, j) => (j === k ? v.replace(/[^0-9]/g, '').slice(0, 3) : x));
    setRs(next);
    const scores = parseRecentScores(next);
    const prev = p.recentScores ?? [];
    if (scores.length !== prev.length || scores.some((x, j) => x !== prev[j]))
      edit({ recentScores: scores, ...(scores.length ? { handicap: estimateHandicap({ ...p, recentScores: scores }) } : {}) });
    if (next[k].length === 3 || (next[k].length === 2 && Number(next[k]) > 50)) {
      const el = document.querySelector<HTMLInputElement>(`[aria-label="${p.name} 최근 ${k + 2}번째 스코어"]`);
      if (k < 2 && el && !el.value) el.focus();
    }
  };
  const avg = recentAverage(p.recentScores);
  const commitHcp = () => { if (hcp !== null) { edit({ handicap: parseHandicap(hcp, p.handicap) }); setHcp(null); } };
  const bump = (d: number) => edit({ handicap: Math.max(0, Math.min(54, p.handicap + d)) });
  return (
    <div className={`ptile ${i % 4 === 2 ? 'yellow-fix' : ''}`} style={{ ['--pc' as string]: playerColor(i) }}>
      <div className="ptop"><span className="pno">{i + 1}</span>
        <span className="row" style={{ gap: 2 }}>
          <button className="icon" aria-label={`${p.name} 친구로 저장`} title="친구 저장" onClick={onSave}>☆</button>
          {canDelete && <button className="icon" aria-label={`${p.name} 삭제`} title="삭제" onClick={onDelete}>✕</button>}
        </span>
      </div>
      <input className="pname" type="text" aria-label={`참가자 ${i + 1} 이름`} placeholder={`골퍼${i + 1}`} enterKeyHint="next" autoComplete="off"
        value={isDefaultName(p.name) ? '' : p.name}
        onChange={(e) => edit({ name: e.target.value })}
        onBlur={(e) => { const v = finalizeName(e.target.value, i); if (v !== p.name) edit({ name: v }); }} />
      <div className="phcp">
        <button className="hb" aria-label={`${p.name} 핸디캡 1 줄이기`} onClick={() => bump(-1)}>−</button>
        <label className="hv"><span>핸디</span>
          <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`${p.name} 핸디캡`} maxLength={2}
            value={hcp ?? String(p.handicap)} placeholder={String(p.handicap)}
            onFocus={() => setHcp('')} onChange={(e) => setHcp(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={commitHcp} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        </label>
        <button className="hb" aria-label={`${p.name} 핸디캡 1 늘리기`} onClick={() => bump(1)}>+</button>
      </div>
      <div className="precent">
        <span className="small mute">최근 3경기 스코어</span>
        <div className="pscores">
          {[0, 1, 2].map((k) => <input key={k} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} enterKeyHint={k < 2 ? 'next' : 'done'}
            aria-label={`${p.name} 최근 ${k + 1}번째 스코어`} placeholder="—" value={rs[k]}
            onChange={(e) => setScoreAt(k, e.target.value)} />)}
        </div>
        <div className="pavg">평균 <b className="num">{avg == null ? '—' : avg.toFixed(1)}</b>{avg == null && <span className="small mute"> (미입력)</span>}</div>
      </div>
      <button className="pmore" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '접기 ▲' : '상세 설정 ▼'}</button>
      {more && <div className="pdetail">
        <label className="f">골프 성향<select value={p.style ?? ''} onChange={(e) => edit({ style: e.target.value })}><option value="">선택 안 함</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</select></label>
        {consentGender && <label className="f">성별<select value={p.gender ?? ''} onChange={(e) => edit({ gender: (e.target.value || null) as Player['gender'] })}><option value="">미입력</option><option value="M">남</option><option value="F">여</option></select></label>}
        <span className="small mute">핸디는 게임용 간편값(공식 WHS 아님). 최근 스코어를 넣으면 평균−72로 자동 추정됩니다.</span>
      </div>}
    </div>
  );
}

const PLAYER_DEPENDENT = new Set(['target', 'pro_am', 'gm_100_revolt', 'mvw', 'mixed']);

function PlayersStep({ r, upd, rebuild }: StepProps) {
  const { state, dispatch } = useApp();
  const ps = r.data.players;
  const setPlayers = (players: Player[]) => rebuild(r.gameIds, players);
  const edit = (i: number, p: Partial<Player>) => {
    const next = ps.map((x, j) => (j === i ? { ...x, ...p } : x));
    const structural = 'id' in p || (('handicap' in p || 'gender' in p) && r.gameIds.some((g) => PLAYER_DEPENDENT.has(g)));
    if (structural) setPlayers(next); else upd({ data: { ...r.data, players: next } });
  };
  return (
    <div className="card">
      <h2>참가자 ({ps.length}명)</h2>
      {state.groups.length > 0 && <div className="row" style={{ marginBottom: 8 }}>
        {state.groups.map((g) => <button key={g.id} className="chip" onClick={() => {
          const members = g.memberIds.map((id) => state.friends.find((f) => f.id === id)).filter(Boolean) as Player[];
          if (members.length >= 2) { rebuild(g.defaultGames.length ? g.defaultGames : r.gameIds, members.slice(0, 4).map((m) => ({ ...m }))); upd({ groupId: g.id }); }
        }}>모임: {g.name}</button>)}
      </div>}
      {state.friends.length > 0 && <div className="events" style={{ marginBottom: 10 }}>
        {state.friends.filter((f) => !ps.some((p) => p.id === f.id)).slice(0, 12).map((f) => <button key={f.id} className="chip" onClick={() => {
          if (ps.length < 4) setPlayers([...ps, { ...f }]);
          else { const i = ps.findIndex((p) => isDefaultName(p.name)); if (i >= 0) edit(i, { ...f }); }
        }}>+ {f.name}</button>)}
      </div>}
      <div className="pgrid">
        {ps.map((p, i) => <PlayerTile key={p.id} p={p} i={i} canDelete={ps.length > 2} consentGender={r.consentGender}
          edit={(x) => edit(i, x)} onDelete={() => setPlayers(ps.filter((_, j) => j !== i))} onSave={() => dispatch({ t: 'upsertFriend', p: { ...p } })} />)}
        {ps.length < 4 && <button className="ptile add" style={{ ['--pc' as string]: playerColor(ps.length) }}
          onClick={() => setPlayers([...ps, { id: uid('p'), name: `골퍼${ps.length + 1}`, handicap: 18 }])}><span className="plus">+</span>참가자 추가</button>}
      </div>
      <p className="small mute" style={{ margin: '8px 2px 0' }}>이름·핸디캡 칸을 누르면 기본값이 지워져 바로 입력됩니다. 핸디캡은 − / + 로도 조절할 수 있어요.</p>
      <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={r.consentGender} onChange={(e) => upd({ consentGender: e.target.checked })} />
        <span className="small">팀 편성(혼성·남녀 대결)에 성별을 사용하는 데 참가자 전원이 동의했습니다. 체크하지 않으면 성별을 입력·사용하지 않습니다.</span></label>
    </div>
  );
}

function CourseStep({ r, upd, rebuild }: StepProps) {
  const { state, dispatch, toast } = useApp();
  const [gps, setGps] = useState<string | null>(null);
  const [useSI, setUseSI] = useState(r.data.holes.some((h) => h.si != null));
  const holes = r.data.holes;
  const setHoles = (hs: typeof holes) => rebuild(r.gameIds, r.data.players, hs);
  return (
    <div className="card">
      <h2>골프장</h2>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className={`chip ${r.mode === 'field' ? 'on' : ''}`} onClick={() => upd({ mode: 'field' })}>필드</button>
        <button className={`chip ${r.mode === 'screen' ? 'on' : ''}`} onClick={() => upd({ mode: 'screen' })}>스크린골프</button>
      </div>
      <label className="f">골프장 이름<input type="text" list="courses" value={r.courseName} placeholder="직접 입력 또는 저장된 골프장 선택"
        onChange={(e) => {
          const c = state.courses.find((x) => x.name === e.target.value);
          if (c) rebuild(r.gameIds, r.data.players, c.holes.map((h) => ({ ...h })), { courseName: c.name, courseId: c.id });
          else upd({ courseName: e.target.value, courseId: undefined });
        }} /></label>
      <datalist id="courses">{state.courses.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn sm" onClick={async () => {
          try { const loc = await getLocation(); setGps(`현재 위치 확인됨(정확도 약 ${Math.round(loc.accuracy)}m). 국내 골프장 DB가 아직 연결되지 않아 자동 추천은 제공하지 못합니다 — 지도에서 주변 골프장을 확인한 뒤 이름을 입력하세요.`); }
          catch (e) { setGps((e as Error).message); }
        }}>골프장 자동 찾기(GPS)</button>
        <a className="btn sm" href={mapLinks('골프장')[0].url} target="_blank" rel="noreferrer">지도에서 주변 골프장</a>
      </div>
      {gps && <p className="small mute">{gps}</p>}
      <h3>홀 정보 {r.courseId ? <span className="badge">저장된 골프장</span> : <span className="badge v-kr-unverified">기본 파72 배치 — 실제 코스와 다를 수 있음</span>}</h3>
      <p className="small mute" style={{ margin: '0 0 6px' }}>홀을 누르면 파가 3 → 4 → 5 순서로 바뀝니다.</p>
      {[holes.slice(0, 9), holes.slice(9)].filter((x) => x.length).map((half, hi) => (
        <div key={hi} className="pargrid">
          <span className="parlabel">{hi === 0 ? '전반' : '후반'}<b className="num">{half.reduce((s2, h) => s2 + h.par, 0)}</b></span>
          {half.map((h) => {
            const i = holes.indexOf(h);
            return <button key={h.number} className={`parbtn p${h.par}`} aria-label={`${h.number}번 홀 파 ${h.par}`}
              onClick={() => setHoles(holes.map((x, j) => (j === i ? { ...x, par: x.par >= 5 ? 3 : x.par + 1 } : x)))}>
              <small>{h.number}</small><b className="num">{h.par}</b></button>;
          })}
        </div>
      ))}
      {useSI && <div className="scroll"><table className="t num">
        <thead><tr><th>홀</th>{holes.map((h) => <th key={h.number}>{h.number}</th>)}</tr></thead>
        <tbody>
          <tr><td>SI</td>{holes.map((h, i) => <td key={h.number}><input aria-label={`${h.number}번 홀 핸디캡`} type="number" inputMode="numeric" style={{ minHeight: 40, width: 48, padding: 2 }} value={h.si ?? ''}
            onChange={(e) => setHoles(holes.map((x, j) => (j === i ? { ...x, si: e.target.value === '' ? null : Number(e.target.value) } : x)))} /></td>)}</tr>
        </tbody>
      </table></div>}
      <p className="small mute">합계 파 {holes.reduce((s, h) => s + h.par, 0)}. {useSI ? '' : `홀 핸디캡(SI) 미입력 시 네트 계산은 임시 배분(${FALLBACK_SI.slice(0, 4).join(',')}…)을 사용합니다.`}</p>
      <div className="row">
        <label className="check"><input type="checkbox" checked={useSI} onChange={(e) => setUseSI(e.target.checked)} /><span>홀 핸디캡(SI) 입력</span></label>
        <button className="btn sm ghost" onClick={() => setHoles(defaultHoles(DEFAULT_PARS_72))}>기본값</button>
        <button className="btn sm" disabled={!r.courseName.trim()} onClick={() => {
          const id = r.courseId ?? uid('c');
          dispatch({ t: 'upsertCourse', c: { id, name: r.courseName.trim(), region: '', holes: holes.map((h) => ({ ...h })), source: '사용자 입력', addedAt: Date.now() } });
          upd({ courseId: id }); toast('골프장을 내 목록에 저장했습니다(사용자 입력 데이터)');
        }}>이 골프장 저장</button>
      </div>
    </div>
  );
}

function GameStep({ r, upd, rebuild }: StepProps) {
  const { state } = useApp();
  const [mode, setMode] = useState<'quick' | 'ai' | 'custom'>('quick');
  const [sit, setSit] = useState<Situation>({ relation: 'friends', competitive: 'mid', dinner: true, drinking: false });
  const recs = useMemo(() => recommend(r.data.players, sit), [r.data.players, sit]);
  const n = r.data.players.length;
  const hasHonest = r.config.slots.some((s) => s.comp.kind === 'honestJohn');
  const [q, setQ] = useState('');
  return (
    <>
      <div className="card">
        <h2>오늘의 게임</h2>
        <div className="row" role="tablist">
          {([['quick', '빠른 시작'], ['ai', 'AI 추천'], ['custom', '직접 설정']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={`chip ${mode === k ? 'on' : ''}`} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        {mode === 'quick' && <div className="list" style={{ marginTop: 10 }}>
          {QUICK.filter((x) => x.ids.every((id) => GAMES_BY_ID[id].minPlayers <= n && GAMES_BY_ID[id].maxPlayers >= n)).map((x) => (
            <button key={x.title} className="li" onClick={() => rebuild(x.ids)} aria-pressed={r.gameIds.join() === x.ids.join()}>
              <span><b>{x.title}</b><br /><span className="small mute">{x.sub}</span></span>
              {r.gameIds.join() === x.ids.join() ? <span className="badge v-official">선택됨</span> : <span className="small">선택</span>}
            </button>
          ))}
          {state.customGames.map((g) => <button key={g.id} className="li" onClick={() => upd({ gameIds: g.baseGameIds, config: JSON.parse(JSON.stringify(g.config)) })}>
            <span><b>{g.name}</b><br /><span className="small mute">내가 만든 게임 · {g.desc}</span></span><span className="small">선택</span></button>)}
        </div>}
        {mode === 'ai' && <div style={{ marginTop: 10 }}>
          <div className="grid2">
            <label className="f">모임 성격<select value={sit.relation} onChange={(e) => setSit({ ...sit, relation: e.target.value as Relation })}>
              {[['friends', '친구'], ['colleagues', '회사 동료'], ['business', '거래처 접대'], ['firstMeet', '첫 만남'], ['club', '골프 동호회'], ['couples', '부부 동반'], ['family', '가족']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></label>
            <label className="f">승부 성향<select value={sit.competitive} onChange={(e) => setSit({ ...sit, competitive: e.target.value as Situation['competitive'] })}><option value="low">명랑골프</option><option value="mid">보통</option><option value="high">진검승부</option></select></label>
          </div>
          <label className="check"><input type="checkbox" checked={sit.drinking} onChange={(e) => setSit({ ...sit, drinking: e.target.checked })} /><span>라운딩 후 음주 예정</span></label>
          <p className="small mute">규칙 기반 추천 엔진(외부 AI 미사용). 점수는 아래 공식으로만 계산되며 게임 GOLD에는 관여하지 않습니다.</p>
          <div className="list">
            {recs.map((x) => (
              <div key={x.kind} className="card" style={{ padding: 12 }}>
                <div className="row between"><b>{x.title}</b><span className="small">공정성 {x.fairness} · 초보 {x.beginnerFit} · 복잡도 {x.complexity}/5</span></div>
                <p style={{ margin: '6px 0' }}>{x.gameIds.map((id) => GAMES_BY_ID[id].nameKo).join(' + ')}</p>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {x.reason.map((t, i) => <li key={i}>{t}</li>)}
                  <li>팀: {x.team} · 핸디캡: {x.handicap} · 시작 {x.startGold}G</li>
                  <li>페널티: {x.penalty} · 보너스: {x.bonus}</li>
                  <li>룰: {RULE_PRESETS.find((p) => p.id === x.rulePreset)?.name} · 19번 홀: {x.nineteen}</li>
                  <li className="mute">{x.formula}</li>
                </ul>
                <button className="btn sm primary" style={{ marginTop: 8 }} onClick={() => {
                  const preset = RULE_PRESETS.find((p) => p.id === x.rulePreset)!;
                  upd({ gameIds: x.gameIds, config: composeGames(x.gameIds, { players: r.data.players, holes: r.data.holes, seed: r.data.seed }),
                    rules: { ...r.rules, presetId: preset.id, choices: { ...preset.choices }, agreedBy: [] } });
                }}>이 패키지 적용</button>
              </div>
            ))}
          </div>
        </div>}
        {mode === 'custom' && <div style={{ marginTop: 10 }}>
          <input type="search" placeholder="게임 검색(예: 라스베이거스, 369, 울프)" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="list" style={{ marginTop: 8, maxHeight: 320, overflow: 'auto' }}>
            {GAMES.filter((g) => g.implementation === 'engine' && g.minPlayers <= n && g.maxPlayers >= n && (g.nameKo + g.nameEn + (g.aliases ?? []).join()).toLowerCase().includes(q.toLowerCase())).map((g) => (
              <button key={g.id} className="li" onClick={() => rebuild([g.id])}>
                <span><b>{g.nameKo}</b> <VBadge v={g.verification} /><br /><span className="small mute">{g.category} · {g.holeFormula || g.roundFormula}</span></span><span className="small">메인으로</span>
              </button>
            ))}
          </div>
        </div>}
      </div>
      <div className="card">
        <h2>{r.config.name}</h2>
        <ConfigEditor config={r.config} players={r.data.players} holes={r.data.holes} seed={r.data.seed} onChange={(c) => upd({ config: c })} />
      </div>
      {hasHonest && <div className="card">
        <h2>어니스트 존 — 예상 스코어</h2>
        <p className="small mute">시작 후에는 수정할 수 없습니다. AI 추천값은 최근 3경기 평균(없으면 72+핸디캡).</p>
        <div className="grid2">
          {r.data.players.map((p) => (
            <label key={p.id} className="f">{p.name} {suggestPrediction(p) ? `(추천 ${suggestPrediction(p)})` : ''}
              <input type="number" inputMode="numeric" value={r.data.predictions?.[p.id] ?? ''} onChange={(e) => upd({ data: { ...r.data, predictions: { ...r.data.predictions, [p.id]: Number(e.target.value) } } })} />
            </label>
          ))}
        </div>
      </div>}
    </>
  );
}

function RulesStep({ r, upd }: { r: SavedRound; upd: (p: Partial<SavedRound>) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const setChoices = (choices: Record<string, string>, presetId = 'custom') => upd({ rules: { ...r.rules, presetId, choices, version: r.rules.version + 1, agreedBy: [], history: [...r.rules.history, { at: Date.now(), presetId, version: r.rules.version + 1 }] } });
  const official = isOfficialRecord(r.rules.choices);
  return (
    <>
      <div className="card">
        <h2>오늘의 골프 룰 계약서</h2>
        <div className="events">
          {RULE_PRESETS.map((p) => <button key={p.id} className={`chip ${r.rules.presetId === p.id ? 'on' : ''}`} onClick={() => setChoices({ ...p.choices }, p.id)}>{p.name}</button>)}
          <span className={`chip ${r.rules.presetId === 'custom' ? 'on' : ''}`}>사용자 맞춤</span>
        </div>
        <p className="small mute">{RULE_PRESETS.find((p) => p.id === r.rules.presetId)?.desc ?? '항목을 직접 조정했습니다.'} · 기록 분류: <b>{official ? '공식 규칙 기반 기록' : '친목 특례 적용 기록'}</b> · 룰 버전 v{r.rules.version}</p>
        <div className="list">
          {RULE_ITEMS.map((it) => {
            const cur = it.options.find((o) => o.id === r.rules.choices[it.id]) ?? it.options[0];
            return (
              <div key={it.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
                <button className="li" style={{ border: 0, padding: '8px 0' }} aria-expanded={open === it.id} onClick={() => setOpen(open === it.id ? null : it.id)}>
                  <span><b>{it.title}</b><br /><span className="small">{cur.label}</span></span>
                  <span className={`badge ${cur.official ? 'v-official' : 'v-kr-unverified'}`}>{cur.official ? '공식' : '친목 특례'}</span>
                </button>
                {open === it.id && <div className="small">
                  <p style={{ margin: '0 0 6px' }}><b>공식 규칙:</b> {it.official}</p>
                  {it.exception && <p style={{ margin: '0 0 6px' }}><b>예외·주의:</b> {it.exception}</p>}
                  {it.example && <p style={{ margin: '0 0 6px' }}><b>판정 예시:</b> {it.example}</p>}
                  <div className="events">{it.options.map((o) => <button key={o.id} className={`chip ${cur.id === o.id ? 'on' : ''}`} onClick={() => setChoices({ ...r.rules.choices, [it.id]: o.id })}>{o.label}</button>)}</div>
                </div>}
              </div>
            );
          })}
        </div>
      </div>
      <RuleCard r={r} />
      <div className="card">
        <h2>참가자 동의</h2>
        <p className="small mute">모든 특별 규칙은 시작 전에 확정되며 경기 중 변경할 수 없습니다. 룰을 바꾸면 동의가 초기화됩니다.</p>
        <div className="agree">
          {r.data.players.map((p, i) => {
            const on = r.rules.agreedBy.includes(p.id);
            return <button key={p.id} className={`agreebtn ${on ? 'on' : ''}`} style={{ ['--pc' as string]: playerColor(i) }} aria-pressed={on}
              onClick={() => upd({ rules: { ...r.rules, agreedBy: on ? r.rules.agreedBy.filter((x) => x !== p.id) : [...r.rules.agreedBy, p.id] } })}>
              <span className="ck">{on ? '✓' : ''}</span>{p.name}<small>{on ? '동의함' : '눌러서 동의'}</small></button>;
          })}
        </div>
        {r.data.players.some((p) => !r.rules.agreedBy.includes(p.id)) &&
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => upd({ rules: { ...r.rules, agreedBy: r.data.players.map((p) => p.id) } })}>전원 동의 (모두 확인했어요)</button>}
        <p className="small mute">요약: {ruleSummary(r.rules.choices).filter((x) => !x.official).length}개 항목 친목 특례</p>
      </div>
    </>
  );
}
