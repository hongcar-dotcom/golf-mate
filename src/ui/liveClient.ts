// Firebase Realtime Database REST + 스트리밍(EventSource) 연결. SDK 없이 표준 웹 기능만 사용.
// 서버 주소가 비어 있으면 함께하기 기능은 "준비 중"으로 표시된다(가짜로 작동하는 척하지 않음).
import { IS_TEST } from './store';

/** 운영 서버 주소(Firebase 콘솔 › Realtime Database의 URL). 사용자 승인 후 설정 */
export const LIVE_DB_URL = '';
const OVERRIDE_KEY = 'golfmate.livedb';
export function liveDbUrl(): string {
  let o = '';
  try { o = localStorage.getItem(OVERRIDE_KEY) ?? ''; } catch { /* 저장소 없음 */ }
  return (o || LIVE_DB_URL).replace(/\/+$/, '');
}
export const liveReady = () => !!liveDbUrl();
const ROOT = IS_TEST ? 'roomsTest' : 'rooms';

export type ConnStatus = 'connecting' | 'online' | 'offline';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tree = Record<string, any> | null;

function setPath(tree: Tree, segs: string[], data: unknown, merge: boolean): Tree {
  if (segs.length === 0) {
    if (!merge) return (data as Tree) ?? null;
    const base = { ...(tree ?? {}) };
    for (const [k, v] of Object.entries((data as object) ?? {})) { if (v == null) delete base[k]; else base[k] = v; }
    return base;
  }
  const [h, ...rest] = segs;
  const base = { ...(tree ?? {}) };
  const next = setPath(base[h] ?? null, rest, data, merge);
  if (next == null || (typeof next === 'object' && Object.keys(next).length === 0)) delete base[h]; else base[h] = next;
  return base;
}

export class LiveConn {
  tree: Tree = null;
  private es?: EventSource;
  private url: string;
  private closed = false;
  constructor(private room: string, private onTree: (t: Tree, first: boolean) => void, private onStatus: (s: ConnStatus) => void) {
    this.url = `${liveDbUrl()}/${ROOT}/${room}`;
  }
  start() {
    this.onStatus('connecting');
    const es = new EventSource(`${this.url}.json`);
    this.es = es;
    let first = true;
    const handle = (merge: boolean) => (e: MessageEvent) => {
      try {
        const { path, data } = JSON.parse(e.data) as { path: string; data: unknown };
        this.tree = setPath(this.tree, path.split('/').filter(Boolean), data, merge);
        this.onStatus('online');
        this.onTree(this.tree, first); first = false;
      } catch { /* 형식 오류 무시 */ }
    };
    es.addEventListener('put', handle(false) as EventListener);
    es.addEventListener('patch', handle(true) as EventListener);
    es.addEventListener('open', () => { first = true; });
    es.onerror = () => { if (!this.closed) this.onStatus('offline'); };
  }
  close() { this.closed = true; this.es?.close(); }
  private async send(method: 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
    const r = await fetch(`${this.url}/${path}.json`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error(`live ${method} ${r.status}`);
  }
  put(path: string, v: unknown) { return this.send('PUT', path, v); }
  patch(path: string, v: unknown) { return this.send('PATCH', path, v); }
}

/** 참가 전에 방 내용을 한 번 읽기 */
export async function fetchRoom(room: string): Promise<Tree> {
  const r = await fetch(`${liveDbUrl()}/${ROOT}/${room}.json`);
  if (!r.ok) throw new Error(`live GET ${r.status}`);
  return (await r.json()) as Tree;
}
