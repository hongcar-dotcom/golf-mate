// 회원끼리 골프장 코스·홀 정보(파·화이트 거리·좌우 OB) 공유.
// 원칙: 사람이 직접 입력한 값만 올린다. 한 기기 = 한 표(최신 입력), 홀별로 다수결·중앙값으로 합친다.
// 개인정보는 올리지 않는다(이름·위치 없음, 무작위 기기 번호만).
import { SHARE_CONFIG, shareEnabled } from './shareConfig';

export interface SharedHole { par: number; white: number | null; obL: boolean; obR: boolean }
export interface SharedNine { name: string; holes: SharedHole[] }
/** by: 입력자가 공개를 선택한 이름(없으면 익명) */
export interface Contribution { name: string; nines: SharedNine[]; device: string; at: number; by?: string | null }
export interface Credit { by: string | null; at: number; nines: string[]; holes: number }
export interface SharedCourse { nines: SharedNine[]; contributors: number; updatedAt: number; credits: Credit[] }

/** 골프장 이름 → 저장 키(공백·특수문자 제거) */
export function courseKey(name: string): string {
  const k = name.normalize('NFC').replace(/㈜|\(주\)|주식회사/g, '').replace(/[\s/\\.#$[\]?%]/g, '').toLowerCase().slice(0, 100) || 'unknown';
  return /^__.*__$/.test(k) ? 'c' + k : k; // Firestore 예약 이름(__x__) 피하기
}

const int = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : null);

/** 받은 데이터 검사: 이상한 값은 버린다 */
export function sanitize(raw: unknown): Contribution | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== 'string' || typeof o.device !== 'string' || !Array.isArray(o.nines)) return null;
  const nines: SharedNine[] = [];
  for (const n of o.nines.slice(0, 6)) {
    const nn = n as Record<string, unknown>;
    if (typeof nn?.name !== 'string' || !nn.name.trim() || !Array.isArray(nn.holes) || nn.holes.length !== 9) continue;
    const holes: SharedHole[] = [];
    for (const h of nn.holes as Record<string, unknown>[]) {
      const par = int(h?.par); const white = int(h?.white);
      if (par == null || par < 3 || par > 6) { holes.length = 0; break; }
      holes.push({ par, white: white != null && white >= 50 && white <= 700 ? white : null, obL: h.obL === true, obR: h.obR === true });
    }
    if (holes.length === 9) nines.push({ name: nn.name.trim().slice(0, 20), holes });
  }
  const by = typeof o.by === 'string' ? o.by.replace(/[<>]/g, '').trim().slice(0, 20) : '';
  return nines.length ? { name: o.name.slice(0, 100), nines, device: o.device.slice(0, 40), at: int(o.at) ?? 0, by: by || null } : null;
}

const mode = <T,>(xs: T[]): T => {
  const m = new Map<string, { v: T; n: number }>();
  for (const x of xs) { const k = JSON.stringify(x); const e = m.get(k); if (e) e.n++; else m.set(k, { v: x, n: 1 }); }
  return [...m.values()].sort((a, b) => b.n - a.n)[0].v;
};
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const k = s.length >> 1; return s.length % 2 ? s[k] : Math.round((s[k - 1] + s[k]) / 2); };

/** 여러 사람이 올린 정보 → 홀별 합의값(파: 최빈값, 거리: 중앙값, OB: 과반) */
export function consensus(list: Contribution[]): SharedCourse | null {
  const latest = new Map<string, Contribution>();
  for (const c of list) { const p = latest.get(c.device); if (!p || c.at > p.at) latest.set(c.device, c); }
  const cs = [...latest.values()];
  if (!cs.length) return null;
  const byNine = new Map<string, SharedNine[]>();
  for (const c of cs) for (const n of c.nines) byNine.set(n.name, [...(byNine.get(n.name) ?? []), n]);
  const nines = [...byNine.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko')).map(([name, ns]) => ({
    name,
    holes: Array.from({ length: 9 }, (_, i) => {
      const hs = ns.map((n) => n.holes[i]);
      const whites = hs.map((h) => h.white).filter((w): w is number => w != null);
      return { par: mode(hs.map((h) => h.par)), white: whites.length ? median(whites) : null,
        obL: hs.filter((h) => h.obL).length * 2 > hs.length, obR: hs.filter((h) => h.obR).length * 2 > hs.length };
    }),
  }));
  const credits = cs.map((c) => ({ by: c.by ?? null, at: c.at, nines: c.nines.map((n) => n.name),
    holes: c.nines.reduce((s, n) => s + n.holes.filter((h) => h.white != null || h.obL || h.obR).length, 0) })).sort((a, b) => b.at - a.at);
  return { nines, contributors: cs.length, updatedAt: Math.max(...cs.map((c) => c.at)), credits };
}

/** 직접 입력한 정보가 있는 9홀만 올린다(기본값만 있는 코스는 다수결을 흐리므로 제외) */
export const hasUserData = (n: SharedNine) => n.holes.some((h) => h.white != null || h.obL || h.obR);

const base = () => `https://firestore.googleapis.com/v1/projects/${SHARE_CONFIG.projectId}/databases/(default)/documents`;

export async function fetchShared(name: string): Promise<SharedCourse | null> {
  if (!shareEnabled()) return null;
  const res = await fetch(`${base()}/courses/${encodeURIComponent(courseKey(name))}/contribs?pageSize=300&key=${SHARE_CONFIG.apiKey}`);
  if (!res.ok) throw new Error(`공유 정보를 불러오지 못했습니다(${res.status})`);
  const j = (await res.json()) as { documents?: { fields?: { data?: { stringValue?: string } } }[] };
  const list = (j.documents ?? []).map((d) => { try { return sanitize(JSON.parse(d.fields?.data?.stringValue ?? 'null')); } catch { return null; } })
    .filter((x): x is Contribution => !!x);
  return consensus(list);
}

const QUEUE = 'golfmate.shareQueue';
export async function pushShared(c: Contribution): Promise<boolean> {
  if (!shareEnabled()) return false;
  const send = async (x: Contribution) => {
    const body = { fields: { data: { stringValue: JSON.stringify(x) }, device: { stringValue: x.device }, at: { integerValue: String(x.at) }, v: { integerValue: '1' } } };
    const res = await fetch(`${base()}/courses/${encodeURIComponent(courseKey(x.name))}/contribs?key=${SHARE_CONFIG.apiKey}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.ok;
  };
  const q: Contribution[] = (() => { try { return JSON.parse(localStorage.getItem(QUEUE) ?? '[]'); } catch { return []; } })();
  const pending = [...q, c].slice(-20), failed: Contribution[] = [];
  for (const x of pending) { try { if (!(await send(x))) failed.push(x); } catch { failed.push(x); } }
  try { localStorage.setItem(QUEUE, JSON.stringify(failed)); } catch { /* 저장 공간 없음 */ }
  return !failed.some((x) => x === c);
}

/** 이 기기의 무작위 번호(개인 식별 정보 아님) */
export function deviceId(): string {
  try {
    let id = localStorage.getItem('golfmate.device');
    if (!id) { id = 'd' + Math.random().toString(36).slice(2, 12); localStorage.setItem('golfmate.device', id); }
    return id;
  } catch { return 'd-anon'; }
}
