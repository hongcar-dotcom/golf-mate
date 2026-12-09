import type { EngineResult, GameConfig, PlayerId } from '../engine/types';

/** 정산표·현황판용 요약. GOLD는 가상 점수이며 현금과 무관하다. */
export interface SettleRow {
  pid: PlayerId;
  rank: number;
  final: number;
  /** 시작 대비 증감(공동 풀 적립 방식이면 시작 GOLD 기준) */
  change: number;
  /** 게임별 순증감(큰 절댓값 순) */
  byGame: { label: string; amount: number }[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function settlementRows(cfg: GameConfig, res: EngineResult, ids: PlayerId[]): SettleRow[] {
  const labelOf = (slot: string) => cfg.slots.find((s) => s.uid === slot)?.label ?? (slot === 'settle' ? '종료 정산' : slot);
  const order = ids.slice().sort((a, b) => (res.balances[b] ?? 0) - (res.balances[a] ?? 0));
  return order.map((pid) => {
    const m: Record<string, number> = {};
    for (const e of res.ledger) {
      if (e.slot === 'setup') continue;
      const d = (e.to === pid ? e.amount : 0) - (e.from === pid ? e.amount : 0);
      if (d) m[labelOf(e.slot)] = r2((m[labelOf(e.slot)] ?? 0) + d);
    }
    const final = res.balances[pid] ?? 0;
    const start = cfg.poolFunding === 'contribute' ? cfg.startGold : (res.history[0]?.balances[pid] ?? 0);
    const rank = order.filter((q) => (res.balances[q] ?? 0) > final).length + 1;
    return {
      pid, rank, final, change: r2(final - start),
      byGame: Object.entries(m).filter(([, v]) => v !== 0).map(([label, amount]) => ({ label, amount })).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
    };
  });
}

/** 홀별 순위(동점은 같은 순위). history[i] 기준 */
export function rankHistory(res: EngineResult, ids: PlayerId[]): { hole: number; rank: Record<PlayerId, number> }[] {
  return res.history.map((h) => {
    const rank: Record<PlayerId, number> = {};
    for (const p of ids) rank[p] = ids.filter((q) => (h.balances[q] ?? 0) > (h.balances[p] ?? 0)).length + 1;
    return { hole: h.hole, rank };
  });
}
