/** 发票文件导入：解析 PDF 文本 → 结构化字段 → 自动归类 */
import type { CategoryDef, Invoice } from '../types';
import { classifyInvoice } from './classifier';
import { uid } from './format';
import { parseInvoiceText } from './invoiceParser';
import { extractPdfText } from './pdfText';

export const MAX_PDF_SIZE = 50 * 1024 * 1024;

export interface ImportResult {
  added: Invoice[];
  /** 被跳过的重复文件（文件名） */
  duplicates: string[];
  failed: { name: string; reason: string }[];
  /** 已导入但存在识别警告、需要人工核对的发票 */
  needsReview: number;
}

export async function parseInvoiceFile(file: File, categories: CategoryDef[]): Promise<Invoice> {
  if (file.size > MAX_PDF_SIZE) throw new Error('文件超过 50MB 限制');
  const buf = await file.arrayBuffer();
  // 检查 PDF 魔数
  const head = new Uint8Array(buf.slice(0, 5));
  const isPdf = head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  if (!isPdf) throw new Error('不是有效的 PDF 文件');

  let lines: string[] = [];
  let pageCount = 1;
  try {
    const extracted = await extractPdfText(buf);
    lines = extracted.lines;
    pageCount = extracted.pageCount;
  } catch {
    throw new Error('PDF 解析失败（可能已加密或损坏）');
  }

  const parsed = parseInvoiceText(lines);
  const cls = classifyInvoice(
    { itemName: parsed.itemName, itemCategoryHint: parsed.itemCategoryHint, seller: parsed.seller },
    categories,
  );
  const warnings = [...parsed.warnings];
  if (lines.length === 0) warnings.push('未提取到任何文字（可能是扫描件）');

  return {
    id: uid(),
    fileName: file.name,
    fileSize: file.size,
    pdf: new Blob([buf], { type: 'application/pdf' }),
    pageCount,
    addedAt: Date.now(),
    invoiceNumber: parsed.invoiceNumber,
    invoiceCode: parsed.invoiceCode,
    invoiceType: parsed.invoiceType,
    date: parsed.date,
    amountCents: parsed.amountCents ?? 0,
    seller: parsed.seller,
    buyer: parsed.buyer,
    itemName: parsed.itemName,
    itemCategoryHint: parsed.itemCategoryHint,
    category: cls.categoryId,
    categoryManual: false,
    status: 'unused',
    reimbursementId: null,
    warnings,
    rawText: parsed.rawText,
  };
}

/** 重复判定：发票号码相同（非空），或文件名与大小都相同 */
export function isDuplicateInvoice(
  existing: Pick<Invoice, 'invoiceNumber' | 'fileName' | 'fileSize'>[],
  candidate: Pick<Invoice, 'invoiceNumber' | 'fileName' | 'fileSize'>,
): boolean {
  return existing.some((inv) => {
    if (candidate.invoiceNumber && inv.invoiceNumber && inv.invoiceNumber === candidate.invoiceNumber) return true;
    return inv.fileName === candidate.fileName && inv.fileSize === candidate.fileSize;
  });
}

export async function importInvoiceFiles(
  files: File[],
  existing: Invoice[],
  categories: CategoryDef[],
  onProgress?: (done: number, total: number, name: string) => void,
): Promise<ImportResult> {
  const result: ImportResult = { added: [], duplicates: [], failed: [], needsReview: 0 };
  const seen = existing.map((i) => ({ invoiceNumber: i.invoiceNumber, fileName: i.fileName, fileSize: i.fileSize }));
  const total = files.length;
  for (let i = 0; i < total; i++) {
    const file = files[i];
    onProgress?.(i, total, file.name);
    try {
      const inv = await parseInvoiceFile(file, categories);
      if (isDuplicateInvoice(seen, inv)) {
        result.duplicates.push(file.name);
        continue;
      }
      seen.push({ invoiceNumber: inv.invoiceNumber, fileName: inv.fileName, fileSize: inv.fileSize });
      if (inv.warnings.length > 0) result.needsReview++;
      result.added.push(inv);
    } catch (err) {
      result.failed.push({ name: file.name, reason: err instanceof Error ? err.message : '解析失败' });
    }
  }
  onProgress?.(total, total, '');
  return result;
}
