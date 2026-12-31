/** 统计辅助：按年度、分类汇总发票 */
import type { CategoryDef, Invoice } from '../types';
import { OTHER_CATEGORY_ID } from './classifier';

export function invoiceYear(inv: Invoice): string {
  return inv.date ? inv.date.slice(0, 4) : '';
}

/** 可用于报销：未报销、金额有效、开票日期属于指定年度 */
export function isEligibleForReimbursement(inv: Invoice, year: number): boolean {
  return inv.status === 'unused' && inv.amountCents > 0 && invoiceYear(inv) === String(year);
}

export function sortInvoices(invoices: Invoice[]): Invoice[] {
  return [...invoices].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b.addedAt - a.addedAt;
  });
}

export interface Totals {
  count: number;
  totalCents: number;
  unusedCents: number;
  unusedCount: number;
  reimbursedCents: number;
  reimbursedCount: number;
}

export function calcTotals(invoices: Invoice[]): Totals {
  const t: Totals = {
    count: invoices.length,
    totalCents: 0,
    unusedCents: 0,
    unusedCount: 0,
    reimbursedCents: 0,
    reimbursedCount: 0,
  };
  for (const inv of invoices) {
    t.totalCents += inv.amountCents;
    if (inv.status === 'reimbursed') {
      t.reimbursedCents += inv.amountCents;
      t.reimbursedCount++;
    } else {
      t.unusedCents += inv.amountCents;
      t.unusedCount++;
    }
  }
  return t;
}

export interface CategorySummary {
  category: CategoryDef;
  invoices: Invoice[];
  count: number;
  totalCents: number;
  unusedCents: number;
  unusedCount: number;
  reimbursedCents: number;
  reimbursedCount: number;
}

/** 按分类汇总（保持分类定义顺序，包含暂无发票的分类） */
export function summarizeByCategory(invoices: Invoice[], categories: CategoryDef[]): CategorySummary[] {
  const validIds = new Set(categories.map((c) => c.id));
  const fallbackId = validIds.has(OTHER_CATEGORY_ID) ? OTHER_CATEGORY_ID : categories[categories.length - 1]?.id;
  const buckets = new Map<string, Invoice[]>();
  for (const c of categories) buckets.set(c.id, []);
  for (const inv of invoices) {
    const key = validIds.has(inv.category) ? inv.category : fallbackId;
    if (key && buckets.has(key)) buckets.get(key)!.push(inv);
  }
  return categories.map((category) => {
    const list = sortInvoices(buckets.get(category.id) ?? []);
    const totals = calcTotals(list);
    return {
      category,
      invoices: list,
      count: totals.count,
      totalCents: totals.totalCents,
      unusedCents: totals.unusedCents,
      unusedCount: totals.unusedCount,
      reimbursedCents: totals.reimbursedCents,
      reimbursedCount: totals.reimbursedCount,
    };
  });
}

/** 数据中出现过的年度（倒序），并始终包含当前年份 */
export function availableYears(invoices: Invoice[], currentYear: number): number[] {
  const set = new Set<number>([currentYear]);
  for (const inv of invoices) {
    const y = Number(invoiceYear(inv));
    if (Number.isInteger(y) && y >= 1990 && y <= 2100) set.add(y);
  }
  return [...set].sort((a, b) => b - a);
}
