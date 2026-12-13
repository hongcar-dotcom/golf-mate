// 화면 설정(기기별): 테마·애니메이션·글자 크기. 경기 기록과 분리된 별도 키에 저장.
import { IS_TEST } from './store';

export type Theme = 'auto' | 'light' | 'dark';
export interface UiPrefs { theme: Theme; motion: 'auto' | 'reduce'; text: 'normal' | 'large' }
const KEY = IS_TEST ? 'golfmate.ui.test' : 'golfmate.ui';
export const DEFAULT_PREFS: UiPrefs = { theme: 'auto', motion: 'auto', text: 'normal' };

export function loadPrefs(): UiPrefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_PREFS; }
}
export function applyPrefs(p: UiPrefs) {
  const el = document.documentElement;
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  const dark = p.theme === 'dark' || (p.theme === 'auto' && !!mq?.matches);
  // 자동이어도 실제 적용된 테마를 data-theme에 적어 CSS가 한 가지 방식으로만 판단하게 한다
  el.setAttribute('data-theme', dark ? 'dark' : 'light');
  el.setAttribute('data-motion', p.motion);
  el.setAttribute('data-text', p.text);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0a120e' : '#0f3b2a');
}
export function savePrefs(p: UiPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* 저장 불가 */ }
  applyPrefs(p);
}

/** 기기 다크모드 전환을 따라가기(테마 '자동'일 때) */
export function watchSystemTheme(get: () => UiPrefs) {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const on = () => applyPrefs(get());
  mq.addEventListener?.('change', on);
  return () => mq.removeEventListener?.('change', on);
}
