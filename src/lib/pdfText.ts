/** 从 PDF 字节提取文本行（用于发票字段解析） */
import { openPdfDocument } from './pdfjs';
import { buildTextLines, type RawTextItem } from './textLayout';

export interface ExtractedPdfText {
  lines: string[];
  pageCount: number;
}

export async function extractPdfText(data: ArrayBuffer): Promise<ExtractedPdfText> {
  const { doc, destroy } = await openPdfDocument(data);
  try {
    const lines: string[] = [];
    const maxPages = Math.min(doc.numPages, 10);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const items: RawTextItem[] = [];
      for (const raw of content.items) {
        if (!('str' in raw)) continue;
        const str = raw.str;
        if (!str || str.trim() === '') continue;
        const tr = raw.transform as number[];
        const fontSize = Math.hypot(tr[2], tr[3]) || raw.height || 10;
        items.push({ str, x: tr[4], y: tr[5], width: raw.width ?? 0, height: fontSize });
      }
      lines.push(...buildTextLines(items));
      page.cleanup();
    }
    return { lines, pageCount: doc.numPages };
  } finally {
    await destroy();
  }
}
