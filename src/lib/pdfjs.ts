/** pdf.js 初始化与文档加载（浏览器端） */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** 解析相对 document.baseURI 的资源地址，兼容任意子路径部署（如 GitHub Pages） */
export function pdfAssetUrl(sub: string): string {
  return new URL(`pdfjs/${sub}`, document.baseURI).href;
}

export interface OpenedPdf {
  doc: pdfjs.PDFDocumentProxy;
  destroy: () => Promise<void>;
}

export async function openPdfDocument(data: ArrayBuffer): Promise<OpenedPdf> {
  // 传入副本，避免 pdf.js 传输底层缓冲区导致原始字节不可用
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    cMapUrl: pdfAssetUrl('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: pdfAssetUrl('standard_fonts/'),
    wasmUrl: pdfAssetUrl('wasm/'),
  });
  const doc = await task.promise;
  return { doc, destroy: () => task.destroy() };
}
