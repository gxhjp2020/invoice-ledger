/** 全局应用状态：发票、报销记录、分类设置与所有写操作 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CategoryDef, Invoice, InvoiceSnapshot, Reimbursement } from '../types';
import {
  adoptReimbursement,
  clearAllData,
  loadAllData,
  putInvoice,
  putInvoices,
  removeInvoice,
  removeInvoices,
  replaceAllData,
  saveCategories as dbSaveCategories,
  undoReimbursement as dbUndoReimbursement,
} from '../db/db';
import { buildBackup, parseBackup } from '../lib/backup';
import { DEFAULT_CATEGORIES, OTHER_CATEGORY_ID, classifyInvoice, normalizeCategories } from '../lib/classifier';
import { downloadBlob, makeBatchNo, uid } from '../lib/format';
import { importInvoiceFiles, type ImportResult } from '../lib/importer';
import type { ReimbursePlan } from '../lib/reimburse';
import { toast } from './toast';

export type InvoicePatch = Partial<
  Pick<Invoice, 'date' | 'amountCents' | 'itemName' | 'seller' | 'invoiceNumber' | 'invoiceCode' | 'invoiceType' | 'category'>
>;

interface AppContextValue {
  loading: boolean;
  loadError: string | null;
  invoices: Invoice[];
  reimbursements: Reimbursement[];
  categories: CategoryDef[];
  categoryMap: Map<string, CategoryDef>;
  importFiles: (files: File[], onProgress?: (done: number, total: number, name: string) => void) => Promise<ImportResult>;
  updateInvoice: (id: string, patch: InvoicePatch) => Promise<void>;
  reclassifyInvoice: (id: string) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  /** 批量删除未报销发票；若包含已报销发票则整体拒绝。返回实际删除数量 */
  deleteInvoices: (ids: string[]) => Promise<number>;
  reclassifyAll: () => Promise<number>;
  updateCategories: (next: CategoryDef[]) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  adoptPlan: (plan: ReimbursePlan, meta: { targetCents: number; year: number; note?: string }) => Promise<Reimbursement>;
  undoReimbursement: (id: string) => Promise<void>;
  exportBackup: () => Promise<void>;
  importBackup: (file: File) => Promise<void>;
  clearAll: () => Promise<void>;
  loadDemo: () => Promise<ImportResult>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用');
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [reimbursements, setReimbursements] = useState<Reimbursement[]>([]);
  const [categories, setCategories] = useState<CategoryDef[]>([]);

  // 用 ref 保存最新值，供异步流程中读取，避免闭包过期
  const invoicesRef = useRef<Invoice[]>([]);
  const reimbursementsRef = useRef<Reimbursement[]>([]);
  const categoriesRef = useRef<CategoryDef[]>([]);
  invoicesRef.current = invoices;
  reimbursementsRef.current = reimbursements;
  categoriesRef.current = categories;

  const applyInvoices = useCallback((updater: (prev: Invoice[]) => Invoice[]) => {
    setInvoices((prev) => {
      const next = updater(prev);
      invoicesRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await loadAllData();
        if (!alive) return;
        setInvoices(data.invoices);
        invoicesRef.current = data.invoices;
        setReimbursements(data.reimbursements);
        reimbursementsRef.current = data.reimbursements;
        setCategories(data.categories);
        categoriesRef.current = data.categories;
      } catch (err) {
        if (alive) setLoadError(err instanceof Error ? err.message : '本地数据加载失败');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const importFiles = useCallback(
    async (files: File[], onProgress?: (done: number, total: number, name: string) => void): Promise<ImportResult> => {
      const result = await importInvoiceFiles(files, invoicesRef.current, categoriesRef.current, onProgress);
      if (result.added.length > 0) {
        await putInvoices(result.added);
        applyInvoices((prev) => [...result.added, ...prev]);
      }
      return result;
    },
    [applyInvoices],
  );

  const updateInvoice = useCallback(
    async (id: string, patch: InvoicePatch): Promise<void> => {
      const inv = invoicesRef.current.find((i) => i.id === id);
      if (!inv) throw new Error('发票不存在');
      if (inv.status === 'reimbursed') throw new Error('已报销发票已锁定，如需修改请先撤销对应报销记录');
      let next: Invoice = { ...inv, ...patch };
      if ('category' in patch && patch.category) {
        next = { ...next, categoryManual: true };
      } else if (patch.itemName !== undefined || patch.seller !== undefined) {
        // 未手动指定分类时，修改项目/销售方后自动重新归类
        if (!next.categoryManual) {
          const cls = classifyInvoice(
            { itemName: next.itemName, itemCategoryHint: next.itemCategoryHint, seller: next.seller },
            categoriesRef.current,
          );
          next = { ...next, category: cls.categoryId };
        }
      }
      next.warnings = computeWarnings(next);
      await putInvoice(next);
      applyInvoices((prev) => prev.map((i) => (i.id === id ? next : i)));
    },
    [applyInvoices],
  );

  const reclassifyInvoice = useCallback(
    async (id: string): Promise<void> => {
      const inv = invoicesRef.current.find((i) => i.id === id);
      if (!inv) return;
      if (inv.status === 'reimbursed') throw new Error('已报销发票已锁定，如需修改请先撤销对应报销记录');
      const cls = classifyInvoice(
        { itemName: inv.itemName, itemCategoryHint: inv.itemCategoryHint, seller: inv.seller },
        categoriesRef.current,
      );
      const next: Invoice = { ...inv, category: cls.categoryId, categoryManual: false };
      await putInvoice(next);
      applyInvoices((prev) => prev.map((i) => (i.id === id ? next : i)));
    },
    [applyInvoices],
  );

  const deleteInvoice = useCallback(
    async (id: string): Promise<void> => {
      const inv = invoicesRef.current.find((i) => i.id === id);
      if (!inv) return;
      if (inv.status === 'reimbursed') throw new Error('已报销发票不可删除，请先撤销对应报销记录');
      await removeInvoice(id);
      applyInvoices((prev) => prev.filter((i) => i.id !== id));
    },
    [applyInvoices],
  );

  const deleteInvoices = useCallback(
    async (ids: string[]): Promise<number> => {
      const unique = Array.from(new Set(ids));
      const targets = unique.map((id) => invoicesRef.current.find((i) => i.id === id)).filter((i): i is Invoice => !!i);
      if (targets.length === 0) return 0;
      const locked = targets.filter((i) => i.status === 'reimbursed');
      if (locked.length > 0) throw new Error(`所选发票中有 ${locked.length} 张已报销，请先撤销对应报销记录再删除`);
      await removeInvoices(targets.map((i) => i.id));
      const removed = new Set(targets.map((i) => i.id));
      applyInvoices((prev) => prev.filter((i) => !removed.has(i.id)));
      return targets.length;
    },
    [applyInvoices],
  );

  const reclassifyAll = useCallback(async (): Promise<number> => {
    const cats = categoriesRef.current;
    const changed: Invoice[] = [];
    const next = invoicesRef.current.map((inv) => {
      if (inv.categoryManual || inv.status === 'reimbursed') return inv;
      const cls = classifyInvoice({ itemName: inv.itemName, itemCategoryHint: inv.itemCategoryHint, seller: inv.seller }, cats);
      if (cls.categoryId !== inv.category) {
        const updated = { ...inv, category: cls.categoryId };
        changed.push(updated);
        return updated;
      }
      return inv;
    });
    if (changed.length > 0) {
      await putInvoices(changed);
      applyInvoices(() => next);
    }
    return changed.length;
  }, [applyInvoices]);

  const updateCategories = useCallback(async (next: CategoryDef[]): Promise<void> => {
    await dbSaveCategories(next);
    setCategories(next);
    categoriesRef.current = next;
  }, []);

  const deleteCategory = useCallback(
    async (id: string): Promise<void> => {
      const cats = categoriesRef.current;
      const target = cats.find((c) => c.id === id);
      if (!target) return;
      if (target.builtin) throw new Error('内置分类不可删除');
      const nextCats = cats.filter((c) => c.id !== id);
      const fallback = nextCats.find((c) => c.id === OTHER_CATEGORY_ID) ?? nextCats[nextCats.length - 1];
      const moved: Invoice[] = [];
      const nextInvoices = invoicesRef.current.map((inv) => {
        if (inv.category !== id) return inv;
        const updated: Invoice = { ...inv, category: fallback.id, categoryManual: false };
        moved.push(updated);
        return updated;
      });
      await dbSaveCategories(nextCats);
      if (moved.length > 0) await putInvoices(moved);
      setCategories(nextCats);
      categoriesRef.current = nextCats;
      applyInvoices(() => nextInvoices);
    },
    [applyInvoices],
  );

  const adoptPlan = useCallback(
    async (plan: ReimbursePlan, meta: { targetCents: number; year: number; note?: string }): Promise<Reimbursement> => {
      const now = new Date();
      const batchNo = makeBatchNo(now, reimbursementsRef.current.map((r) => r.batchNo));
      const invMap = new Map(invoicesRef.current.map((i) => [i.id, i]));
      const catMap = new Map(categoriesRef.current.map((c) => [c.id, c]));
      const items: InvoiceSnapshot[] = plan.invoiceIds.map((id) => {
        const inv = invMap.get(id);
        if (!inv) throw new Error('所选发票已不存在，请重新生成方案');
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          date: inv.date,
          category: inv.category,
          categoryName: catMap.get(inv.category)?.name ?? '其他',
          itemName: inv.itemName,
          seller: inv.seller,
          amountCents: inv.amountCents,
        };
      });
      const record: Reimbursement = {
        id: uid(),
        batchNo,
        createdAt: now.getTime(),
        year: meta.year,
        targetCents: meta.targetCents,
        totalCents: plan.totalCents,
        diffCents: plan.diffCents,
        invoiceIds: [...plan.invoiceIds],
        items,
        note: meta.note ?? '',
      };
      const updated = await adoptReimbursement(record, plan.invoiceIds);
      const updatedMap = new Map(updated.map((i) => [i.id, i]));
      applyInvoices((prev) => prev.map((i) => updatedMap.get(i.id) ?? i));
      setReimbursements((prev) => {
        const next = [record, ...prev];
        reimbursementsRef.current = next;
        return next;
      });
      return record;
    },
    [applyInvoices],
  );

  const undoReimbursement = useCallback(
    async (id: string): Promise<void> => {
      const updated = await dbUndoReimbursement(id);
      const updatedMap = new Map(updated.map((i) => [i.id, i]));
      applyInvoices((prev) => prev.map((i) => updatedMap.get(i.id) ?? i));
      setReimbursements((prev) => {
        const next = prev.filter((r) => r.id !== id);
        reimbursementsRef.current = next;
        return next;
      });
    },
    [applyInvoices],
  );

  const exportBackup = useCallback(async (): Promise<void> => {
    const backup = await buildBackup(invoicesRef.current, reimbursementsRef.current, { categories: categoriesRef.current });
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    downloadBlob(blob, `invoice-ledger-backup-${stamp}.json`);
  }, []);

  const importBackup = useCallback(async (file: File): Promise<void> => {
    const text = await file.text();
    const parsed = parseBackup(text);
    await replaceAllData(parsed.invoices, parsed.reimbursements, parsed.categories);
    setInvoices(parsed.invoices);
    invoicesRef.current = parsed.invoices;
    setReimbursements(parsed.reimbursements);
    reimbursementsRef.current = parsed.reimbursements;
    setCategories(parsed.categories);
    categoriesRef.current = parsed.categories;
  }, []);

  const clearAll = useCallback(async (): Promise<void> => {
    await clearAllData();
    setInvoices([]);
    invoicesRef.current = [];
    setReimbursements([]);
    reimbursementsRef.current = [];
    const fresh = normalizeCategories(DEFAULT_CATEGORIES);
    await dbSaveCategories(fresh);
    setCategories(fresh);
    categoriesRef.current = fresh;
  }, []);

  const loadDemo = useCallback(async (): Promise<ImportResult> => {
    const base = new URL('samples/', document.baseURI).href;
    const manifestRes = await fetch(`${base}manifest.json`);
    if (!manifestRes.ok) throw new Error('示例数据清单不存在');
    const manifest = (await manifestRes.json()) as { files: string[] };
    const files: File[] = [];
    for (const name of manifest.files) {
      const res = await fetch(`${base}${encodeURIComponent(name)}`);
      if (!res.ok) continue;
      const blob = await res.blob();
      files.push(new File([blob], name, { type: 'application/pdf' }));
    }
    if (files.length === 0) throw new Error('未能获取示例发票文件');
    const result = await importFiles(files);
    if (result.added.length === 0) toast.info('示例发票已全部导入过，无需重复载入');
    return result;
  }, [importFiles]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const value = useMemo<AppContextValue>(
    () => ({
      loading,
      loadError,
      invoices,
      reimbursements,
      categories,
      categoryMap,
      importFiles,
      updateInvoice,
      reclassifyInvoice,
      deleteInvoice,
      deleteInvoices,
      reclassifyAll,
      updateCategories,
      deleteCategory,
      adoptPlan,
      undoReimbursement,
      exportBackup,
      importBackup,
      clearAll,
      loadDemo,
    }),
    [
      loading,
      loadError,
      invoices,
      reimbursements,
      categories,
      categoryMap,
      importFiles,
      updateInvoice,
      reclassifyInvoice,
      deleteInvoice,
      deleteInvoices,
      reclassifyAll,
      updateCategories,
      deleteCategory,
      adoptPlan,
      undoReimbursement,
      exportBackup,
      importBackup,
      clearAll,
      loadDemo,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** 根据发票字段重新计算「待核对」警告 */
export function computeWarnings(inv: Pick<Invoice, 'invoiceNumber' | 'date' | 'amountCents' | 'seller' | 'itemName' | 'rawText'>): string[] {
  const warnings: string[] = [];
  if (!inv.rawText) warnings.push('未提取到任何文字（可能是扫描件）');
  if (!inv.invoiceNumber) warnings.push('未识别到发票号码');
  if (!inv.date) warnings.push('未识别到开票日期');
  if (!inv.amountCents) warnings.push('未识别到价税合计金额');
  if (!inv.seller) warnings.push('未识别到销售方名称');
  if (!inv.itemName) warnings.push('未识别到项目名称');
  return warnings;
}
