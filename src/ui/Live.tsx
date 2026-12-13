// 함께하기: 같은 방 코드를 입력한 기기들이 한 라운딩을 동시에 보고·입력·확인한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Action, AppState, SavedRound } from './store';
import { uid } from './store';
import { Modal, copyText } from './common';
import { playerColor } from './rounds';
import { LiveConn, fetchRoom, liveReady, type ConnStatus, type Tree } from './liveClient';
import {
  REACTIONS, editText, holeCheck, isOnline, liveKey, newRoomCode, newer, normalizeCode, open, parseKey, roomId, roomKey, seal,
  type FeedItem, type Member, type Stamp,
} from '../lib/live';
import type { HoleScore } from '../engine/types';

const DEVICE_KEY = 'golfmate.device';
export function deviceId(): string {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d) { d = uid('d'); localStorage.setItem(DEVICE_KEY, d); }
    return d;
  } catch { return 'd-local'; }
}

export interface LiveView {
  ready: boolean; device: string; status: ConnStatus | 'off'; round: SavedRound | null;
  members: Member[]; checks: Record<string, Record<string, number>>; feed: FeedItem[]; bubbles: FeedItem[];
  create: (r: SavedRound) => Promise<string | null>; join: (code: string) => Promise<string | null>; leave: (r: SavedRound) => void;
  setMe: (pid: string) => void; react: (emoji: string, text: string) => void; confirmHole: (hole: number, text: string) => void;
  dismiss: (id: string) => void; nameOf: (device: string) => string;
}
export const LiveCtx = createContext<LiveView>(null as never);
export const useLive = () => useContext(LiveCtx);

type Snapshot = SavedRound & { holeExtras?: Record<number, { manualTeams?: [string[], string[]]; wolfChoice?: string }> };
/** 방에 올리는 라운딩 설정(홀별 점수·내 홀 위치·기록은 제외) */
function metaOf(r: SavedRound): Snapshot {
  const holeExtras: Snapshot['holeExtras'] = {};
  for (const [h, x] of Object.entries(r.data.inputs)) if (x.manualTeams || x.wolfChoice) holeExtras[Number(h)] = { manualTeams: x.manualTeams, wolfChoice: x.wolfChoice as string | undefined };
  const { live: _l, audit: _a, ...rest } = r; void _l; void _a;
  return { ...rest, audit: [], currentHole: 1, data: { ...r.data, inputs: {} }, holeExtras } as Snapshot;
}

export function useLiveProvider(state: AppState, dispatch: (a: Action) => void, toast: (m: string) => void) {
  const device = useMemo(deviceId, []);
  const stateRef = useRef(state); stateRef.current = state;
  const round = state.rounds.find((r) => r.id === state.activeRoundId && r.live) ?? null;
  const roundRef = useRef(round); roundRef.current = round;
  const code = round?.live?.code ?? null;

  const [status, setStatus] = useState<ConnStatus | 'off'>('off');
  const [members, setMembers] = useState<Member[]>([]);
  const [checks, setChecks] = useState<Record<string, Record<string, number>>>({});
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [bubbles, setBubbles] = useState<FeedItem[]>([]);
  const conn = useRef<{ code: string; c: LiveConn; key: CryptoKey } | null>(null);
  const cache = useRef<Record<string, { at: number; v: unknown }>>({});
  const seenFeed = useRef<Set<string>>(new Set());
  const connectedAt = useRef(0);
  const editTimers = useRef<Record<string, { t: ReturnType<typeof setTimeout>; from: HoleScore; hole: number; pid: string }>>({});
  const membersRef = useRef(members); membersRef.current = members;

  const me = round?.live?.me;
  const myName = () => { const r = roundRef.current; return r?.data.players.find((p) => p.id === r.live?.me)?.name ?? `기기 ${device.slice(-3)}`; };
  const nameOf = useCallback((d: string) => (d === device ? myName() : membersRef.current.find((m) => m.device === d)?.name ?? '동반자'), [device]); // eslint-disable-line

  const bubble = useCallback((f: FeedItem) => {
    setBubbles((b) => [...b.filter((x) => x.id !== f.id), f].slice(-2));
    setTimeout(() => setBubbles((b) => b.filter((x) => x.id !== f.id)), f.kind === 'react' ? 4500 : 7000);
  }, []);

  const postFeed = useCallback(async (f: Omit<FeedItem, 'id' | 'at' | 'device' | 'name'>) => {
    const c = conn.current; if (!c) return;
    const item: FeedItem = { ...f, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), device, name: myName() };
    seenFeed.current.add(item.id);
    setFeed((x) => [...x, item].slice(-60));
    if (item.kind === 'react') bubble(item);
    try { await c.c.put(`feed/${item.id}`, { at: item.at, by: device, enc: await seal(c.key, item) }); } catch { /* 오프라인: 말풍선은 전송 생략 */ }
  }, [device, bubble]); // eslint-disable-line

  const presence = useCallback(async (extra: Partial<Member> = {}) => {
    const c = conn.current, r = roundRef.current; if (!c || !r?.live) return;
    const m: Member = { device, name: myName(), pid: r.live.me, hole: r.currentHole, at: Date.now(), editing: null, ...extra };
    try { await c.c.put(`members/${device}`, { at: m.at, enc: await seal(c.key, m) }); } catch { /* 다음 주기에 재시도 */ }
  }, [device]); // eslint-disable-line

  const putCell = useCallback(async (k: string, value: HoleScore | null, stamp: Stamp) => {
    const c = conn.current; if (!c) return;
    await c.c.put(`cells/${k}`, { ...stamp, enc: value ? await seal(c.key, { value }) : null });
  }, []);
  const putMeta = useCallback(async (r: SavedRound) => {
    const c = conn.current; if (!c) return;
    const at = Date.now();
    await c.c.put('meta', { at, by: device, enc: await seal(c.key, metaOf(r)) });
    dispatch({ t: 'liveSet', id: r.id, live: { ...(stateRef.current.rounds.find((x) => x.id === r.id)?.live ?? r.live!), metaAt: at } });
  }, [device, dispatch]);

  // 서버 내용 반영(순서대로 처리)
  const chain = useRef(Promise.resolve());
  const processTree = useCallback((tree: Tree, first: boolean) => {
    chain.current = chain.current.then(async () => {
      const c = conn.current, r = roundRef.current;
      if (!c || !r?.live || !tree) { if (c && r?.live && first && !tree) await reconcile(null); return; }
      const dec = async <T,>(k: string, at: number, enc: string): Promise<T | null> => {
        const hit = cache.current[k];
        if (hit && hit.at === at) return hit.v as T;
        const v = await open<T>(c.key, enc); cache.current[k] = { at, v }; return v;
      };
      // 참가자 접속 현황
      const ms: Member[] = [];
      for (const [d, v] of Object.entries(tree.members ?? {}) as [string, { at: number; enc: string }][]) {
        const m = await dec<Member>(`m:${d}`, v.at, v.enc); if (m) ms.push({ ...m, device: d, at: v.at });
      }
      setMembers(ms.sort((a, b) => a.name.localeCompare(b.name)));
      setChecks(tree.checks ?? {});
      // 설정
      if (tree.meta?.enc && tree.meta.at > r.live.metaAt) {
        const m = await dec<SavedRound>('meta', tree.meta.at, tree.meta.enc);
        if (m) dispatch({ t: 'liveMeta', id: r.id, meta: m, at: tree.meta.at });
      }
      // 점수 칸(최종 수정 우선)
      const cells: Extract<Action, { t: 'liveCells' }>['cells'] = [];
      for (const [k, v] of Object.entries(tree.cells ?? {}) as [string, Stamp & { enc: string | null }][]) {
        const st = { at: v.at, by: v.by };
        const mine = r.live.stamps[k];
        if (!newer(st, mine)) continue;
        const val = v.enc ? (await dec<{ value: HoleScore }>(`c:${k}`, v.at, v.enc))?.value ?? null : null;
        if (v.enc && !val) continue;
        const { hole, pid } = parseKey(k);
        const who = ms.find((m) => m.device === v.by)?.name ?? '동반자';
        const local = r.data.inputs[hole]?.scores[pid];
        if (mine && mine.by === device && Date.now() - mine.at < 90_000 && local?.strokes != null && val && val.strokes !== local.strokes) {
          const p = r.data.players.find((x) => x.id === pid);
          bubble({ id: `w${k}${v.at}`, at: v.at, device: v.by, name: who, kind: 'info', text: `⚠️ 내가 넣은 ${hole}번 홀 ${p?.name} ${local.strokes}타를 ${val.strokes}타로 바꿨어요. 맞는지 확인해 주세요`, hole });
        }
        cells.push({ hole, pid, key: k, value: val, stamp: st, who });
      }
      if (cells.length) dispatch({ t: 'liveCells', id: r.id, cells });
      // 말풍선 피드
      const items: FeedItem[] = [];
      for (const [id, v] of Object.entries(tree.feed ?? {}) as [string, { at: number; enc: string }][]) {
        const f = await dec<FeedItem>(`f:${id}`, v.at, v.enc); if (f) items.push({ ...f, id });
      }
      items.sort((a, b) => a.at - b.at);
      setFeed(items.slice(-60));
      for (const f of items) {
        if (seenFeed.current.has(f.id)) continue;
        seenFeed.current.add(f.id);
        if (f.device !== device && f.at >= connectedAt.current - 5000) bubble(f);
      }
      if (first) await reconcile(tree);
    }).catch(() => { /* 다음 이벤트에서 다시 처리 */ });
  }, [device, dispatch, bubble]); // eslint-disable-line

  /** 연결(재연결) 직후: 내 기기에만 있거나 더 최신인 내용을 올림 — 오프라인 입력 복구 */
  async function reconcile(tree: Tree) {
    const r = stateRef.current.rounds.find((x) => x.id === roundRef.current?.id); if (!r?.live) return;
    if (!tree?.meta) await putMeta(r);
    const remote = (tree?.cells ?? {}) as Record<string, Stamp>;
    const now = Date.now();
    for (const [h, x] of Object.entries(r.data.inputs)) for (const [pid, sc] of Object.entries(x.scores)) {
      const k = liveKey(Number(h), pid);
      let st = r.live.stamps[k];
      if (!st) { st = { at: now, by: device }; dispatch({ t: 'liveStamp', id: r.id, key: k, stamp: st }); }
      if (newer(st, remote[k])) await putCell(k, sc, st).catch(() => undefined);
    }
    await presence();
  }

  // 방 연결
  useEffect(() => {
    if (!code || !liveReady()) { conn.current?.c.close(); conn.current = null; setStatus('off'); setMembers([]); setFeed([]); setChecks({}); return; }
    let alive = true;
    (async () => {
      const [room, key] = await Promise.all([roomId(code), roomKey(code)]);
      if (!alive) return;
      const c = new LiveConn(room, processTree, setStatus);
      conn.current = { code, c, key };
      connectedAt.current = Date.now();
      seenFeed.current = new Set(); cache.current = {};
      c.start();
    })();
    const beat = setInterval(() => { presence(); }, 30_000);
    return () => { alive = false; clearInterval(beat); conn.current?.c.close(); conn.current = null; };
  }, [code]); // eslint-disable-line

  useEffect(() => { if (conn.current) presence(); }, [me, round?.currentHole]); // eslint-disable-line

  /** 기존 dispatch를 감싸 함께하기 중인 라운딩의 변경을 방에 올림 */
  const wrapped = useCallback((a: Action) => {
    const r = 'id' in a ? stateRef.current.rounds.find((x) => x.id === (a as { id: string }).id) : undefined;
    dispatch(a);
    if (!r?.live || !conn.current || r.live.code !== conn.current.code) return;
    if (a.t === 'setScore') {
      const k = liveKey(a.hole, a.player);
      const stamp = { at: Date.now(), by: device };
      dispatch({ t: 'liveStamp', id: r.id, key: k, stamp });
      putCell(k, a.score, stamp).catch(() => undefined);
      const prev = r.data.inputs[a.hole]?.scores[a.player];
      const t = editTimers.current[k];
      if (t) clearTimeout(t.t);
      const from = t?.from ?? prev;
      if (from?.strokes != null) {
        editTimers.current[k] = { from, hole: a.hole, pid: a.player, t: setTimeout(() => {
          delete editTimers.current[k];
          const now = stateRef.current.rounds.find((x) => x.id === r.id)?.data.inputs[a.hole]?.scores[a.player];
          if (now && now.strokes !== from.strokes) postFeed({ kind: 'edit', hole: a.hole, text: editText(a.hole, r.data.players.find((p) => p.id === a.player), from, now) });
        }, 2500) };
      }
      presence({ editing: a.hole });
    } else if (a.t === 'patchRound') {
      const keys = Object.keys(a.patch);
      if (keys.some((k) => k !== 'currentHole' && k !== 'live')) putMeta({ ...r, ...a.patch }).catch(() => undefined);
    }
  }, [device, dispatch, putCell, putMeta, postFeed, presence]);

  const view: LiveView = {
    ready: liveReady(), device, status, round, members, checks, feed, bubbles, nameOf,
    create: async (r) => {
      if (!liveReady()) return null;
      for (let i = 0; i < 5; i++) {
        const c = newRoomCode();
        try { if (await fetchRoom(await roomId(c))) continue; } catch { toast('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요'); return null; }
        dispatch({ t: 'liveSet', id: r.id, live: { code: c, stamps: {}, metaAt: 0, me: r.live?.me } });
        dispatch({ t: 'setActive', id: r.id });
        return c;
      }
      return null;
    },
    join: async (raw) => {
      const c = normalizeCode(raw);
      if (!c) return '방 코드는 영문·숫자 6자리예요';
      if (!liveReady()) return '실시간 서버가 아직 연결되지 않았어요';
      let tree: Tree;
      try { tree = await fetchRoom(await roomId(c)); } catch { return '서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요'; }
      if (!tree?.meta?.enc) return '그 코드의 방이 없어요. 코드를 다시 확인해 주세요';
      const meta = await open<Snapshot>(await roomKey(c), tree.meta.enc);
      if (!meta) return '코드가 맞지 않아요';
      const existing = stateRef.current.rounds.find((x) => x.id === meta.id);
      const pids = meta.data.players.map((p) => p.id);
      const filled = meta.data.holes.filter((h) => pids.every((p) => tree!.cells?.[liveKey(h.number, p)]?.enc));
      const next = meta.data.holes.find((h) => !filled.includes(h))?.number ?? meta.data.holes[meta.data.holes.length - 1]?.number ?? 1;
      if (existing) {
        dispatch({ t: 'liveSet', id: existing.id, live: { ...(existing.live ?? { stamps: {}, metaAt: 0 }), code: c } });
        dispatch({ t: 'setActive', id: existing.id });
      } else {
        const { holeExtras: _h, ...rest } = meta; void _h;
        const r: SavedRound = { ...rest, currentHole: next, audit: [{ at: Date.now(), by: device, action: '함께하기 참가', detail: `방 ${c}` }], live: { code: c, stamps: {}, metaAt: 0 } };
        dispatch({ t: 'upsertRound', round: r });
        dispatch({ t: 'setActive', id: r.id });
      }
      return null;
    },
    leave: (r) => { dispatch({ t: 'liveSet', id: r.id, live: undefined }); },
    setMe: (pid) => {
      const r = roundRef.current; if (!r?.live) return;
      dispatch({ t: 'liveSet', id: r.id, live: { ...r.live, me: pid } });
      const nm = r.data.players.find((p) => p.id === pid)?.name ?? '';
      setTimeout(() => { presence({ name: nm, pid }); postFeed({ kind: 'join', text: `${nm}님이 들어왔어요 👋` }); }, 50);
    },
    react: (emoji, text) => { postFeed({ kind: 'react', emoji, text }); },
    confirmHole: (hole, text) => {
      const c = conn.current; if (!c) return;
      c.c.put(`checks/${hole}/${device}`, Date.now()).catch(() => undefined);
      postFeed({ kind: 'confirm', hole, text });
    },
    dismiss: (id) => setBubbles((b) => b.filter((x) => x.id !== id)),
  };
  return { live: view, dispatch: wrapped };
}

/* ───────────── 화면 조각 ───────────── */

const dot = (s: ConnStatus | 'off') => (s === 'online' ? '🟢' : s === 'connecting' ? '🟡' : '🔴');
function Avatar({ r, m, me }: { r: SavedRound; m: Member; me: boolean }) {
  const i = r.data.players.findIndex((p) => p.id === m.pid);
  const on = isOnline(m);
  const typing = m.editing != null && Date.now() - m.at < 12_000;
  return (
    <span className={`lav ${on ? 'on' : 'off'}`} style={{ ['--pc' as string]: i >= 0 ? playerColor(i) : '#8a958f' }} title={`${m.name}${on ? '' : ' (연결 끊김)'}`}>
      <b>{m.name.slice(0, 1)}</b>{me && <i className="lme">나</i>}
      <small className="num">{typing ? '✏️' : m.hole ? `${m.hole}H` : ''}</small>
    </span>
  );
}

/** 라운딩 화면 상단: 방 코드·접속자·연결 상태. 누르면 방 관리 */
export function LiveBar({ r }: { r: SavedRound }) {
  const live = useLive();
  const [sheet, setSheet] = useState(false);
  if (!r.live) {
    return (
      <>
        <button className="livebtn" onClick={() => setSheet(true)}>👥 함께하기 <span className="small">동반자 휴대폰과 실시간으로 같이 입력·확인</span></button>
        <LiveSheet r={r} open={sheet} onClose={() => setSheet(false)} />
      </>
    );
  }
  const ms = live.members;
  const on = ms.filter((m) => isOnline(m)).length;
  return (
    <>
      <button className="livebar" onClick={() => setSheet(true)} aria-label={`함께하기 방 ${r.live.code}, ${on}명 접속`}>
        <span className="lstat">{dot(live.status)} <b className="num">{r.live.code}</b></span>
        <span className="lavs">{ms.map((m) => <Avatar key={m.device} r={r} m={m} me={m.device === live.device} />)}</span>
        <span className="small">{on}/{r.data.players.length}명</span>
      </button>
      <LiveSheet r={r} open={sheet} onClose={() => setSheet(false)} />
      {!r.live.me && !sheet && <WhoAmI r={r} />}
    </>
  );
}

function shareLink(code: string) {
  const base = typeof location !== 'undefined' ? location.href.split('#')[0] : '';
  return `${base}#join-${code}`;
}

function LiveSheet({ r, open, onClose }: { r: SavedRound; open: boolean; onClose: () => void }) {
  const live = useLive();
  const [busy, setBusy] = useState(false);
  const [armLeave, setArmLeave] = useState(false);
  const code = r.live?.code;
  const msg = code ? `⛳ GOLF MATE 함께하기\n방 코드: ${code}\n아래 링크를 누르거나 앱에서 '코드로 참가'에 코드를 넣어 주세요.\n${shareLink(code)}` : '';
  return (
    <Modal open={open} onClose={onClose} title="👥 함께하기">
      {!live.ready && <div className="card lv-warn small">실시간 서버가 아직 연결되지 않았어요. 관리자가 서버 주소를 설정하면 바로 쓸 수 있어요. (지금은 이 휴대폰에서만 기록됩니다)</div>}
      {live.ready && !code && <>
        <p>방을 만들면 <b>방 코드 6자리</b>가 생겨요. 동반자가 같은 코드를 넣으면 2~5명이 한 스코어카드를 같이 보고, 누가 무엇을 고쳤는지 말풍선으로 알려 줘요.</p>
        <ul className="small mute">
          <li>점수는 누구나 입력 · 고친 사람과 내용이 바로 표시</li>
          <li>홀 확정 = 더블체크 ✓ · 모두 확인하면 🔒</li>
          <li>응원·야유 이모지로 실시간 수다</li>
          <li>방 코드가 곧 암호 — 코드를 아는 사람만 볼 수 있어요</li>
        </ul>
        <button className="btn primary big" disabled={busy} onClick={async () => { setBusy(true); const c = await live.create(r); setBusy(false); if (!c) return; }}>{busy ? '방 만드는 중…' : '방 만들기'}</button>
      </>}
      {code && <>
        <div className="roomcode num" aria-label={`방 코드 ${code.split('').join(' ')}`}>{code}</div>
        <div className="row">
          <button className="btn primary grow" onClick={async () => {
            const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> };
            if (nav.share) { try { await nav.share({ title: 'GOLF MATE 함께하기', text: msg }); return; } catch { /* 취소 */ } }
            await copyText(msg);
          }}>카톡 등으로 초대 보내기</button>
          <button className="btn" onClick={() => copyText(code)}>코드 복사</button>
        </div>
        <h3 style={{ margin: '16px 0 6px' }}>접속 현황 {dot(live.status)} <span className="small mute">{live.status === 'online' ? '실시간 연결됨' : live.status === 'connecting' ? '연결 중' : '연결 끊김 — 입력은 저장되고 다시 연결되면 맞춰져요'}</span></h3>
        <div className="list">
          {r.data.players.map((p, i) => {
            const m = live.members.find((x) => x.pid === p.id);
            return <div key={p.id} className="memrow" style={{ ['--pc' as string]: playerColor(i) }}>
              <span className="pdot" style={{ background: playerColor(i) }} /><b>{p.name}</b>
              <span className="small mute">{m ? (isOnline(m) ? `🟢 ${m.hole ?? '-'}번 홀 보는 중${m.device === live.device ? ' · 나' : ''}` : '⚪ 잠시 연결 끊김') : '아직 참가 전'}</span>
            </div>;
          })}
        </div>
        <h3 style={{ margin: '16px 0 6px' }}>나는 누구?</h3>
        <div className="row">{r.data.players.map((p) => <button key={p.id} className={`chip ${r.live?.me === p.id ? 'on' : ''}`} onClick={() => live.setMe(p.id)}>{p.name}</button>)}</div>
        <HoleStrip r={r} />
        <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => { if (!armLeave) { setArmLeave(true); return; } live.leave(r); setArmLeave(false); onClose(); }}>{armLeave ? '한 번 더 누르면 이 휴대폰만 방에서 나가요(기록은 남음)' : '방에서 나가기'}</button>
      </>}
    </Modal>
  );
}

function WhoAmI({ r }: { r: SavedRound }) {
  const live = useLive();
  const taken = new Set(live.members.filter((m) => m.device !== live.device && isOnline(m)).map((m) => m.pid));
  return createPortal(
    <div className="whoami" role="dialog" aria-label="나는 누구">
      <div className="sheet">
        <h2>나는 누구예요? 🙋</h2>
        <p className="small mute">선택하면 내가 고친 점수에 내 이름이 표시돼요.</p>
        <div className="whogrid">{r.data.players.map((p, i) => <button key={p.id} className="whob" style={{ ['--pc' as string]: playerColor(i) }} onClick={() => live.setMe(p.id)}>
          <b>{p.name}</b>{taken.has(p.id) && <small>다른 휴대폰 사용 중</small>}
        </button>)}</div>
      </div>
    </div>,
    document.body,
  );
}

/** 18홀 현황 띠: 🔒 모두 확인 · ✓ 일부 확인 · ● 입력됨 · ○ 비어 있음 */
export function HoleStrip({ r, onPick }: { r: SavedRound; onPick?: (h: number) => void }) {
  const live = useLive();
  if (!r.live) return null;
  const pids = r.data.players.map((p) => p.id);
  const ms = live.members.length ? live.members : [];
  return (
    <div className="hstrip" aria-label="홀별 확인 현황">
      {r.data.holes.map((h) => {
        const filled = pids.every((p) => r.data.inputs[h.number]?.scores[p]?.strokes != null);
        const c = holeCheck(h.number, pids, r.live!.stamps, live.checks[h.number], ms);
        const st = c.all && filled ? 'lock' : c.stale.length ? 'stale' : c.ok.length && filled ? 'part' : filled ? 'fill' : 'empty';
        const icon = { lock: '🔒', stale: '⚠️', part: '✓', fill: '●', empty: '○' }[st];
        return <button key={h.number} className={`hs ${st} ${h.number === r.currentHole ? 'cur' : ''}`} onClick={() => onPick?.(h.number)} aria-label={`${h.number}번 홀 ${{ lock: '모두 확인', stale: '수정 후 재확인 필요', part: '일부 확인', fill: '입력됨', empty: '비어 있음' }[st]}`}>
          <small className="num">{h.number}</small><span>{icon}</span>
        </button>;
      })}
    </div>
  );
}

/** 현재 홀 더블체크 줄 + 마지막 수정자 */
export function CheckLine({ r, h }: { r: SavedRound; h: number }) {
  const live = useLive();
  if (!r.live) return null;
  const pids = r.data.players.map((p) => p.id);
  const c = holeCheck(h, pids, r.live.stamps, live.checks[h], live.members);
  const editing = live.members.filter((m) => m.device !== live.device && m.editing === h && Date.now() - m.at < 12_000);
  return (
    <div className={`checkline ${c.all ? 'all' : ''}`} role="status">
      <span>{c.all ? '🔒 모두 확인 완료' : `👀 더블체크 ${c.ok.length}/${c.need}`}</span>
      <span className="small">{c.ok.map((d) => `✓${live.nameOf(d)}`).join(' ')}{c.stale.length ? ` · ⚠️ 수정 후 재확인: ${c.stale.map((d) => live.nameOf(d)).join(', ')}` : ''}</span>
      {editing.length > 0 && <span className="small typing">✏️ {editing.map((m) => m.name).join('·')} 입력 중…</span>}
    </div>
  );
}

/** 점수 칸 아래: 마지막으로 입력·수정한 사람 */
export function CellBy({ r, h, pid }: { r: SavedRound; h: number; pid: string }) {
  const live = useLive();
  const st = r.live?.stamps[liveKey(h, pid)];
  if (!r.live || !st) return null;
  const mine = st.by === live.device;
  const ago = Math.max(0, Math.round((Date.now() - st.at) / 60000));
  return <span className={`cellby ${mine ? 'mine' : 'other'}`}>✏️ {mine ? '내가' : `${live.nameOf(st.by)}님이`} 입력 · {ago ? `${ago}분 전` : '방금'}</span>;
}

/** 응원·야유 버튼 */
export function ReactBar() {
  const live = useLive();
  if (!live.round?.live) return null;
  return <div className="reactbar" aria-label="응원 보내기">{REACTIONS.map((x) => <button key={x.emoji} onClick={() => live.react(x.emoji, x.text)} aria-label={x.text}>{x.emoji}</button>)}</div>;
}

/** 화면 위로 떠오르는 말풍선(수정·확정·응원·입장) */
export function Bubbles() {
  const live = useLive();
  const r = live.round;
  if (!r || !live.bubbles.length) return null;
  return (
    <div className="bubbles" aria-live="polite">
      {live.bubbles.map((b) => {
        const m = live.members.find((x) => x.device === b.device);
        const i = r.data.players.findIndex((p) => p.id === m?.pid);
        return <button key={b.id} className={`bubble k-${b.kind}`} style={{ ['--pc' as string]: i >= 0 ? playerColor(i) : '#8a958f' }} onClick={() => live.dismiss(b.id)}>
          <span className="bav">{b.kind === 'react' ? b.emoji : b.name.slice(0, 1)}</span>
          <span className="btxt"><b>{b.name}</b> {b.kind === 'react' ? b.text : b.text}</span>
        </button>;
      })}
    </div>
  );
}

/** 💬 톡: 지금까지의 수정·확정·응원 기록 */
export function FeedList({ r }: { r: SavedRound }) {
  const live = useLive();
  if (!r.live) return <div className="card mute small">함께하기 방을 만들면 동반자들의 수정 내역과 응원이 여기에 쌓여요.</div>;
  const items = live.feed.slice().reverse();
  return (
    <div className="card">
      <h2>💬 라운딩 톡</h2>
      {items.length === 0 && <p className="small mute">아직 메시지가 없어요. 아래 이모지로 응원을 보내 보세요!</p>}
      <div className="feed">
        {items.map((f) => {
          const mine = f.device === live.device;
          const m = live.members.find((x) => x.device === f.device);
          const i = r.data.players.findIndex((p) => p.id === m?.pid);
          return <div key={f.id} className={`fmsg ${mine ? 'mine' : ''} k-${f.kind}`} style={{ ['--pc' as string]: i >= 0 ? playerColor(i) : '#8a958f' }}>
            {!mine && <span className="fname">{f.name}</span>}
            <span className="fb">{f.emoji ? <span className="femo">{f.emoji}</span> : null}{f.text}</span>
            <span className="ftime num">{new Date(f.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>;
        })}
      </div>
      <ReactBar />
    </div>
  );
}

/** 홈: 코드로 참가 */
export function JoinSheet({ open, onClose, initial = '' }: { open: boolean; onClose: () => void; initial?: string }) {
  const live = useLive();
  const [code, setCode] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (initial) setCode(initial); }, [initial]);
  return (
    <Modal open={open} onClose={onClose} title="🔑 코드로 참가">
      {!live.ready && <div className="card lv-warn small">실시간 서버가 아직 연결되지 않았어요.</div>}
      <p className="small mute">동반자에게 받은 영문·숫자 6자리 코드를 넣어 주세요.</p>
      <input className="codein num" value={code} maxLength={8} autoCapitalize="characters" autoComplete="off" inputMode="text" aria-label="방 코드"
        onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(null); }} placeholder="예: K7M2QX" />
      {err && <p className="bad small" role="alert">{err}</p>}
      <button className="btn primary big" disabled={busy || code.replace(/[\s-]/g, '').length < 6} style={{ marginTop: 12 }} onClick={async () => {
        setBusy(true); const e = await live.join(code); setBusy(false);
        if (e) setErr(e); else onClose();
      }}>{busy ? '들어가는 중…' : '참가하기'}</button>
    </Modal>
  );
}
