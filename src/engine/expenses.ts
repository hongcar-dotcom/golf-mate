// 공동 비용 분담 — 실제 비용(원화) 원장. GOLD 원장과 완전히 분리되며 GOLD 결과를 입력으로 받지 않는다.
export interface ExpenseItem {
  id: string;
  label: string; // 캐디피·카트비·식사비·음료비·그늘집·교통비 등
  amount: number; // 원(정수)
  payer: string; // 결제한 사람
  split: 'equal' | 'assigned' | 'ratio';
  participants: string[]; // 분담 대상
  assignedTo?: string; // 지정인 부담
  ratios?: Record<string, number>; // 비율 분담
}

export interface ExpenseResult {
  shares: Record<string, number>; // 각자 부담액
  paid: Record<string, number>; // 각자 결제액
  balance: Record<string, number>; // 결제 − 부담 (+면 받을 돈)
  transfers: { from: string; to: string; amount: number }[];
  total: number;
  errors: string[];
}

/** 원 단위 분배: 나머지 원은 앞사람부터 1원씩(결정론적) → 합계가 항상 일치 */
export function allocate(amount: number, weights: Record<string, number>): Record<string, number> {
  const keys = Object.keys(weights).filter((k) => weights[k] > 0);
  const W = keys.reduce((s, k) => s + weights[k], 0);
  const out: Record<string, number> = {};
  if (!keys.length || W <= 0) return out;
  let used = 0;
  const fracs: { k: string; f: number }[] = [];
  for (const k of keys) {
    const exact = (amount * weights[k]) / W;
    out[k] = Math.floor(exact);
    used += out[k];
    fracs.push({ k, f: exact - out[k] });
  }
  fracs.sort((a, b) => b.f - a.f || keys.indexOf(a.k) - keys.indexOf(b.k));
  for (let i = 0; i < amount - used; i++) out[fracs[i % fracs.length].k] += 1;
  return out;
}

export function settleExpenses(people: string[], items: ExpenseItem[]): ExpenseResult {
  const shares: Record<string, number> = {};
  const paid: Record<string, number> = {};
  const errors: string[] = [];
  people.forEach((p) => { shares[p] = 0; paid[p] = 0; });
  let total = 0;
  for (const it of items) {
    if (!Number.isInteger(it.amount) || it.amount < 0) { errors.push(`${it.label}: 금액은 0 이상의 원 단위 정수여야 합니다.`); continue; }
    if (!people.includes(it.payer)) { errors.push(`${it.label}: 결제자가 참가자 목록에 없습니다.`); continue; }
    let w: Record<string, number> = {};
    if (it.split === 'assigned') {
      if (!it.assignedTo || !people.includes(it.assignedTo)) { errors.push(`${it.label}: 부담자를 지정하세요.`); continue; }
      w[it.assignedTo] = 1;
    } else if (it.split === 'ratio') {
      w = { ...(it.ratios ?? {}) };
      if (!Object.values(w).some((x) => x > 0)) { errors.push(`${it.label}: 비율을 입력하세요.`); continue; }
    } else {
      const ps = it.participants.length ? it.participants : people;
      ps.forEach((p) => (w[p] = 1));
    }
    const a = allocate(it.amount, w);
    for (const [k, v] of Object.entries(a)) shares[k] = (shares[k] ?? 0) + v;
    paid[it.payer] += it.amount;
    total += it.amount;
  }
  const balance: Record<string, number> = {};
  people.forEach((p) => (balance[p] = paid[p] - shares[p]));
  // 최소 이체: 받을 사람/낼 사람 매칭
  const cred = people.filter((p) => balance[p] > 0).map((p) => ({ p, v: balance[p] }));
  const debt = people.filter((p) => balance[p] < 0).map((p) => ({ p, v: -balance[p] }));
  const transfers: ExpenseResult['transfers'] = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].v, cred[j].v);
    if (amt > 0) transfers.push({ from: debt[i].p, to: cred[j].p, amount: amt });
    debt[i].v -= amt; cred[j].v -= amt;
    if (debt[i].v === 0) i++;
    if (cred[j].v === 0) j++;
  }
  const sumShares = Object.values(shares).reduce((s, x) => s + x, 0);
  if (sumShares !== total) errors.push(`검증 실패: 부담 합계 ${sumShares} ≠ 비용 합계 ${total}`);
  return { shares, paid, balance, transfers, total, errors };
}
