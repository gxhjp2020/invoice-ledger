/** 用 pdf-lib 把多张发票合并为 A4 双联（每页 2 张）PDF，可附加报销单封面页 */
import { PDFDocument, rgb, type PDFEmbeddedPage } from 'pdf-lib';

export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

export interface MergeOptions {
  /** 在每张纸中间绘制裁剪虚线 */
  cutLine?: boolean;
  /** 报销单封面页 PNG（可多页），按顺序放在发票之前 */
  coverPngs?: Uint8Array[];
}

export interface MergeResult {
  bytes: Uint8Array;
  /** 生成的 A4 双联纸张数 */
  sheetCount: number;
  /** 成功合并的发票页数 */
  pageCount: number;
  /** 无法解析的输入 PDF 下标 */
  failedIndexes: number[];
  /** 存在带旋转角的页面时退回「原尺寸逐页合并」 */
  fullSizeFallback: boolean;
}

interface EmbeddedEntry {
  page: PDFEmbeddedPage;
  w: number;
  h: number;
}

const MARGIN = 16;
const GAP = 10;

export async function mergeInvoicesTwoUp(pdfs: ArrayBuffer[], opts: MergeOptions = {}): Promise<MergeResult> {
  const out = await PDFDocument.create();
  out.setTitle('发票报销打印件');
  out.setCreator('Invoice Ledger');
  out.setProducer('Invoice Ledger');

  for (const png of opts.coverPngs ?? []) {
    const img = await out.embedPng(png);
    const page = out.addPage([A4_WIDTH, A4_HEIGHT]);
    page.drawImage(img, { x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT });
  }

  const entries: EmbeddedEntry[] = [];
  const failedIndexes: number[] = [];
  let pageCount = 0;
  let fullSizeFallback = false;

  for (let idx = 0; idx < pdfs.length; idx++) {
    try {
      const src = await PDFDocument.load(pdfs[idx].slice(0), { ignoreEncryption: true });
      const pages = src.getPages();
      if (pages.length === 0) {
        failedIndexes.push(idx);
        continue;
      }
      const hasRotation = pages.some((p) => {
        const a = ((p.getRotation().angle % 360) + 360) % 360;
        return a !== 0;
      });
      if (hasRotation) {
        // 带旋转角的页面用双联排版容易错位，退回原尺寸逐页追加，保证内容方向正确
        const copied = await out.copyPages(src, pages.map((_, i) => i));
        for (const p of copied) out.addPage(p);
        pageCount += pages.length;
        fullSizeFallback = true;
        continue;
      }
      const embedded = await out.embedPages(pages);
      for (let i = 0; i < pages.length; i++) {
        const size = pages[i].getSize();
        entries.push({ page: embedded[i], w: size.width, h: size.height });
        pageCount++;
      }
    } catch {
      failedIndexes.push(idx);
    }
  }

  const cellW = A4_WIDTH - MARGIN * 2;
  const cellH = (A4_HEIGHT - MARGIN * 2 - GAP) / 2;
  const slotY = [A4_HEIGHT - MARGIN - cellH, MARGIN];
  let sheetCount = 0;

  for (let i = 0; i < entries.length; i += 2) {
    const sheet = out.addPage([A4_WIDTH, A4_HEIGHT]);
    const pair = entries.slice(i, i + 2);
    pair.forEach((e, s) => {
      const scale = Math.min(cellW / e.w, cellH / e.h);
      const w = e.w * scale;
      const h = e.h * scale;
      const x = MARGIN + (cellW - w) / 2;
      const y = slotY[s] + (cellH - h) / 2;
      sheet.drawPage(e.page, { x, y, width: w, height: h });
    });
    if (opts.cutLine && pair.length === 2) {
      sheet.drawLine({
        start: { x: MARGIN, y: A4_HEIGHT / 2 },
        end: { x: A4_WIDTH - MARGIN, y: A4_HEIGHT / 2 },
        thickness: 0.5,
        dashArray: [4, 3],
        color: rgb(0.72, 0.76, 0.82),
      });
    }
    sheetCount++;
  }

  const bytes = await out.save();
  return { bytes, sheetCount, pageCount, failedIndexes, fullSizeFallback };
}
