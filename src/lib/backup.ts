/** 备份导出 / 导入（JSON，内嵌 PDF 的 Base64） */
import type { BackupFile, Invoice, Reimbursement, Settings } from '../types';
import { normalizeCategories } from './classifier';
import { arrayBufferToBase64, base64ToUint8Array } from './format';

export async function buildBackup(
  invoices: Invoice[],
  reimbursements: Reimbursement[],
  settings: Settings,
): Promise<BackupFile> {
  const out: BackupFile['invoices'] = [];
  for (const inv of invoices) {
    const { pdf, ...meta } = inv;
    const buf = await pdf.arrayBuffer();
    out.push({ ...meta, pdfBase64: arrayBufferToBase64(buf) });
  }
  return {
    app: 'invoice-ledger',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    reimbursements,
    invoices: out,
  };
}

export interface ParsedBackup {
  invoices: Invoice[];
  reimbursements: Reimbursement[];
  categories: Settings['categories'];
}

export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('备份文件不是有效的 JSON');
  }
  const b = data as Partial<BackupFile>;
  if (!b || b.app !== 'invoice-ledger' || !Array.isArray(b.invoices)) {
    throw new Error('备份文件格式不正确（缺少 invoice-ledger 标识）');
  }
  const invoices: Invoice[] = b.invoices.map((raw) => {
    if (!raw || typeof raw.id !== 'string' || typeof raw.pdfBase64 !== 'string') {
      throw new Error('备份文件中的发票数据不完整');
    }
    const { pdfBase64, ...meta } = raw;
    const bytes = base64ToUint8Array(pdfBase64);
    return {
      ...(meta as Omit<Invoice, 'pdf'>),
      amountCents: Number(meta.amountCents) || 0,
      warnings: Array.isArray(meta.warnings) ? meta.warnings : [],
      rawText: typeof meta.rawText === 'string' ? meta.rawText : '',
      categoryManual: Boolean(meta.categoryManual),
      invoiceCode: meta.invoiceCode ?? '',
      itemCategoryHint: meta.itemCategoryHint ?? '',
      reimbursementId: meta.reimbursementId ?? null,
      pdf: new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    };
  });
  const reimbursements: Reimbursement[] = Array.isArray(b.reimbursements) ? b.reimbursements : [];
  const categories = normalizeCategories(b.settings?.categories);
  return { invoices, reimbursements, categories };
}
