import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
// Node 环境使用 pdf.js 的 legacy 构建做真实 PDF 文本提取
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildTextLines, type RawTextItem } from '../src/lib/textLayout';
import { parseInvoiceText } from '../src/lib/invoiceParser';
import { classifyInvoice, DEFAULT_CATEGORIES } from '../src/lib/classifier';

const SAMPLES = fileURLToPath(new URL('../public/samples', import.meta.url));

interface ManifestInvoice {
  file: string;
  invoiceNumber: string;
  date: string;
  amountCents: number;
  categoryId: string;
  itemName: string;
  seller: string;
  buyer: string;
}

const manifest = JSON.parse(readFileSync(join(SAMPLES, 'manifest.json'), 'utf8')) as { invoices: ManifestInvoice[] };

async function extractLines(file: string): Promise<string[]> {
  const buf = readFileSync(join(SAMPLES, file));
  const task = getDocument({ data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true });
  const doc = await task.promise;
  try {
    const lines: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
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
    }
    return lines;
  } finally {
    await task.destroy();
  }
}

describe('样例发票：真实 PDF 文本提取 → 解析 → 自动归类', () => {
  it('样例清单包含 16 张发票，年度分布为 2025 年 2 张 + 2026 年 14 张', () => {
    expect(manifest.invoices).toHaveLength(16);
    expect(manifest.invoices.filter((m) => m.date.startsWith('2025'))).toHaveLength(2);
    expect(manifest.invoices.filter((m) => m.date.startsWith('2026'))).toHaveLength(14);
  });

  for (const meta of manifest.invoices) {
    it(`${meta.file}`, async () => {
      const lines = await extractLines(meta.file);
      const r = parseInvoiceText(lines);
      expect(r.invoiceNumber).toBe(meta.invoiceNumber);
      expect(r.date).toBe(meta.date);
      expect(r.amountCents).toBe(meta.amountCents);
      expect(r.seller).toBe(meta.seller);
      expect(r.buyer).toBe(meta.buyer);
      expect(r.itemName).toBe(meta.itemName);
      expect(r.warnings).toEqual([]);
      const cls = classifyInvoice(
        { itemName: r.itemName, itemCategoryHint: r.itemCategoryHint, seller: r.seller },
        DEFAULT_CATEGORIES,
      );
      expect(cls.categoryId).toBe(meta.categoryId);
    });
  }
});
