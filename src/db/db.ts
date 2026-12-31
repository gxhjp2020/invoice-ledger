/** IndexedDB 存储层：所有发票 PDF 与数据只保存在当前浏览器本地 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CategoryDef, Invoice, Reimbursement } from '../types';
import { DEFAULT_CATEGORIES, normalizeCategories } from '../lib/classifier';

const DB_NAME = 'invoice-ledger';
const DB_VERSION = 1;

interface SettingsRecord {
  key: string;
  categories: CategoryDef[];
}

interface LedgerDB extends DBSchema {
  invoices: { key: string; value: Invoice };
  reimbursements: { key: string; value: Reimbursement };
  settings: { key: string; value: SettingsRecord };
}

let dbPromise: Promise<IDBPDatabase<LedgerDB>> | null = null;

function getDb(): Promise<IDBPDatabase<LedgerDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LedgerDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('invoices')) db.createObjectStore('invoices', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('reimbursements')) db.createObjectStore('reimbursements', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export interface LoadedData {
  invoices: Invoice[];
  reimbursements: Reimbursement[];
  categories: CategoryDef[];
}

export async function loadAllData(): Promise<LoadedData> {
  const db = await getDb();
  const tx = db.transaction(['invoices', 'reimbursements', 'settings'], 'readonly');
  const [invoices, reimbursements, settings] = await Promise.all([
    tx.objectStore('invoices').getAll(),
    tx.objectStore('reimbursements').getAll(),
    tx.objectStore('settings').get('app'),
    tx.done,
  ]);
  let categories: CategoryDef[];
  if (settings && Array.isArray(settings.categories)) {
    categories = normalizeCategories(settings.categories);
  } else {
    categories = normalizeCategories(DEFAULT_CATEGORIES);
    await saveCategories(categories);
  }
  return {
    invoices: invoices.sort((a, b) => b.addedAt - a.addedAt),
    reimbursements: reimbursements.sort((a, b) => b.createdAt - a.createdAt),
    categories,
  };
}

export async function saveCategories(categories: CategoryDef[]): Promise<void> {
  const db = await getDb();
  await db.put('settings', { key: 'app', categories });
}

export async function putInvoice(inv: Invoice): Promise<void> {
  const db = await getDb();
  await db.put('invoices', inv);
}

export async function putInvoices(list: Invoice[]): Promise<void> {
  if (list.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('invoices', 'readwrite');
  await Promise.all([...list.map((inv) => tx.store.put(inv)), tx.done]);
}

export async function removeInvoice(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('invoices', id);
}

/** 批量删除发票（单个事务，全部成功或全部不生效） */
export async function removeInvoices(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('invoices', 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}

/**
 * 原子化采用报销方案：校验所选发票仍为未报销状态，全部标记为已报销并写入报销记录。
 * 返回更新后的发票列表；若存在状态冲突（如已被其他方案采用）抛出错误且不修改任何数据。
 */
export async function adoptReimbursement(
  record: Reimbursement,
  invoiceIds: string[],
): Promise<Invoice[]> {
  const db = await getDb();
  const tx = db.transaction(['invoices', 'reimbursements'], 'readwrite');
  const store = tx.objectStore('invoices');
  const updated: Invoice[] = [];
  try {
    for (const id of invoiceIds) {
      const inv = await store.get(id);
      if (!inv) throw new Error('所选发票已不存在，请重新生成方案');
      if (inv.status === 'reimbursed') throw new Error(`发票 ${inv.invoiceNumber || inv.fileName} 已被报销，请重新生成方案`);
      const next: Invoice = { ...inv, status: 'reimbursed', reimbursementId: record.id };
      await store.put(next);
      updated.push(next);
    }
    await tx.objectStore('reimbursements').put(record);
    await tx.done;
  } catch (err) {
    tx.abort();
    try {
      await tx.done;
    } catch {
      /* 事务已中止 */
    }
    throw err;
  }
  return updated;
}

/** 撤销报销：恢复发票为未报销并删除记录 */
export async function undoReimbursement(recordId: string): Promise<Invoice[]> {
  const db = await getDb();
  const tx = db.transaction(['invoices', 'reimbursements'], 'readwrite');
  const invStore = tx.objectStore('invoices');
  const updated: Invoice[] = [];
  try {
    const record = await tx.objectStore('reimbursements').get(recordId);
    if (!record) throw new Error('报销记录不存在');
    for (const id of record.invoiceIds) {
      const inv = await invStore.get(id);
      if (inv && inv.reimbursementId === recordId) {
        const next: Invoice = { ...inv, status: 'unused', reimbursementId: null };
        await invStore.put(next);
        updated.push(next);
      }
    }
    await tx.objectStore('reimbursements').delete(recordId);
    await tx.done;
  } catch (err) {
    tx.abort();
    try {
      await tx.done;
    } catch {
      /* 事务已中止 */
    }
    throw err;
  }
  return updated;
}

export async function clearAllData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['invoices', 'reimbursements', 'settings'], 'readwrite');
  await Promise.all([
    tx.objectStore('invoices').clear(),
    tx.objectStore('reimbursements').clear(),
    tx.objectStore('settings').clear(),
    tx.done,
  ]);
}

/** 用备份数据整体替换本地数据 */
export async function replaceAllData(
  invoices: Invoice[],
  reimbursements: Reimbursement[],
  categories: CategoryDef[],
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['invoices', 'reimbursements', 'settings'], 'readwrite');
  await tx.objectStore('invoices').clear();
  await tx.objectStore('reimbursements').clear();
  await tx.objectStore('settings').clear();
  for (const inv of invoices) await tx.objectStore('invoices').put(inv);
  for (const rec of reimbursements) await tx.objectStore('reimbursements').put(rec);
  await tx.objectStore('settings').put({ key: 'app', categories });
  await tx.done;
}
