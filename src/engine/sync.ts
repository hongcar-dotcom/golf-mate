// 오프라인 입력 + 재연결 동기화용 병합 로직(셀 단위 최종 수정 우선, 감사 로그 보존).
// 주의: 실제 기기 간 전송(서버/실시간 채널)은 아직 없음 — 병합 규칙과 충돌 감지만 구현·테스트됨.
import type { HoleScore, PlayerId } from './types';

export interface StampedCell { value: HoleScore; updatedAt: number; by: string }
export type CellMap = Record<string, StampedCell>; // key: `${hole}:${playerId}`

export interface Conflict { key: string; local: StampedCell; remote: StampedCell }

export const cellKey = (hole: number, p: PlayerId) => `${hole}:${p}`;

export function mergeCells(local: CellMap, remote: CellMap): { merged: CellMap; conflicts: Conflict[] } {
  const merged: CellMap = { ...local };
  const conflicts: Conflict[] = [];
  for (const [k, r] of Object.entries(remote)) {
    const l = local[k];
    if (!l) { merged[k] = r; continue; }
    const same = JSON.stringify(l.value) === JSON.stringify(r.value);
    if (same) continue;
    if (l.by !== r.by) conflicts.push({ key: k, local: l, remote: r });
    // 최종 수정 우선, 동시각이면 작성자 ID 사전순(결정론적)
    if (r.updatedAt > l.updatedAt || (r.updatedAt === l.updatedAt && r.by > l.by)) merged[k] = r;
  }
  return { merged, conflicts };
}

export interface AuditEntry { at: number; by: string; action: string; detail: string }
