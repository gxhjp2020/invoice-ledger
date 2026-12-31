import { describe, expect, it } from 'vitest';
import { findReimbursementPlans, type PlanItem, type ReimbursePlan } from '../src/lib/reimburse';

const item = (id: string, yuan: number): PlanItem => ({ id, amountCents: Math.round(yuan * 100) });

/** 暴力枚举，用于校验算法最优性（仅适用于小规模输入） */
function bruteForce(
  items: PlanItem[],
  targetCents: number,
  maxPlans: number,
  allowOver: boolean,
): { invoiceIds: string[]; totalCents: number }[] {
  interface C {
    ids: string[];
    sum: number;
    count: number;
    absDiff: number;
    over: number;
    sig: string;
  }
  const all: C[] = [];
  const n = items.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    const ids: string[] = [];
    const amounts: number[] = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        sum += items[i].amountCents;
        ids.push(items[i].id);
        amounts.push(items[i].amountCents);
      }
    }
    if (!allowOver && sum > targetCents) continue;
    all.push({
      ids: ids.sort(),
      sum,
      count: ids.length,
      absDiff: Math.abs(targetCents - sum),
      over: sum > targetCents ? 1 : 0,
      sig: amounts.sort((a, b) => b - a).join(','),
    });
  }
  all.sort((a, b) => {
    if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
    if (a.over !== b.over) return a.over - b.over;
    if (a.count !== b.count) return a.count - b.count;
    const ka = a.ids.join('|');
    const kb = b.ids.join('|');
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const seen = new Set<string>();
  const out: C[] = [];
  for (const c of all) {
    if (seen.has(c.sig)) continue;
    seen.add(c.sig);
    out.push(c);
    if (out.length >= maxPlans) break;
  }
  return out.map((c) => ({ invoiceIds: c.ids, totalCents: c.sum }));
}

describe('reimburse：报销方案匹配', () => {
  it('优先精确匹配，且张数更少的方案排前', () => {
    const items = [item('a', 100), item('b', 200), item('c', 300)];
    const res = findReimbursementPlans(items, 30000, { maxPlans: 3, timeLimitMs: 3000 });
    expect(res.plans[0].totalCents).toBe(30000);
    expect(res.plans[0].invoiceIds).toEqual(['c']);
    expect(res.plans[1].totalCents).toBe(30000);
    expect([...res.plans[1].invoiceIds].sort()).toEqual(['a', 'b']);
    expect(res.plans).toHaveLength(3);
    expect(res.timedOut).toBe(false);
  });

  it('同样差额时优先不超过目标的方案', () => {
    const items = [item('under', 90), item('over', 110)];
    const res = findReimbursementPlans(items, 10000, { maxPlans: 2 });
    expect(res.plans[0].invoiceIds).toEqual(['under']);
    expect(res.plans[0].diffCents).toBe(-1000);
    expect(res.plans[1].invoiceIds).toEqual(['over']);
    expect(res.plans[1].diffCents).toBe(1000);
  });

  it('allowOver=false 时排除超出目标的方案', () => {
    const items = [item('a', 200), item('b', 150), item('c', 60)];
    const res = findReimbursementPlans(items, 30000, { maxPlans: 5, allowOver: false });
    expect(res.plans.length).toBeGreaterThan(0);
    for (const p of res.plans) {
      expect(p.totalCents).toBeLessThanOrEqual(30000);
      expect(p.invoiceIds).not.toEqual(expect.arrayContaining(['a', 'b', 'c']));
    }
    expect(res.plans[0].invoiceIds).toEqual(['a', 'c']);
    expect(res.plans[0].totalCents).toBe(26000);
    expect(res.plans.some((p) => p.totalCents === 35000)).toBe(false);
  });

  it('相同金额构成的不同发票组合只保留一个方案', () => {
    const items = [item('a', 100), item('b', 100), item('c', 50)];
    const res = findReimbursementPlans(items, 10000, { maxPlans: 5 });
    const sums = res.plans.map((p) => p.totalCents);
    expect(new Set(sums).size).toBe(sums.length);
    expect(res.plans[0].invoiceIds).toEqual(['a']); // id 字典序更小者胜出
  });

  it('目标高于全部可用发票时，最优为全选', () => {
    const items = [item('a', 100), item('b', 200)];
    const res = findReimbursementPlans(items, 100000, { maxPlans: 5 });
    expect(res.plans[0].invoiceIds).toEqual(['b', 'a']);
    expect(res.plans[0].totalCents).toBe(30000);
    expect(res.plans[0].diffCents).toBe(-70000);
    expect(res.eligibleTotalCents).toBe(30000);
  });

  it('边界：空输入、零目标、无有效金额', () => {
    expect(findReimbursementPlans([], 10000).plans).toEqual([]);
    expect(findReimbursementPlans([item('a', 10)], 0).plans).toEqual([]);
    expect(findReimbursementPlans([{ id: 'z', amountCents: 0 }], 10000).plans).toEqual([]);
  });

  it('超时保护：大规模输入在时间上限内返回并标记 timedOut', () => {
    const items: PlanItem[] = [];
    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 160; i++) items.push({ id: `inv-${i}`, amountCents: Math.floor(rand() * 500000) + 101 });
    const t0 = Date.now();
    const res = findReimbursementPlans(items, 1234567, { maxPlans: 5, timeLimitMs: 30 });
    const elapsed = Date.now() - t0;
    expect(res.timedOut).toBe(true);
    expect(elapsed).toBeLessThan(1500);
    expect(res.plans.length).toBeGreaterThan(0);
    for (const p of res.plans) {
      const sum = p.invoiceIds.reduce((s, id) => s + items.find((it) => it.id === id)!.amountCents, 0);
      expect(sum).toBe(p.totalCents);
      expect(p.count).toBe(p.invoiceIds.length);
    }
  });

  it('中等规模（60 张）默认时间上限内得到近似精确解', () => {
    const items: PlanItem[] = [];
    let seed = 7;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 60; i++) items.push({ id: `inv-${i}`, amountCents: Math.floor(rand() * 1000000) + 500 });
    const res = findReimbursementPlans(items, 2345678, { maxPlans: 5, timeLimitMs: 800 });
    expect(res.plans.length).toBe(5);
    expect(res.timedOut).toBe(false);
    expect(res.plans[0].absDiffCents).toBeLessThanOrEqual(100);
    for (let i = 1; i < res.plans.length; i++) {
      expect(res.plans[i].absDiffCents).toBeGreaterThanOrEqual(res.plans[i - 1].absDiffCents);
    }
  });
});

describe('reimburse：与暴力枚举对拍', () => {
  it('随机小规模输入下结果与暴力枚举完全一致', () => {
    let seed = 20261231;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 40; round++) {
      const n = 4 + Math.floor(rand() * 11); // 4..14
      const items: PlanItem[] = [];
      for (let i = 0; i < n; i++) {
        items.push({ id: `id-${String.fromCharCode(97 + i)}`, amountCents: (Math.floor(rand() * 60) + 1) * 100 });
      }
      const target = (Math.floor(rand() * 80) + 5) * 100;
      const maxPlans = 1 + Math.floor(rand() * 6);
      const allowOver = rand() > 0.3;
      const expected = bruteForce(items, target, maxPlans, allowOver);
      const actual: ReimbursePlan[] = findReimbursementPlans(items, target, {
        maxPlans,
        allowOver,
        timeLimitMs: 20000,
        stopOnExact: false,
      }).plans;
      const normalize = (plans: { invoiceIds: string[]; totalCents: number }[]) =>
        plans.map((p) => ({ ids: [...p.invoiceIds].sort(), sum: p.totalCents }));
      expect(normalize(actual)).toEqual(normalize(expected));
    }
  });
});
