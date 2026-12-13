// 함께하기(실시간 방): 방 코드·암호화·셀 병합·확인(더블 체크)·말풍선 문구.
// 서버(Firebase Realtime Database)에는 방 코드에서 만든 해시 경로와 암호문만 저장된다.
// 같은 방 코드를 아는 기기만 내용을 읽을 수 있다(코드 = 암호 키).
import type { HoleScore, Player, PlayerId } from '../engine/types';

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0·O·1·I 제외
export function newRoomCode(rand: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]).join('');
}
/** 입력값 정리: 소문자·공백·하이픈 허용. 코드에 없는 글자가 있으면 null */
export function normalizeCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== 6) return null;
  for (const ch of s) if (!CODE_CHARS.includes(ch)) return null;
  return s;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u: Uint8Array) => { let s = ''; u.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');

/** 서버 경로용 방 ID(코드 자체는 서버에 보내지 않음) */
export async function roomId(code: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(`golfmate-room:${code}`))).slice(0, 24);
}
export async function roomKey(code: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('golfmate-live-v1'), iterations: 60000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64(out);
}
export async function open<T>(key: CryptoKey, s: string): Promise<T | null> {
  try {
    const u = unb64(s);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
    return JSON.parse(dec.decode(pt)) as T;
  } catch { return null; }
}

/** 셀 키: 서버 경로에 쓸 수 있는 문자만 */
export const liveKey = (hole: number, pid: PlayerId) => `${hole}_${pid}`;
export const parseKey = (k: string) => { const i = k.indexOf('_'); return { hole: Number(k.slice(0, i)), pid: k.slice(i + 1) }; };

export interface Stamp { at: number; by: string }
/** 최종 수정 우선, 같은 시각이면 기기 ID 사전순(모든 기기에서 같은 결과) */
export const newer = (a: Stamp, b: Stamp | undefined) => !b || a.at > b.at || (a.at === b.at && a.by > b.by);

export interface Member { device: string; name: string; pid?: string; hole?: number; at: number; editing?: number | null }
export const ONLINE_MS = 70_000;
export const isOnline = (m: Pick<Member, 'at'>, now = Date.now()) => now - m.at < ONLINE_MS;

/** 홀 확인 현황: 각 기기의 확인 시각이 그 홀 마지막 수정 이후여야 유효 */
export function holeCheck(hole: number, pids: string[], stamps: Record<string, Stamp>, checks: Record<string, number> | undefined, members: Member[]) {
  const last = Math.max(0, ...pids.map((p) => stamps[liveKey(hole, p)]?.at ?? 0));
  const ok: string[] = [], stale: string[] = [];
  for (const m of members) {
    const at = checks?.[m.device];
    if (at == null) continue;
    (at >= last ? ok : stale).push(m.device);
  }
  const need = members.length;
  return { ok, stale, need, all: need > 0 && ok.length >= need, last };
}

export const scoreText = (s?: HoleScore | null) => (s?.strokes == null ? '–' : String(s.strokes));
export function editText(hole: number, p: Player | undefined, from: HoleScore | undefined | null, to: HoleScore) {
  return `${hole}번 홀 ${p?.name ?? '?'} ${scoreText(from)}→${scoreText(to)}타로 수정`;
}

export type FeedKind = 'edit' | 'confirm' | 'react' | 'join' | 'info';
export interface FeedItem { id: string; at: number; device: string; name: string; kind: FeedKind; text: string; emoji?: string; hole?: number }

export const REACTIONS: { emoji: string; text: string }[] = [
  { emoji: '👏', text: '나이스 샷!' }, { emoji: '🔥', text: '오늘 불붙었네!' }, { emoji: '😂', text: '아이고~' },
  { emoji: '🙏', text: '한 번만 봐줘요' }, { emoji: '⛳', text: '붙여라 붙여!' }, { emoji: '🍺', text: '19번 홀 콜?' },
];
