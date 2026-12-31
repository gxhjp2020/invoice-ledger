/** 打印与导出编排：渲染发票页面 → 生成打印 HTML / 合并 PDF */
import type { Invoice, Reimbursement } from '../types';
import { downloadBlob } from './format';
import { renderCoverPngs } from './coverCanvas';
import { mergeInvoicesTwoUp } from './mergePdf';
import { renderPdfPages } from './pdfRender';
import { buildPrintDocumentHtml, type PrintCoverData, type PrintItem, type PrintPageImage } from './printDoc';

/** 从报销记录生成封面数据 */
export function coverFromRecord(record: Reimbursement, autoPrint = false): PrintCoverData {
  const items: PrintItem[] = record.items.map((it) => ({
    date: it.date,
    categoryName: it.categoryName,
    itemName: it.itemName,
    seller: it.seller,
    invoiceNumber: it.invoiceNumber,
    amountCents: it.amountCents,
  }));
  return {
    batchNo: record.batchNo,
    createdAt: record.createdAt,
    year: record.year,
    targetCents: record.targetCents,
    totalCents: record.totalCents,
    diffCents: record.diffCents,
    items,
    autoPrint,
  };
}

/** 按发票 id 顺序读取 PDF 字节；若发票已被删除则抛错 */
export async function collectInvoiceBuffers(invoiceIds: string[], invoices: Invoice[]): Promise<ArrayBuffer[]> {
  const map = new Map(invoices.map((i) => [i.id, i]));
  const out: ArrayBuffer[] = [];
  for (const id of invoiceIds) {
    const inv = map.get(id);
    if (!inv) throw new Error('部分发票已不存在，无法生成打印件');
    out.push(await inv.pdf.arrayBuffer());
  }
  return out;
}

/**
 * 同步打开一个空白窗口用于承载打印文档。
 * 必须在用户点击事件中同步调用，避免被浏览器弹窗拦截。
 */
export function preopenPrintWindow(): Window | null {
  try {
    return window.open('about:blank', '_blank');
  } catch {
    return null;
  }
}

export async function renderInvoiceImages(pdfBuffers: ArrayBuffer[], targetWidth = 1240): Promise<PrintPageImage[]> {
  const pages: PrintPageImage[] = [];
  for (const buf of pdfBuffers) {
    const rendered = await renderPdfPages(buf, { targetWidth, format: 'image/jpeg', quality: 0.92 });
    for (const p of rendered) pages.push({ dataUrl: p.dataUrl, width: p.width, height: p.height });
  }
  return pages;
}

export function writePrintDocument(win: Window | null, cover: PrintCoverData, pages: PrintPageImage[]): void {
  const html = buildPrintDocumentHtml(cover, pages);
  let target = win;
  if (!target || target.closed) target = window.open('', '_blank');
  if (!target) throw new Error('浏览器拦截了打印窗口，请允许本站弹出窗口后重试');
  target.document.open();
  target.document.write(html);
  target.document.close();
  try {
    target.focus();
  } catch {
    /* 忽略 */
  }
}

/** 打开打印窗口并写入「报销单 + 发票附件」打印文档（自动调起打印对话框） */
export async function printReimbursement(record: Reimbursement, invoices: Invoice[], preopened?: Window | null): Promise<void> {
  const buffers = await collectInvoiceBuffers(record.invoiceIds, invoices);
  const pages = await renderInvoiceImages(buffers);
  const cover = coverFromRecord(record, true);
  writePrintDocument(preopened ?? null, cover, pages);
}

/** 导出合并 PDF：报销单封面页 + 选中发票 A4 双联，自动下载 */
export async function exportReimbursementPdf(record: Reimbursement, invoices: Invoice[], filename?: string): Promise<{ sheetCount: number; pageCount: number; failedIndexes: number[] }> {
  const buffers = await collectInvoiceBuffers(record.invoiceIds, invoices);
  const cover = coverFromRecord(record, false);
  const coverPngs = await renderCoverPngs(cover);
  const result = await mergeInvoicesTwoUp(buffers, { coverPngs, cutLine: true });
  const blob = new Blob([result.bytes.slice().buffer], { type: 'application/pdf' });
  const safeNo = record.batchNo.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
  downloadBlob(blob, filename ?? `报销单_${safeNo}.pdf`);
  return { sheetCount: result.sheetCount, pageCount: result.pageCount, failedIndexes: result.failedIndexes };
}
