/**
 * 报销方案匹配：给定目标金额与可用发票，找出合计金额最接近目标的若干组合方案。
 *
 * 排序规则（优先级从高到低）：
 *   1. 差额绝对值最小；
 *   2. 同样差额时，优先「不超过目标」的方案；
 *   3. 同样差额时，发票张数更少；
 *   4. 其余按发票 id 字典序保证结果确定。
 *
 * 算法：按金额降序分支定界（Branch & Bound）。当前 K 个最优方案中第 K 名的差额
 * 作为剪枝上界：若当前合计已超过「目标 + 上界」，或加上剩余全部发票仍低于
 * 「目标 - 上界」，则该分支不可能进入前 K，直接剪掉。设置时间上限保证界面响应，
 * 超时返回已找到的较优方案并标记 timedOut。
 *
 * 「方案」按金额组合去重：相同金额构成的不同发票组合只保留一个，让备选方案更有区分度。
 */

export interface PlanItem {
  id: string;
  amountCents: number;
}

export interface ReimbursePlan {
  /** 选中发票的 id（按金额降序） */
  invoiceIds: string[];
  totalCents: number;
  /** total - target：正数为超出，负数为不足 */
  diffCents: number;
  absDiffCents: number;
  count: number;
}

export interface PlanOptions {
  /** 返回方案数量，1..20，默认 5 */
  maxPlans?: number;
  /** 是否允许合计超过目标金额，默认 true */
  allowOver?: boolean;
  /** 搜索时间上限（毫秒），默认 500 */
  timeLimitMs?: number;
  /**
   * 已集齐 maxPlans 个零差额（精确匹配）方案时提前结束，默认 true。
   * 关闭后按完整排序规则（含张数、id）穷尽搜索，适合对拍校验。
   */
  stopOnExact?: boolean;
}

export interface PlanResult {
  plans: ReimbursePlan[];
  /** 是否因达到时间上限提前结束（此时为较优近似解） */
  timedOut: boolean;
  nodes: number;
  elapsedMs: number;
  eligibleTotalCents: number;
  eligibleCount: number;
}

interface Candidate {
  idx: number[];
  sum: number;
  count: number;
  absDiff: number;
  over: number;
  sig: string;
  idsKey: string;
}

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

function compareCandidate(a: Candidate, b: Candidate): number {
  if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
  if (a.over !== b.over) return a.over - b.over;
  if (a.count !== b.count) return a.count - b.count;
  if (a.idsKey !== b.idsKey) return a.idsKey < b.idsKey ? -1 : 1;
  return 0;
}

export function findReimbursementPlans(
  rawItems: PlanItem[],
  targetCents: number,
  options: PlanOptions = {},
): PlanResult {
  const maxPlans = Math.min(20, Math.max(1, Math.floor(options.maxPlans ?? 5)));
  const allowOver = options.allowOver !== false;
  const timeLimitMs = Math.max(1, options.timeLimitMs ?? 500);
  const stopOnExact = options.stopOnExact !== false;
  const start = nowMs();

  const items = rawItems
    .filter((it) => Number.isSafeInteger(it.amountCents) && it.amountCents > 0)
    .sort((a, b) => (b.amountCents !== a.amountCents ? b.amountCents - a.amountCents : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const eligibleTotalCents = items.reduce((s, it) => s + it.amountCents, 0);
  const empty: PlanResult = {
    plans: [],
    timedOut: false,
    nodes: 0,
    elapsedMs: nowMs() - start,
    eligibleTotalCents,
    eligibleCount: items.length,
  };
  if (items.length === 0 || !Number.isSafeInteger(targetCents) || targetCents <= 0) return empty;

  const n = items.length;
  const amt = items.map((it) => it.amountCents);
  const ids = items.map((it) => it.id);
  const suffix = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + amt[i];

  const best: Candidate[] = [];
  let nodes = 0;
  let timedOut = false;
  let perfect = false;

  const insert = (cand: Candidate): void => {
    let pos = 0;
    while (pos < best.length && compareCandidate(best[pos], cand) <= 0) pos++;
    best.splice(pos, 0, cand);
    if (best.length > maxPlans) best.pop();
  };

  const consider = (sum: number, chosen: number[]): void => {
    if (chosen.length === 0) return;
    const over = sum > targetCents ? 1 : 0;
    if (over && !allowOver) return;
    const absDiff = Math.abs(targetCents - sum);
    if (best.length === maxPlans && absDiff > best[maxPlans - 1].absDiff) return;

    let sig = '';
    for (const i of chosen) sig += `${amt[i]},`;
    const idsArr = chosen.map((i) => ids[i]).sort();
    const cand: Candidate = {
      idx: chosen.slice(),
      sum,
      count: chosen.length,
      absDiff,
      over,
      sig,
      idsKey: idsArr.join('|'),
    };

    const existingIdx = best.findIndex((c) => c.sig === sig);
    if (existingIdx >= 0) {
      if (compareCandidate(cand, best[existingIdx]) < 0) {
        best.splice(existingIdx, 1);
        insert(cand);
      }
      return;
    }
    if (best.length < maxPlans) {
      insert(cand);
      return;
    }
    if (compareCandidate(cand, best[best.length - 1]) < 0) {
      best.pop();
      insert(cand);
    }
  };

  const chosen: number[] = [];

  const dfs = (i: number, sum: number): void => {
    if (timedOut || perfect) return;
    nodes++;
    if ((nodes & 1023) === 0 && nowMs() - start > timeLimitMs) {
      timedOut = true;
      return;
    }
    const limit = best.length === maxPlans ? best[maxPlans - 1].absDiff : Infinity;
    if (sum > targetCents + limit) return;
    if (sum + suffix[i] < targetCents - limit) return;
    if (!allowOver && sum > targetCents) return;

    if (sum > 0) {
      consider(sum, chosen);
      // 已集齐 K 个零差额（精确匹配）方案，不可能再有更优差额，提前结束
      if (stopOnExact && best.length === maxPlans && best[maxPlans - 1].absDiff === 0) {
        perfect = true;
        return;
      }
    }
    if (i === n) return;

    // 先尝试「选入」当前发票，再尝试「跳过」，更快逼近目标金额以收紧剪枝上界
    chosen.push(i);
    dfs(i + 1, sum + amt[i]);
    chosen.pop();
    dfs(i + 1, sum);
  };

  dfs(0, 0);

  const plans: ReimbursePlan[] = best.map((c) => ({
    invoiceIds: c.idx.map((i) => ids[i]),
    totalCents: c.sum,
    diffCents: c.sum - targetCents,
    absDiffCents: c.absDiff,
    count: c.count,
  }));

  return {
    plans,
    timedOut,
    nodes,
    elapsedMs: nowMs() - start,
    eligibleTotalCents,
    eligibleCount: items.length,
  };
}
