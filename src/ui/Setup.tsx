import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, VBadge, Modal } from './common';
import { uid, type SavedRound, type Course } from './store';
import { newDraft, playerColor, isDefaultName, finalizeName, parseHandicap, parseRecentScores, recentAverage } from './rounds';
import { ConfigEditor } from './ConfigEditor';
import { BapanEditor } from './Betting';
import { FunCard } from './Fun';
import { MBTI_TYPES } from '../lib/fun';
import { GAMES, GAMES_BY_ID, composeGames } from '../engine/catalog';
import { validateConfig, specialMulliganSlot } from '../engine/composer';
import { matchName, matchRank, nearest, distanceKm, ninesOf, composeHoles, mergeNines, nextPar } from '../lib/courses';
import { defaultMulligan, mulliganChoice } from '../lib/mulligan';
import { recommend, suggestPrediction, estimateHandicap, type Relation, type Situation } from '../lib/recommend';
import { RULE_ITEMS, RULE_PRESETS, isOfficialRecord, maxStrokesFromRules, ruleSummary } from '../lib/rules';
import { getLocation, mapLinks } from '../lib/nineteen';
import type { Player } from '../engine/types';
import { RuleCard } from './RuleCard';
import type { KrCourse } from '../data/krCourses';
import { fetchShared, pushShared, deviceId, hasUserData, type SharedCourse } from '../lib/sharedCourses';
import { hpToNines, type HpCourse } from '../lib/homepageCourses';
import { shareEnabled, aiEnabled } from '../lib/shareConfig';
import type { CardResult } from '../lib/scorecard';

const shareName = () => { try { return localStorage.getItem('golfmate.shareName') ?? ''; } catch { return ''; } };
const shareOn = () => { try { return localStorage.getItem('golfmate.shareOn') !== '0'; } catch { return true; } };
const sharedToNines = (sc: SharedCourse) => sc.nines.map((n) => ({ name: n.name, holes: n.holes.map((h, i) => ({ number: i + 1, par: h.par, si: null, white: h.white, obL: h.obL, obR: h.obR })) }));

const STEPS = ['참가자', '골프장', '게임', '오늘의 룰', '시작'];
const STYLES = ['진검승부형', '승부욕 강한형', '전략형', '명랑골프형', '접대골프형', '실력향상형', '초보골퍼', '친목형'];
/** 빠른 시작: 가장 많이 하는 것부터. 카테고리를 누르면 세부 게임 선택 */
const QUICK_CATS: { id: string; icon: string; title: string; sub: string; ids: string[]; addon?: boolean }[] = [
  { id: 'solo', icon: '🏆', title: '개인전', sub: '스킨스·369·타당 — 제일 많이 하는 그것', ids: ['skins_pool', 'skins', '369', 'tadang', 'stroke', 'match', 'stableford', 'new_peoria', 'gm_boss_fun'] },
  { id: 'team', icon: '🤝', title: '2:2 팀전', sub: '라스베이거스·팀 스킨스·베스트볼', ids: ['vegas_kr', 'team_skins', 'best_ball', 'team_sum', 'fourball', 'team_match', 'vegas_new'] },
  { id: 'draw', icon: '🎲', title: '뽑기 · 파트너 교체', sub: '오늘의 운명은 제비뽑기에', ids: ['ppopgi', 'joker', 'rot3', 'rot1', 'rot6', 'jwatan', 'longijjal', 'gm_partner_luck'] },
  { id: 'one3', icon: '🐺', title: '1:3 · 독고다이', sub: '후세인·울프·독립군', ids: ['hussein13', 'wolf', 'lone_army', 'hussein12', 'jopok'] },
  { id: 'addon', icon: '🌶️', title: '벌칙 · 보너스 추가', sub: '메인 게임에 양념 치기(여러 개 선택)', ids: ['oppa33h', 'g7', 'oecd', 'cards5', 'snake', 'nearest', 'longest', 'bbb'], addon: true },
];
const cleanName = (n: string) => n.replace(/\s*\(프리셋 [A-Z]\)/, '');
/** 모임 성격 — 센스 있게, 살짝 설레게 */
const RELATIONS: [Relation, string, string][] = [
  ['friends', '찐친 모임', '봐주는 거 없음. 우정은 18홀 뒤에'],
  ['colleagues', '회사 동료', '월요일에 또 봐야 하니 적당히'],
  ['business', '거래처 접대', '오늘은 져야 산다'],
  ['firstMeet', '첫 만남', '매너가 곧 스코어'],
  ['club', '동호회 정모', '기록이 곧 명예'],
  ['couples', '부부 동반', '집에 가서도 계속되는 승부'],
  ['family', '가족 라운딩', '효도는 OK 거리로'],
  ['some', '썸 라운딩 💘', '니어리스트보다 가까워지는 날'],
  ['date', '커플 데이트 🍷', '진 사람이 오늘 밤 에스코트'],
];
const COMPETE: [Situation['competitive'], string][] = [['low', '😄 웃자고 친다'], ['mid', '😏 자존심은 지킨다'], ['high', '🔥 오늘 끝장 본다']];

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
    upd({ gameIds: ids, config: { ...composeGames(ids, { players, holes, seed: r.data.seed }), bapan: r.config.bapan }, ...extra, data: { ...r.data, players, holes } });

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
                // 골프장 자동 저장(사용자 입력 데이터 + 현재 위치)
                let courseId = r.courseId;
                if (r.courseName.trim()) {
                  const ex = state.courses.find((c) => c.id === r.courseId);
                  courseId = ex?.id ?? uid('c');
                  const f = r.front ?? 'OUT', b = r.back ?? 'IN';
                  dispatch({ t: 'upsertCourse', c: { id: courseId, name: r.courseName.trim(), region: ex?.region || r.courseInfo || '', holes: r.data.holes.map((h) => ({ ...h })),
                    source: ex?.source ?? '사용자 입력', addedAt: ex?.addedAt ?? now, lat: ex?.lat ?? r.courseLoc?.lat ?? null, lng: ex?.lng ?? r.courseLoc?.lng ?? null,
                    nines: mergeNines(ex ? ninesOf(ex) : [], r.data.holes, f, b) } });
                }
                if (r.courseName.trim() && shareEnabled() && shareOn()) {
                  const f = r.front ?? 'OUT', b = r.back ?? 'IN';
                  const mine = mergeNines([], r.data.holes, f, b).map((n) => ({ name: n.name, holes: n.holes.map((h) => ({ par: h.par, white: h.white ?? null, obL: !!h.obL, obR: !!h.obR })) })).filter(hasUserData);
                  if (mine.length) void pushShared({ name: r.courseName.trim(), nines: mine, device: deviceId(), at: now, by: shareName() || null });
                }
                const mul = r.rules.mulligan;
                const slots = mul && mul.specialPrice > 0 ? [...r.config.slots, specialMulliganSlot(mul.specialPrice)] : r.config.slots;
                upd({ status: 'playing', startedAt: now, currentHole: r.data.holes[0].number, courseId,
                  config: { ...r.config, slots, maxStrokes: r.config.maxStrokes ?? maxStrokesFromRules(r.rules.choices) },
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
      {<div className="pdetail">
        <label className="f">골프 성향<select value={p.style ?? ''} onChange={(e) => edit({ style: e.target.value })}><option value="">선택 안 함</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</select></label>
        {consentGender && <label className="f">성별<select value={p.gender ?? ''} onChange={(e) => edit({ gender: (e.target.value || null) as Player['gender'] })}><option value="">미입력</option><option value="M">남</option><option value="F">여</option></select></label>}
        <label className="f">MBTI<select value={p.mbti ?? ''} onChange={(e) => edit({ mbti: e.target.value || undefined })}><option value="">미입력</option>{MBTI_TYPES.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="f">생년월일<input type="date" min="1900-01-01" max="2100-12-31" value={p.birth ?? ''} onChange={(e) => edit({ birth: e.target.value || undefined })} /></label>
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
      <p className="small mute" style={{ margin: '8px 2px 0' }}>이름·핸디 칸을 누르면 기본값이 지워져 바로 입력돼요. 핸디는 게임용 간편값(공식 아님)이며, 최근 스코어를 넣으면 평균−72로 자동 계산돼요.</p>
      <FunCard players={ps} onApply={(order) => setPlayers(order.map((id) => ps.find((p) => p.id === id)!))} />
      <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={r.consentGender} onChange={(e) => upd({ consentGender: e.target.checked })} />
        <span className="small">팀 편성(혼성·남녀 대결)에 성별을 사용하는 데 참가자 전원이 동의했습니다. 체크하지 않으면 성별을 입력·사용하지 않습니다.</span></label>
    </div>
  );
}

function CourseStep({ r, upd, rebuild }: StepProps) {
  const { state } = useApp();
  const [q, setQ] = useState(r.courseName);
  const [focus, setFocus] = useState(false);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(r.courseLoc ?? null);
  const [gps, setGps] = useState<string | null>(null);
  const [kr, setKr] = useState<KrCourse[]>([]);
  useEffect(() => { import('../data/krCourses').then((m) => setKr(m.KR_COURSES)); }, []);
  const holes = r.data.holes;
  const setHoles = (hs: typeof holes) => rebuild(r.gameIds, r.data.players, hs);
  const pickKr = (c: KrCourse) => { upd({ courseName: c[0], courseId: undefined, courseInfo: `${c[1]} ${c[2]} · ${c[4]}홀 · ${c[5]}` }); setQ(c[0]); setFocus(false); };
  const krHits = q.trim() ? kr.filter((c) => !state.courses.some((x) => x.name === c[0]) && (matchName(q, c[0]) || matchName(q, c[2])))
    .sort((a, b) => matchRank(q, a[0]) - matchRank(q, b[0]) || a[0].localeCompare(b[0], 'ko')).slice(0, 12) : [];
  const [shared, setShared] = useState<{ st: 'off' | 'loading' | 'ok' | 'none' | 'error'; sc?: SharedCourse; name?: string }>({ st: shareEnabled() ? 'none' : 'off' });
  const [share, setShare] = useState(shareOn());
  const [scan, setScan] = useState<{ st: 'idle' | 'reading' | 'done' | 'error'; res?: CardResult; err?: string; f?: string; b?: string }>({ st: 'idle' });
  const onScan = async (file: File | undefined) => {
    if (!file) return;
    setScan({ st: 'reading' });
    try {
      const { readScorecard } = await import('../lib/scorecard');
      const res = await readScorecard(file);
      const pickName = (want: string, i: number) => res.nines.find((n) => n.name === want)?.name ?? res.nines[Math.min(i, res.nines.length - 1)].name;
      setScan({ st: 'done', res, f: pickName(front, 0), b: pickName(back, 1) });
    } catch (e) { setScan({ st: 'error', err: (e as Error).message }); }
  };
  const applyScan = () => {
    const res = scan.res!; const fn = res.nines.find((n) => n.name === scan.f)!, bn = res.nines.find((n) => n.name === scan.b)!;
    const src = [...fn.holes, ...(holes.length > 9 ? bn.holes : [])];
    const next = holes.map((h, i) => (src[i] ? { ...h, par: src[i].par, white: src[i].white ?? h.white ?? null } : h));
    rebuild(r.gameIds, r.data.players, next, { front: fn.name, back: bn.name });
    setScan({ st: 'idle' });
  };
  // 골프장 홈페이지 기준 기본값(회원 공유 정보가 있으면 그쪽이 우선)
  const [hp, setHp] = useState<{ name: string; c: HpCourse } | null>(null);
  const hpApplied = useRef('');
  useEffect(() => {
    const name = r.courseName.trim();
    if (!name || /^[ㄱ-ㅎ\s]+$/.test(name)) { setHp(null); return; }
    let alive = true;
    import('../data/courseHoles').then((m) => {
      if (!alive) return;
      const c = m.HP_COURSES[name];
      setHp(c ? { name, c } : null);
      if (c && !r.courseId && hpApplied.current !== name && !r.data.holes.some((h) => h.white != null || h.obL || h.obR)) {
        const ns = hpToNines(c); const f = ns[0].name, b = (ns[1] ?? ns[0]).name;
        hpApplied.current = name;
        rebuild(r.gameIds, r.data.players, composeHoles(ns, f, b), { front: f, back: b });
      }
    }).catch(() => setHp(null));
    return () => { alive = false; };
  }, [r.courseName]); // eslint-disable-line
  const [myName, setMyName] = useState(shareName());
  const [pubName, setPubName] = useState(!!shareName());
  const saveName = (v: string) => { setMyName(v); try { localStorage.setItem('golfmate.shareName', v.trim()); } catch { /* 무시 */ } };
  useEffect(() => {
    const name = r.courseName.trim();
    if (!shareEnabled() || !name || /^[ㄱ-ㅎ\s]+$/.test(name) || (!kr.some((c) => c[0] === name) && !state.courses.some((c) => c.name === name))) return;
    if (shared.name === name) return;
    setShared({ st: 'loading', name });
    const t = setTimeout(() => {
      fetchShared(name).then((sc) => {
        setShared({ st: sc ? 'ok' : 'none', sc: sc ?? undefined, name });
        if (sc && !r.courseId && (hpApplied.current === name || !r.data.holes.some((h) => h.white != null || h.obL || h.obR))) {
          hpApplied.current = '';
          const ns = sharedToNines(sc); const f = ns[0].name, b = (ns[1] ?? ns[0]).name;
          rebuild(r.gameIds, r.data.players, composeHoles(ns, f, b), { front: f, back: b });
        }
      }).catch(() => setShared({ st: 'error', name }));
    }, 300);
    return () => clearTimeout(t);
  }, [r.courseName, kr.length]); // eslint-disable-line
  const krInfo = !r.courseId && r.courseInfo && kr.some((c) => c[0] === r.courseName) ? r.courseInfo : null;
  const course = state.courses.find((c) => c.id === r.courseId);
  const front = r.front ?? 'OUT', back = r.back ?? 'IN';
  const sharedNines = shared.sc && shared.name === r.courseName.trim() ? sharedToNines(shared.sc) : null;
  const hpNines = hp && hp.name === r.courseName.trim() ? hpToNines(hp.c) : null;
  const nines = course ? mergeNines(ninesOf(course), holes, front, back) : sharedNines ? mergeNines(sharedNines, holes, front, back) : hpNines ? mergeNines(hpNines, holes, front, back) : [];
  const pick = (c: Course) => {
    const ns = ninesOf(c); const f = ns[0].name, b = (ns[1] ?? ns[0]).name;
    rebuild(r.gameIds, r.data.players, composeHoles(ns, f, b), { courseName: c.name, courseId: c.id, front: f, back: b });
    setQ(c.name); setFocus(false);
  };
  const locate = () => {
    setGps('📍 현재 위치 확인 중…');
    getLocation().then((loc) => setHere({ lat: loc.lat, lng: loc.lng })).catch((e) => setGps((e as Error).message));
  };
  useEffect(() => { if (r.mode === 'field' && !r.courseName && !here) locate(); }, []); // eslint-disable-line
  useEffect(() => {
    if (!here) return;
    const near = nearest(here, state.courses, 5);
    if (near && !r.courseName) { pick(near.item); setGps(`📍 가장 가까운 골프장 "${near.item.name}" (${near.km.toFixed(1)}km)을 자동으로 골랐어요.`); }
    else if (!near) setGps('📍 위치 확인됨. 근처에 저장된 골프장이 아직 없어요. 이름을 입력하면 라운딩 시작 때 이 위치로 저장되어 다음부터 자동으로 떠요.');
    if (!r.courseLoc) upd({ courseLoc: here });
  }, [here]); // eslint-disable-line
  const hits = state.courses.filter((c) => matchName(q, c.name))
    .map((c) => ({ c, km: here && c.lat != null && c.lng != null ? distanceKm(here, { lat: c.lat, lng: c.lng }) : null }))
    .sort((x, y) => (x.km ?? 1e9) - (y.km ?? 1e9)).slice(0, 8);
  const setNine = (half: 'front' | 'back', name: string) => {
    if (!nines.length) return upd({ [half]: name } as Partial<SavedRound>);
    const f = half === 'front' ? name : front, b = half === 'back' ? name : back;
    rebuild(r.gameIds, r.data.players, composeHoles(nines, f, b), { front: f, back: b });
  };
  const setHole = (i: number, patch: Partial<(typeof holes)[number]>) => setHoles(holes.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="card">
      <h2>골프장</h2>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className={`chip ${r.mode === 'field' ? 'on' : ''}`} onClick={() => upd({ mode: 'field' })}>필드</button>
        <button className={`chip ${r.mode === 'screen' ? 'on' : ''}`} onClick={() => upd({ mode: 'screen' })}>스크린골프</button>
        {r.mode === 'field' && <button className="chip" onClick={locate}>📍 내 위치로 찾기</button>}
      </div>
      <div className="csearch">
        <input type="search" aria-label="골프장 검색" placeholder="골프장 이름·초성·지역 (예: ㄹㄷㄴ, 춘천)" value={q} autoComplete="off"
          onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
          onChange={(e) => { setQ(e.target.value); setFocus(true); const c = state.courses.find((x) => x.name === e.target.value.trim()); if (c) pick(c); else upd({ courseName: e.target.value, courseId: undefined, courseInfo: undefined }); }} />
        {focus && (hits.length > 0 || q.trim()) && <div className="cdrop" role="listbox">
          {hits.length > 0 && <div className="cgroup">내가 저장한 골프장</div>}
          {hits.map(({ c, km }) => <button key={c.id} role="option" aria-selected={c.id === r.courseId} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
            <b>{c.name}</b><span className="small mute">{km != null ? `${km.toFixed(1)}km · ` : ''}{ninesOf(c).map((n) => n.name).join('·')}</span></button>)}
          {krHits.length > 0 && <div className="cgroup">전국 골프장 ({kr.length}곳)</div>}
          {krHits.map((c) => <button key={c[0] + c[3]} role="option" aria-selected={r.courseName === c[0]} onMouseDown={(e) => e.preventDefault()} onClick={() => pickKr(c)}>
            <b>{c[0]}</b><span className="small mute">{c[1]} {c[2]} · {c[4]}홀 · {c[5]}</span></button>)}
          {q.trim() && !/^[ㄱ-ㅎ\s]+$/.test(q) && !state.courses.some((c) => c.name === q.trim()) && <button onMouseDown={(e) => e.preventDefault()} onClick={() => setFocus(false)}>
            <b>+ "{q.trim()}" 새 골프장으로 입력</b><span className="small mute">홀 정보를 한 번 입력하면 저장돼요</span></button>}
        </div>}
      </div>
      {gps && <p className="small mute" style={{ margin: '6px 2px 0' }}>{gps}</p>}
      {krInfo && <p className="small" style={{ margin: '6px 2px 0' }}>📋 {krInfo} <span className="mute">— 공공데이터(문체부, 2024-12-31).{!hpNines && ' 코스 이름·홀별 파·거리·OB는 원자료에 없어 직접 입력해 주세요.'}</span></p>}
      {hpNines && !course && <div className="sharebox hpbox">
        <span>🏠 <b>골프장 홈페이지</b> 기준 코스·화이트 티 거리{shared.st === 'ok' ? '도 있어요(회원 공유 정보를 우선 사용)' : '를 불러왔어요'}</span>
        <span className="small mute" style={{ display: 'block' }}>확인 {hp!.c.at} · {hp!.c.unit === 'yd' ? '야드를 미터로 변환' : hp!.c.unit === 'm?' ? '단위 표기가 없어 미터로 가정' : '미터'} · {hp!.c.tee} 티{hp!.c.how === 'image' ? ' · 이미지 AI 판독' : ''} · 출처 {(() => { try { return new URL(hp!.c.url).host.replace(/^www\./, ''); } catch { return hp!.c.url; } })()}<br />실제와 다르면 아래 홀 정보를 고쳐 주세요. 고친 정보는 회원 공유로 다음 분께 전해져요.</span>
        {shared.st === 'ok' && !course && <button className="btn sm" onClick={() => { const ns = hpToNines(hp!.c); const f = ns[0].name, b = (ns[1] ?? ns[0]).name; rebuild(r.gameIds, r.data.players, composeHoles(ns, f, b), { front: f, back: b }); }}>홈페이지 정보로 바꾸기</button>}
      </div>}
      {shared.st !== 'off' && r.courseName.trim() && shared.name === r.courseName.trim() && <div className="sharebox">
        {shared.st === 'loading' && <span>🤝 회원 공유 정보 찾는 중…</span>}
        {shared.st === 'ok' && shared.sc && <><span>🤝 회원 <b>{shared.sc.contributors}명</b>이 공유한 코스 정보{course ? '가 있어요' : '를 불러왔어요'} <span className="mute">({new Date(shared.sc.updatedAt).toLocaleDateString('ko-KR')} 최신)</span></span>
          <ul className="credits">
            {shared.sc.credits.slice(0, 5).map((c, i) => <li key={i}>🏅 <b>{c.by ? `${c.by}님` : '익명의 골퍼님'}</b>이 {new Date(c.at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}에 <b>{c.nines.join('·')}</b> 코스 {c.holes}개 홀 정보를 저장해 주셨어요. 감사합니다!</li>)}
            {shared.sc.credits.length > 5 && <li className="mute">외 {shared.sc.credits.length - 5}분의 도움</li>}
          </ul>
          {course && <button className="btn sm" onClick={() => { const ns = sharedToNines(shared.sc!); const f = ns[0].name, b = (ns[1] ?? ns[0]).name; rebuild(r.gameIds, r.data.players, composeHoles(ns, f, b), { front: f, back: b }); }}>공유 정보로 바꾸기</button>}</>}
        {shared.st === 'none' && <span>🤝 아직 공유된 정보가 없어요. 이번에 거리·OB를 입력하시면 다음 분부터 자동으로 떠요.</span>}
        {shared.st === 'error' && <span className="mute">🤝 공유 정보를 불러오지 못했어요(인터넷 연결 확인). 직접 입력은 그대로 가능해요.</span>}
      </div>}
      {!r.courseName && <p className="small mute" style={{ margin: '6px 2px 0' }}>전국 골프장 {kr.length || 515}곳을 이름·초성·지역(시군구)으로 찾을 수 있어요. 예: ㄹㄷㄴ, 춘천</p>}

      {aiEnabled() && <label className={`scanbtn ${scan.st === 'reading' ? 'busy' : ''}`}>
        <input type="file" accept="image/*" hidden disabled={scan.st === 'reading'} onChange={(e) => { void onScan(e.target.files?.[0]); e.target.value = ''; }} />
        <span className="si">📷</span>
        <span><b>{scan.st === 'reading' ? 'AI가 스코어카드를 읽는 중…' : '스코어카드 사진으로 자동 입력'}</b><br />
          <span className="small mute">{scan.st === 'reading' ? '10~20초 정도 걸려요' : '카메라·사진·캡처 화면 모두 OK — AI가 코스·파·화이트 거리를 읽어요'}</span></span>
      </label>}
      {scan.st === 'error' && <p className="small" style={{ color: 'var(--bad)', margin: '6px 2px 0' }}>📷 {scan.err}</p>}
      <Modal open={scan.st === 'done'} onClose={() => setScan({ st: 'idle' })} title="AI가 읽은 스코어카드 — 확인해 주세요">
        {scan.res && <>
          <p className="small mute" style={{ marginTop: 0 }}>AI는 틀릴 수 있어요. 숫자를 확인한 뒤 적용하세요. 적용 후에도 홀별로 고칠 수 있어요.{scan.res.unit === 'yd' ? ' (야드를 미터로 바꿨어요)' : ''}{scan.res.note ? ` · ${scan.res.note}` : ''}</p>
          {scan.res.nines.map((n) => <div key={n.name} className="scanprev">
            <b>{n.name}</b> <span className="small mute">파 {n.holes.reduce((a, h) => a + h.par, 0)}</span>
            <div className="scangrid num">{n.holes.map((h, i) => <span key={i}><small>{i + 1}</small><b>P{h.par}</b><em>{h.white ?? '—'}</em></span>)}</div>
          </div>)}
          {scan.res.nines.length > 1 && <div className="grid2" style={{ marginTop: 8 }}>
            <label className="f">전반에 적용<select value={scan.f} onChange={(e) => setScan({ ...scan, f: e.target.value })}>{scan.res.nines.map((n) => <option key={n.name}>{n.name}</option>)}</select></label>
            <label className="f">후반에 적용<select value={scan.b} onChange={(e) => setScan({ ...scan, b: e.target.value })}>{scan.res.nines.map((n) => <option key={n.name}>{n.name}</option>)}</select></label>
          </div>}
          <button className="btn primary big" style={{ marginTop: 10 }} onClick={applyScan}>이대로 적용</button>
        </>}
      </Modal>

      <h3 style={{ marginTop: 14 }}>코스 선택</h3>
      {nines.length > 2 ? <div className="grid2">
        {(['front', 'back'] as const).map((half) => <div key={half}><span className="small mute">{half === 'front' ? '전반' : '후반'}</span>
          <div className="events">{nines.map((n) => <button key={n.name} className={`chip ${(half === 'front' ? front : back) === n.name ? 'on' : ''}`} onClick={() => setNine(half, n.name)}>{n.name}</button>)}</div></div>)}
      </div> : <div className="grid2">
        <label className="f">전반 코스 이름<input type="text" value={front} placeholder="예: 동, OUT" onChange={(e) => upd({ front: e.target.value || 'OUT' })} disabled={nines.length > 0} /></label>
        <label className="f">후반 코스 이름<input type="text" value={back} placeholder="예: 서, IN" onChange={(e) => upd({ back: e.target.value || 'IN' })} disabled={nines.length > 0} /></label>
      </div>}
      {course && nines.length <= 2 && <p className="small mute">코스를 더 추가하려면(예: 27홀) 새 골프장 이름으로 저장하거나 코스 이름을 다르게 입력해 주세요.</p>}

      <p className="small mute" style={{ margin: '10px 2px 6px' }}>
        {course ? `내가 저장한 정보(${course.source}) — 바꾸면 라운딩 시작 때 함께 저장돼요.` : '새 골프장: 파·화이트 거리·OB를 한 번 입력하면 저장되어 다음부터 자동으로 나와요.'} 파 버튼을 누르면 3→4→5→6 순서로 바뀝니다.
      </p>
      {[0, 9].filter((st) => holes.length > st).map((st) => {
        const half = holes.slice(st, st + 9);
        const dist = half.reduce((s2, h) => s2 + (h.white ?? 0), 0);
        return <div key={st} className="hlist">
          <div className="hhead"><b>{st === 0 ? '전반' : '후반'} · {st === 0 ? front : back}</b><span className="small mute">파 {half.reduce((s2, h) => s2 + h.par, 0)}{dist ? ` · ${dist.toLocaleString()}m` : ''}</span></div>
          <div className="hrow hcols small mute"><span>홀</span><span>파</span><span>화이트(m)</span><span>OB</span></div>
          {half.map((h) => {
            const i = holes.indexOf(h);
            return <div key={h.number} className="hrow">
              <span className="hn num">{h.number}</span>
              <button className={`parbtn p${h.par}`} aria-label={`${h.number}번 홀 파 ${h.par}`} onClick={() => setHole(i, { par: nextPar(h.par) })}><b className="num">PAR {h.par}</b></button>
              <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} aria-label={`${h.number}번 홀 화이트 거리`} placeholder="—" value={h.white ?? ''}
                onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, ''); setHole(i, { white: v ? Number(v) : null }); }} />
              <span className="obs">
                <button className={`ob ${h.obL ? 'on' : ''}`} aria-pressed={!!h.obL} aria-label={`${h.number}번 홀 왼쪽 OB`} onClick={() => setHole(i, { obL: !h.obL })}>좌</button>
                <button className={`ob ${h.obR ? 'on' : ''}`} aria-pressed={!!h.obR} aria-label={`${h.number}번 홀 오른쪽 OB`} onClick={() => setHole(i, { obR: !h.obR })}>우</button>
              </span>
            </div>;
          })}
        </div>;
      })}
      {shareEnabled() && <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={share} onChange={(e) => { setShare(e.target.checked); try { localStorage.setItem('golfmate.shareOn', e.target.checked ? '1' : '0'); } catch { /* 무시 */ } }} />
        <span className="small">내가 입력한 코스 정보(코스 이름·파·화이트 거리·OB)를 회원들과 공유 — 위치 등 개인정보는 올라가지 않아요</span></label>}
      {shareEnabled() && share && <div className="sharename">
        <label className="check"><input type="checkbox" checked={pubName} onChange={(e) => { setPubName(e.target.checked); if (!e.target.checked) saveName(''); else saveName(myName || (isDefaultName(r.data.players[0]?.name ?? '') ? '' : r.data.players[0]?.name ?? '')); }} />
          <span className="small">🏅 감사 명단에 <b>내 이름 공개</b> (끄면 "익명의 골퍼"로 표시)</span></label>
        {pubName && <input type="text" aria-label="공개할 이름" placeholder="공개할 이름·닉네임" maxLength={20} value={myName} onChange={(e) => saveName(e.target.value)} />}
      </div>}
    </div>
  );
}

function GameStep({ r, upd, rebuild }: StepProps) {
  const { state } = useApp();
  const [mode, setMode] = useState<'quick' | 'ai' | 'custom'>('quick');
  const [cat, setCat] = useState<string | null>(null);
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
        {mode === 'quick' && <div style={{ marginTop: 10 }}>
          <div className="qcats">
            {QUICK_CATS.map((c) => {
              const has = c.ids.some((id) => r.gameIds.includes(id));
              return <button key={c.id} className={`qcat ${cat === c.id ? 'on' : ''} ${has ? 'has' : ''}`} aria-expanded={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}>
                <span className="qi">{c.icon}</span><b>{c.title}</b><span className="small mute">{c.sub}</span>{has && <span className="qdot">선택됨</span>}</button>;
            })}
          </div>
          {cat && (() => {
            const c = QUICK_CATS.find((x) => x.id === cat)!;
            const list = c.ids.map((id) => GAMES_BY_ID[id]).filter((g) => g && g.implementation === 'engine' && g.minPlayers <= n && g.maxPlayers >= n);
            const main = r.gameIds.filter((id) => !QUICK_CATS.find((x) => x.addon)!.ids.includes(id));
            return <div className="list qsub">
              <p className="small mute" style={{ margin: 0 }}>{c.addon ? '여러 개 고를 수 있어요. 다시 누르면 빠집니다.' : '하나를 고르면 아래에서 GOLD·규칙 옵션을 조정할 수 있어요.'}</p>
              {list.length === 0 && <p className="small mute">지금 인원({n}명)으로 할 수 있는 게임이 없어요.</p>}
              {list.map((g) => {
                const on = r.gameIds.includes(g.id);
                return <button key={g.id} className={`li ${on ? 'sel' : ''}`} aria-pressed={on} onClick={() => {
                  if (c.addon) rebuild(on ? r.gameIds.filter((x) => x !== g.id) : [...(main.length ? r.gameIds : ['skins']), g.id]);
                  else { rebuild([g.id, ...r.gameIds.filter((id) => QUICK_CATS.find((x) => x.addon)!.ids.includes(id))]); setTimeout(() => document.getElementById('game-options')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
                }}>
                  <span><b>{cleanName(g.nameKo)}</b><br /><span className="small mute clamp2">{g.holeFormula || g.roundFormula}</span></span>
                  {on ? <span className="badge v-official">{c.addon ? '추가됨' : '선택됨'}</span> : <span className="small">{c.addon ? '+ 추가' : '선택'}</span>}
                </button>;
              })}
            </div>;
          })()}
          {state.customGames.length > 0 && <div className="list" style={{ marginTop: 10 }}>
            {state.customGames.map((g) => <button key={g.id} className="li" onClick={() => upd({ gameIds: g.baseGameIds, config: JSON.parse(JSON.stringify(g.config)) })}>
              <span><b>{g.name}</b><br /><span className="small mute">내가 만든 게임 · {g.desc}</span></span><span className="small">선택</span></button>)}
          </div>}
        </div>}
        {mode === 'ai' && <div style={{ marginTop: 10 }}>
          <span className="small mute">오늘 모임은?</span>
          <div className="rel">
            {RELATIONS.map(([v, l, d]) => <button key={v} className={`relbtn ${sit.relation === v ? 'on' : ''}`} aria-pressed={sit.relation === v} onClick={() => setSit({ ...sit, relation: v })}><b>{l}</b><span>{d}</span></button>)}
          </div>
          <span className="small mute">승부 온도</span>
          <div className="events" style={{ marginBottom: 6 }}>
            {COMPETE.map(([v, l]) => <button key={v} className={`chip ${sit.competitive === v ? 'on' : ''}`} onClick={() => setSit({ ...sit, competitive: v })}>{l}</button>)}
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
      <div className="card" id="game-options">
        <h2>{r.config.name}</h2>
        <ConfigEditor config={r.config} players={r.data.players} holes={r.data.holes} seed={r.data.seed} onChange={(c) => upd({ config: c })} />
      </div>
      <BapanEditor config={r.config} onChange={(c) => upd({ config: c })} />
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

function MulliganBox({ r, upd }: { r: SavedRound; upd: (p: Partial<SavedRound>) => void }) {
  const ps = r.data.players;
  const m = r.rules.mulligan ?? defaultMulligan(ps.map((p) => p.id), r.rules.choices.mulligan === 'none' ? 0 : 1, r.rules.choices.mulligan === 'none' ? 0 : 1);
  const set = (next: typeof m) => upd({ rules: { ...r.rules, mulligan: next, choices: { ...r.rules.choices, mulligan: mulliganChoice(next) }, presetId: 'custom', agreedBy: [] } });
  const bump = (half: 'front' | 'back', pid: string, d: number) => set({ ...m, [half]: { ...m[half], [pid]: Math.max(0, Math.min(9, (m[half][pid] ?? 0) + d)) } });
  const all = (f: number, b: number) => set({ ...m, front: Object.fromEntries(ps.map((p) => [p.id, f])), back: Object.fromEntries(ps.map((p) => [p.id, b])) });
  return (
    <div className="card">
      <h2>🏌️ 멀리건</h2>
      <div className="events" style={{ marginBottom: 8 }}>
        <button className="chip" onClick={() => all(0, 0)}>모두 없음</button>
        <button className="chip" onClick={() => all(1, 1)}>모두 전·후반 1개</button>
        <button className="chip" onClick={() => all(2, 2)}>모두 전·후반 2개</button>
      </div>
      <div className="mtable">
        <div className="mrow small mute"><span>참가자</span><span>전반</span><span>후반</span></div>
        {ps.map((p, i) => (
          <div key={p.id} className="mrow" style={{ ['--pc' as string]: playerColor(i) }}>
            <span className="mname"><i className="pdot" style={{ background: playerColor(i) }} />{p.name}</span>
            {(['front', 'back'] as const).map((half) => <span key={half} className="mstep">
              <button aria-label={`${p.name} ${half === 'front' ? '전반' : '후반'} 멀리건 빼기`} onClick={() => bump(half, p.id, -1)}>−</button>
              <b className="num">{m[half][p.id] ?? 0}</b>
              <button aria-label={`${p.name} ${half === 'front' ? '전반' : '후반'} 멀리건 더하기`} onClick={() => bump(half, p.id, 1)}>+</button>
            </span>)}
          </div>
        ))}
      </div>
      <button className={`togglecard ${m.firstHoleFree ? 'on' : ''}`} aria-pressed={m.firstHoleFree} onClick={() => set({ ...m, firstHoleFree: !m.firstHoleFree })}>
        <span className="tk">{m.firstHoleFree ? '✓' : ''}</span>
        <span><b>첫 홀은 멀리건 프리패스</b><br /><span className="small mute">몸 덜 풀린 1번 홀, 멀리건을 써도 개수에서 빠지지 않아요</span></span>
      </button>
      <div className="special">
        <div className="row between"><b>💸 특별 멀리건</b><span className="small mute">규정 멀리건을 다 쓴 뒤, GOLD를 내고 한 번 더!</span></div>
        <div className="events" style={{ marginTop: 6 }}>
          {[0, 5, 10, 20, 30, 50].map((v) => <button key={v} className={`chip ${m.specialPrice === v ? 'on' : ''}`} onClick={() => set({ ...m, specialPrice: v })}>{v ? `${v}G` : '안 팔아요'}</button>)}
        </div>
        <p className="small mute" style={{ margin: '6px 0 0' }}>{m.specialPrice ? `특별 멀리건 1번에 ${m.specialPrice}G — 낸 GOLD는 공동 풀로 들어가요. "실력은 GOLD로 산다"` : '오늘은 규정 멀리건만. 자비는 없다.'} (GOLD는 게임 점수일 뿐, 현금과 무관)</p>
      </div>
    </div>
  );
}

function RulesStep({ r, upd }: { r: SavedRound; upd: (p: Partial<SavedRound>) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const setChoices = (choices: Record<string, string>, presetId = 'custom') => upd({ rules: { ...r.rules, presetId, choices,
    ...(presetId !== 'custom' ? { mulligan: defaultMulligan(r.data.players.map((p) => p.id), choices.mulligan === 'none' ? 0 : 1, choices.mulligan === 'half' ? 1 : 0) } : {}), version: r.rules.version + 1, agreedBy: [], history: [...r.rules.history, { at: Date.now(), presetId, version: r.rules.version + 1 }] } });
  const official = isOfficialRecord(r.rules.choices);
  return (
    <>
      <MulliganBox r={r} upd={upd} />
      <div className="card">
        <h2>오늘의 골프 룰 계약서</h2>
        <div className="events">
          {RULE_PRESETS.map((p) => <button key={p.id} className={`chip ${r.rules.presetId === p.id ? 'on' : ''}`} onClick={() => setChoices({ ...p.choices }, p.id)}>{p.name}</button>)}
          <span className={`chip ${r.rules.presetId === 'custom' ? 'on' : ''}`}>사용자 맞춤</span>
        </div>
        <p className="small mute">{RULE_PRESETS.find((p) => p.id === r.rules.presetId)?.desc ?? '항목을 직접 조정했습니다.'} · 기록 분류: <b>{official ? '공식 규칙 기반 기록' : '친목 특례 적용 기록'}</b> · 룰 버전 v{r.rules.version}</p>
        <div className="list">
          {RULE_ITEMS.filter((it) => it.id !== 'mulligan').map((it) => {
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
                  <div className="events">{it.options.filter((o) => !o.hidden || o.id === cur.id).map((o) => <button key={o.id} className={`chip ${cur.id === o.id ? 'on' : ''}`} onClick={() => setChoices({ ...r.rules.choices, [it.id]: o.id })}>{o.label}</button>)}</div>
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
