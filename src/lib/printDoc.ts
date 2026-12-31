/**
 * 打印文档（HTML）生成：报销单封面 + 选中发票 A4 双联排版。
 * 纯函数，无 DOM 依赖；打印窗口与导出 PDF 共用同一份分页逻辑。
 */
import { formatCents, formatYuan, toChineseUpper } from './money';
import { formatDateTime } from './format';

export interface PrintItem {
  date: string;
  categoryName: string;
  itemName: string;
  seller: string;
  invoiceNumber: string;
  amountCents: number;
}

export interface PrintCoverData {
  batchNo: string;
  createdAt: number;
  year: number;
  targetCents: number;
  totalCents: number;
  /** total - target：正数超出，负数不足 */
  diffCents: number;
  items: PrintItem[];
  /** 打印文档加载后自动调起打印对话框 */
  autoPrint?: boolean;
}

export interface PrintPageImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface CoverPage {
  pageNo: number;
  totalPages: number;
  rows: PrintItem[];
  startIndex: number;
  showTotals: boolean;
}

export const COVER_ROWS_PER_PAGE = 16;

export function paginateCover(items: PrintItem[], rowsPerPage = COVER_ROWS_PER_PAGE): CoverPage[] {
  const per = Math.max(1, rowsPerPage);
  const totalPages = Math.max(1, Math.ceil(items.length / per));
  const pages: CoverPage[] = [];
  for (let p = 0; p < totalPages; p++) {
    pages.push({
      pageNo: p + 1,
      totalPages,
      rows: items.slice(p * per, (p + 1) * per),
      startIndex: p * per,
      showTotals: p === totalPages - 1,
    });
  }
  return pages;
}

/** 差额描述文案 */
export function diffLabel(diffCents: number): string {
  if (diffCents === 0) return '与目标金额完全一致';
  return diffCents > 0 ? `超出目标金额 ${formatYuan(diffCents)}` : `低于目标金额 ${formatYuan(-diffCents)}`;
}

export function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRINT_CSS = `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; }
body { background: #e8edf4; color: #0f172a; font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Source Han Sans SC", "SimSun", sans-serif; font-size: 12px; }
.toolbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 12px; padding: 10px 18px; background: #0f172a; color: #e2e8f0; box-shadow: 0 2px 10px rgba(15,23,42,.25); }
.toolbar .t-title { font-weight: 700; font-size: 14px; letter-spacing: .5px; }
.toolbar .t-hint { color: #94a3b8; font-size: 12px; margin-left: 4px; }
.toolbar .t-spacer { flex: 1; }
.toolbar button { border: 0; border-radius: 8px; padding: 8px 18px; font-size: 13px; font-weight: 600; cursor: pointer; font-family: inherit; }
.toolbar .btn-primary { background: #14b8a6; color: #042f2e; }
.toolbar .btn-primary:hover { background: #2dd4bf; }
.toolbar .btn-ghost { background: #1e293b; color: #e2e8f0; }
.toolbar .btn-ghost:hover { background: #334155; }
.sheet { width: 210mm; height: 297mm; background: #fff; margin: 14px auto; box-shadow: 0 8px 28px rgba(15,23,42,.16); position: relative; overflow: hidden; page-break-after: always; break-after: page; }
.sheet:last-of-type { page-break-after: auto; break-after: auto; }

/* ---------- 报销单封面 ---------- */
.cover { padding: 15mm 14mm 12mm; display: flex; flex-direction: column; }
.cover .brand { font-size: 10px; color: #94a3b8; letter-spacing: 2px; text-align: right; }
.cover h1 { margin: 4px 0 6px; text-align: center; font-size: 30px; letter-spacing: 10px; font-weight: 800; color: #0f172a; }
.cover.continued h1 { font-size: 22px; letter-spacing: 4px; margin-bottom: 8px; }
.cover .meta { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: #475569; padding: 0 2px 8px; border-bottom: 1.5px solid #0f172a; }
.cover .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0 8px; }
.cover .summary .box { border: 1px solid #dbe3ec; background: #f8fafc; border-radius: 8px; padding: 8px 10px; }
.cover .summary .box label { display: block; font-size: 10.5px; color: #64748b; margin-bottom: 3px; }
.cover .summary .box b { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.cover .summary .box.warn b { color: #b45309; }
.cover .summary .box.ok b { color: #047857; }
.cover table.items { width: 100%; border-collapse: collapse; table-layout: fixed; }
.cover table.items th { background: #f1f5f9; color: #334155; font-size: 11px; font-weight: 700; padding: 7px 6px; border: 1px solid #cbd5e1; text-align: left; }
.cover table.items td { font-size: 11px; padding: 6px 6px; border: 1px solid #d7dee8; vertical-align: middle; line-height: 1.35; word-break: break-all; }
.cover table.items tr { page-break-inside: avoid; }
.cover .c-no { width: 8%; text-align: center !important; }
.cover .c-date { width: 13%; }
.cover .c-cat { width: 10%; text-align: center !important; }
.cover .c-num { width: 20%; font-size: 9.5px !important; color: #475569; }
.cover .c-amt { width: 14%; text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cover td.c-no { text-align: center; color: #64748b; }
.cover td.c-cat { text-align: center; }
.cover td.c-amt { text-align: right; font-weight: 600; }
.cover .item-sub { display: block; color: #64748b; font-size: 9.5px; margin-top: 1px; }
.cover tr.total-row td { background: #f1f5f9; font-weight: 700; font-size: 12px; }
.cover tr.total-row td.c-amt { font-size: 12.5px; }
.cover .upper { margin-top: 10px; font-size: 13px; line-height: 1.7; }
.cover .upper b { font-size: 14px; letter-spacing: 1px; }
.cover .diff-note { margin-top: 4px; font-size: 11.5px; color: #475569; }
.cover .signatures { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 26px; font-size: 12px; color: #334155; }
.cover .signatures span { border-bottom: 1px solid #94a3b8; padding-bottom: 22px; }
.cover .foot { margin-top: auto; padding-top: 10px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; }

/* ---------- 发票附件（A4 双联） ---------- */
.invoice-sheet { padding: 5mm 5mm 8mm; display: flex; flex-direction: column; }
.invoice-sheet .cell { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 1.5mm 0; }
.invoice-sheet .cell img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
.invoice-sheet .cut-line { border-top: 1px dashed #b6c2d2; margin: 1mm 0; }
.invoice-sheet .sheet-foot { position: absolute; left: 0; right: 0; bottom: 2.2mm; text-align: center; font-size: 8.5px; color: #94a3b8; letter-spacing: .5px; }

@media print {
  body { background: #fff; }
  .toolbar { display: none !important; }
  .sheet { margin: 0; box-shadow: none; width: 210mm; height: 297mm; }
}
`;

function coverPageHtml(cover: PrintCoverData, page: CoverPage, dateStr: string): string {
  const continued = page.pageNo > 1;
  const rows = page.rows
    .map((it, i) => {
      const sellerLine = it.seller ? `<span class="item-sub">${escapeHtml(it.seller)}</span>` : '';
      return `<tr>
        <td class="c-no">${page.startIndex + i + 1}</td>
        <td class="c-date">${escapeHtml(it.date || '—')}</td>
        <td class="c-cat">${escapeHtml(it.categoryName)}</td>
        <td>${escapeHtml(it.itemName || '—')}${sellerLine}</td>
        <td class="c-num">${escapeHtml(it.invoiceNumber || '—')}</td>
        <td class="c-amt">${formatCents(it.amountCents)}</td>
      </tr>`;
    })
    .join('');

  const diffClass = cover.diffCents === 0 ? 'ok' : 'warn';
  const summary = continued
    ? ''
    : `<div class="summary">
        <div class="box"><label>报销目标金额</label><b>${formatYuan(cover.targetCents)}</b></div>
        <div class="box"><label>发票合计金额</label><b>${formatYuan(cover.totalCents)}</b></div>
        <div class="box ${diffClass}"><label>与目标差额</label><b>${cover.diffCents === 0 ? '完全一致' : (cover.diffCents > 0 ? '+' : '-') + formatYuan(Math.abs(cover.diffCents))}</b></div>
        <div class="box"><label>发票张数</label><b>${cover.items.length} 张</b></div>
      </div>`;

  const totals = page.showTotals
    ? `<tr class="total-row">
          <td class="c-no" colspan="4" style="text-align:right; padding-right:10px;">合计（${cover.items.length} 张发票）</td>
          <td class="c-num" style="font-size:10px !important;">${escapeHtml(cover.batchNo)}</td>
          <td class="c-amt">${formatCents(cover.totalCents)}</td>
        </tr>`
    : '';

  const footerBlock = page.showTotals
    ? `<div class="upper">合计人民币（大写）：<b>${toChineseUpper(cover.totalCents)}</b></div>
       <div class="diff-note">目标金额 ${formatYuan(cover.targetCents)}，发票合计 ${formatYuan(cover.totalCents)}，${diffLabel(cover.diffCents)}。</div>
       <div class="signatures"><span>报销人：</span><span>部门负责人：</span><span>财务审核：</span><span>领款人：</span></div>`
    : '';

  return `<section class="sheet cover${continued ? ' continued' : ''}">
    ${continued ? '' : '<div class="brand">INVOICE LEDGER · 报销单据</div>'}
    <h1>${continued ? '报 销 单（续页）' : '报 销 单'}</h1>
    <div class="meta">
      <span>批次号：${escapeHtml(cover.batchNo)}</span>
      <span>报销日期：${escapeHtml(dateStr)}</span>
      <span>报销年度：${cover.year} 年</span>
      <span>共 ${page.totalPages} 页 · 第 ${page.pageNo} 页</span>
    </div>
    ${summary}
    <table class="items">
      <thead>
        <tr>
          <th class="c-no">序号</th>
          <th class="c-date">开票日期</th>
          <th class="c-cat">品类</th>
          <th>内容名称 / 销售方</th>
          <th class="c-num">发票号码</th>
          <th class="c-amt">金额（元）</th>
        </tr>
      </thead>
      <tbody>${rows}${totals}</tbody>
    </table>
    ${footerBlock}
    <div class="foot">
      <span>发票分类报销助手 · 本地生成</span>
      <span>第 ${page.pageNo} / ${page.totalPages} 页</span>
    </div>
  </section>`;
}

function invoiceSheetHtml(pages: PrintPageImage[], sheetIndex: number, batchNo: string): string {
  const a = pages[sheetIndex * 2];
  const b = pages[sheetIndex * 2 + 1];
  const cell = (img: PrintPageImage | undefined, label: string): string =>
    img
      ? `<div class="cell"><img src="${img.dataUrl}" alt="${escapeHtml(label)}" /></div>`
      : '<div class="cell"></div>';
  const firstNo = sheetIndex * 2 + 1;
  const lastNo = Math.min(pages.length, sheetIndex * 2 + 2);
  return `<section class="sheet invoice-sheet">
    ${cell(a, `发票附件第 ${firstNo} 页`)}
    ${b ? '<div class="cut-line"></div>' : ''}
    ${b ? cell(b, `发票附件第 ${lastNo} 页`) : ''}
    <div class="sheet-foot">发票附件 · 第 ${firstNo}${lastNo > firstNo ? `–${lastNo}` : ''} 页 / 共 ${pages.length} 页 · 批次 ${escapeHtml(batchNo)}</div>
  </section>`;
}

export function buildPrintDocumentHtml(cover: PrintCoverData, pages: PrintPageImage[]): string {
  const dateStr = formatDateTime(cover.createdAt);
  const coverPages = paginateCover(cover.items);
  const coverHtml = coverPages.map((p) => coverPageHtml(cover, p, dateStr)).join('\n');
  const sheetTotal = Math.ceil(pages.length / 2);
  const invoiceHtml = Array.from({ length: sheetTotal }, (_, i) => invoiceSheetHtml(pages, i, cover.batchNo)).join('\n');

  const autoPrintScript = cover.autoPrint
    ? `<script>
        (function () {
          function doPrint() {
            try { window.__printCalled = true; window.print(); } catch (e) {}
          }
          var p = document.getElementById('btn-print');
          if (p) p.addEventListener('click', doPrint);
          var c = document.getElementById('btn-close');
          if (c) c.addEventListener('click', function () { window.close(); });
          setTimeout(doPrint, 650);
        })();
      </script>`
    : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>报销单 ${escapeHtml(cover.batchNo)} · 发票打印件</title>
<style>${PRINT_CSS}</style>
</head>
<body>
  <div class="toolbar">
    <span class="t-title">报销单 ${escapeHtml(cover.batchNo)}</span>
    <span class="t-hint">打印设置建议：A4 纵向 · 缩放 100% · 边距「无」· 勾选「背景图形」</span>
    <span class="t-spacer"></span>
    <button id="btn-print" class="btn-primary" type="button">打印</button>
    <button id="btn-close" class="btn-ghost" type="button">关闭</button>
  </div>
  ${coverHtml}
  ${invoiceHtml}
  ${autoPrintScript}
</body>
</html>`;
}
