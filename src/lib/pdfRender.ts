/** 用 pdf.js 把 PDF 页面渲染为图片（预览、打印文档使用） */
import { openPdfDocument } from './pdfjs';

export interface RenderedPage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface RenderOptions {
  /** 输出图片的目标宽度（像素），默认 1000 */
  targetWidth?: number;
  format?: 'image/jpeg' | 'image/png';
  quality?: number;
  maxPages?: number;
}

export async function renderPdfPages(data: ArrayBuffer, opts: RenderOptions = {}): Promise<RenderedPage[]> {
  const { doc, destroy } = await openPdfDocument(data);
  try {
    const out: RenderedPage[] = [];
    const maxPages = Math.min(doc.numPages, opts.maxPages ?? 40);
    const targetWidth = opts.targetWidth ?? 1000;
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const scale = targetWidth / base.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建画布上下文');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      out.push({
        dataUrl: canvas.toDataURL(opts.format ?? 'image/jpeg', opts.quality ?? 0.9),
        width: canvas.width,
        height: canvas.height,
      });
      page.cleanup();
    }
    return out;
  } finally {
    await destroy();
  }
}
