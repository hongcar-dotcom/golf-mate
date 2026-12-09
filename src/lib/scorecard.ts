// 스코어카드 사진 → AI(Gemini, Firebase AI Logic 무료 요금제)가 코스·홀별 파·화이트 거리를 읽음.
// AI는 틀릴 수 있으므로 결과는 반드시 사람이 확인 후 적용(UI에서 미리보기).
import { SHARE_CONFIG } from './shareConfig';

export interface CardNine { name: string; holes: { par: number; white: number | null }[] }
export interface CardResult { nines: CardNine[]; unit: 'm' | 'yd' | null; note?: string }

export const SCORECARD_PROMPT = `이 이미지는 한국 골프장 스코어카드(또는 코스 안내 화면)입니다.
코스(9홀 단위)별로 홀 1~9의 파(PAR)와 화이트 티(White/화이트/W/레귤러) 거리를 읽어 주세요.
- 화이트 티가 없으면 남성 일반 티(레귤러) 거리를 쓰고 note에 적으세요.
- 거리 단위가 야드(Y, yd)면 unit을 "yd"로, 미터(M, m)면 "m"으로 하세요. 값은 표에 적힌 숫자 그대로.
- 코스 이름(예: 동/서/남, OUT/IN, 레이크/마운틴)이 보이면 name에, 없으면 "OUT","IN".
- 읽을 수 없는 거리는 null. 숫자를 추측하거나 지어내지 마세요.
JSON만 출력: {"unit":"m"|"yd"|null,"note":"",
 "nines":[{"name":"동","holes":[{"par":4,"white":350}, ... 9개]}]}`;

/** AI 응답 텍스트 → 검증된 결과(야드는 미터로 환산). 형식이 틀리면 null */
export function parseScorecard(text: string): CardResult | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let o: { unit?: unknown; note?: unknown; nines?: unknown };
  try { o = JSON.parse(m[0]); } catch { return null; }
  const unit = o.unit === 'yd' ? 'yd' : o.unit === 'm' ? 'm' : null;
  if (!Array.isArray(o.nines)) return null;
  const nines: CardNine[] = [];
  for (const n of o.nines.slice(0, 6) as { name?: unknown; holes?: unknown }[]) {
    if (!Array.isArray(n?.holes) || n.holes.length !== 9) continue;
    const holes = (n.holes as { par?: unknown; white?: unknown }[]).map((h) => {
      const par = typeof h?.par === 'number' ? Math.round(h.par) : NaN;
      let w = typeof h?.white === 'number' ? h.white : null;
      if (w != null && unit === 'yd') w = w * 0.9144;
      w = w != null ? Math.round(w) : null;
      return { par, white: w != null && w >= 50 && w <= 700 ? w : null };
    });
    if (holes.some((h) => !(h.par >= 3 && h.par <= 6))) continue;
    const name = typeof n.name === 'string' && n.name.trim() ? n.name.trim().slice(0, 20) : nines.length === 0 ? 'OUT' : 'IN';
    nines.push({ name: nines.some((x) => x.name === name) ? `${name}${nines.length + 1}` : name, holes });
  }
  return nines.length ? { nines, unit, note: typeof o.note === 'string' ? o.note.slice(0, 200) : undefined } : null;
}

/** 사진을 긴 변 1600px JPEG로 줄여 base64로 */
async function toJpegBase64(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

const MODELS = ['gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash'];

export async function readScorecard(file: File): Promise<CardResult> {
  const [{ initializeApp, getApps }, { getAI, getGenerativeModel, GoogleAIBackend }] = await Promise.all([import('firebase/app'), import('firebase/ai')]);
  const app = getApps()[0] ?? initializeApp({ apiKey: SHARE_CONFIG.apiKey, projectId: SHARE_CONFIG.projectId, appId: SHARE_CONFIG.appId || undefined });
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const data = await toJpegBase64(file);
  let last: unknown = null;
  for (const model of MODELS) {
    try {
      const m = getGenerativeModel(ai, { model, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
      const out = await m.generateContent([SCORECARD_PROMPT, { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data } }]);
      const r = parseScorecard(out.response.text());
      if (!r) throw new Error('스코어카드에서 홀 정보를 찾지 못했어요. 표 전체가 보이게 다시 찍어 주세요.');
      return r;
    } catch (e) {
      last = e;
      const msg = String((e as Error)?.message ?? e);
      if (!/not found|404|not supported|unknown model/i.test(msg)) break; // 모델 문제가 아니면 바로 중단
    }
  }
  const msg = String((last as Error)?.message ?? last);
  if (/no-app-id/i.test(msg)) throw new Error('AI 연결 정보(appId)가 아직 설정되지 않았어요.');
  if (/403|PERMISSION|API has not been used|disabled/i.test(msg)) throw new Error('AI 기능이 아직 켜지지 않았어요(Firebase 콘솔 → AI Logic 시작하기).');
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) throw new Error('오늘 무료 AI 사용량이 다 찼어요. 잠시 후 다시 시도하거나 직접 입력해 주세요.');
  throw last instanceof Error ? last : new Error(msg);
}
