/** 用 Canvas 绘制报销单封面（A4 150dpi），用于导出合并 PDF 时作为首页图像 */
import { formatCents, formatYuan, toChineseUpper } from './money';
import { formatDateTime } from './format';
import { diffLabel, paginateCover, type CoverPage, type PrintCoverData } from './printDoc';

const W = 1240;
const H = 1754;
const PAD = 86;
const CONTENT = W - PAD * 2;
const FONT = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif';

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverPage(ctx: CanvasRenderingContext2D, cover: PrintCoverData, page: CoverPage, dateStr: string): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const continued = page.pageNo > 1;
  ctx.textBaseline = 'middle';

  if (!continued) {
    ctx.font = `600 17px ${FONT}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('INVOICE LEDGER · 报销单据', W - PAD, 64);
  }
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = `800 ${continued ? 40 : 58}px ${FONT}`;
  ctx.fillText(continued ? '报 销 单（续页）' : '报 销 单', W / 2, continued ? 100 : 124);

  // 元信息行
  const metaY = continued ? 156 : 202;
  ctx.font = `400 21px ${FONT}`;
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'left';
  ctx.fillText(`批次号：${cover.batchNo}`, PAD, metaY);
  ctx.textAlign = 'center';
  ctx.fillText(`报销日期：${dateStr}`, W / 2, metaY);
  ctx.textAlign = 'right';
  ctx.fillText(`报销年度：${cover.year} 年`, W - PAD, metaY);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, metaY + 24);
  ctx.lineTo(W - PAD, metaY + 24);
  ctx.stroke();

  let cursorY = metaY + 50;

  // 汇总卡片（仅首页）
  if (!continued) {
    const diffText =
      cover.diffCents === 0
        ? '完全一致'
        : `${cover.diffCents > 0 ? '+' : '-'}${formatYuan(Math.abs(cover.diffCents))}`;
    const boxes = [
      { label: '报销目标金额', value: formatYuan(cover.targetCents), color: '#0f172a' },
      { label: '发票合计金额', value: formatYuan(cover.totalCents), color: '#0f172a' },
      { label: '与目标差额', value: diffText, color: cover.diffCents === 0 ? '#047857' : '#b45309' },
      { label: '发票张数', value: `${cover.items.length} 张`, color: '#0f172a' },
    ];
    const gap = 16;
    const bw = (CONTENT - gap * 3) / 4;
    const bh = 104;
    boxes.forEach((b, i) => {
      const bx = PAD + i * (bw + gap);
      roundRect(ctx, bx, cursorY, bw, bh, 14);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#dbe3ec';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `400 19px ${FONT}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(b.label, bx + 18, cursorY + 32);
      ctx.font = `700 31px ${FONT}`;
      ctx.fillStyle = b.color;
      ctx.fillText(fitText(ctx, b.value, bw - 36), bx + 18, cursorY + 72);
    });
    cursorY += bh + 26;
  }

  // 明细表格
  const cols = [60, 140, 110, 380, 230, 148];
  const headers = ['序号', '开票日期', '品类', '内容名称 / 销售方', '发票号码', '金额（元）'];
  const headH = 48;
  const rowH = 46;
  const tableTop = cursorY;

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(PAD, tableTop, CONTENT, headH);
  ctx.font = `700 19px ${FONT}`;
  ctx.fillStyle = '#334155';
  let hx = PAD;
  headers.forEach((h, i) => {
    const align = i === 0 || i === 2 ? 'center' : i === 5 ? 'right' : 'left';
    ctx.textAlign = align;
    const tx = align === 'center' ? hx + cols[i] / 2 : align === 'right' ? hx + cols[i] - 12 : hx + 12;
    ctx.fillText(h, tx, tableTop + headH / 2);
    hx += cols[i];
    if (i > 0) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hx - cols[i], tableTop);
      ctx.lineTo(hx - cols[i], tableTop + headH);
      ctx.stroke();
    }
  });

  page.rows.forEach((it, i) => {
    const y0 = tableTop + headH + i * rowH;
    const midY = y0 + rowH / 2;
    if (i % 2 === 1) {
      ctx.fillStyle = '#fafbfd';
      ctx.fillRect(PAD, y0, CONTENT, rowH);
    }
    ctx.strokeStyle = '#d7dee8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, y0 + rowH);
    ctx.lineTo(PAD + CONTENT, y0 + rowH);
    ctx.stroke();
    let vx = PAD;
    for (let c = 0; c < cols.length - 1; c++) {
      vx += cols[c];
      ctx.beginPath();
      ctx.moveTo(vx, y0);
      ctx.lineTo(vx, y0 + rowH);
      ctx.stroke();
    }

    let x = PAD;
    ctx.fillStyle = '#64748b';
    ctx.font = `400 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(page.startIndex + i + 1), x + cols[0] / 2, midY);
    x += cols[0];

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.fillText(it.date || '—', x + 10, midY);
    x += cols[1];

    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, it.categoryName, cols[2] - 12), x + cols[2] / 2, midY);
    x += cols[2];

    ctx.textAlign = 'left';
    const nameMax = cols[3] - 20;
    if (it.seller) {
      ctx.font = `600 18px ${FONT}`;
      ctx.fillStyle = '#0f172a';
      ctx.fillText(fitText(ctx, it.itemName || '—', nameMax), x + 10, midY - 10);
      ctx.font = `400 14px ${FONT}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(fitText(ctx, it.seller, nameMax), x + 10, midY + 13);
    } else {
      ctx.font = `600 18px ${FONT}`;
      ctx.fillStyle = '#0f172a';
      ctx.fillText(fitText(ctx, it.itemName || '—', nameMax), x + 10, midY);
    }
    x += cols[3];

    ctx.font = `400 15px ${FONT}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(fitText(ctx, it.invoiceNumber || '—', cols[4] - 20), x + 10, midY);
    x += cols[4];

    ctx.font = `700 19px ${FONT}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.fillText(formatCents(it.amountCents), x + cols[5] - 12, midY);
  });

  const tableBottom = tableTop + headH + page.rows.length * rowH;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(PAD, tableTop, CONTENT, tableBottom - tableTop);
  cursorY = tableBottom;

  if (page.showTotals) {
    const totalH = 52;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(PAD, cursorY, CONTENT, totalH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(PAD, cursorY, CONTENT, totalH);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(`合计（${cover.items.length} 张发票）`, PAD + CONTENT - cols[5] - 14, cursorY + totalH / 2);
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText(formatCents(cover.totalCents), PAD + CONTENT - 12, cursorY + totalH / 2);
    cursorY += totalH + 42;

    ctx.textAlign = 'left';
    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = '#0f172a';
    const upperLabel = '合计人民币（大写）：';
    ctx.fillText(upperLabel, PAD, cursorY);
    const labelW = ctx.measureText(upperLabel).width;
    ctx.font = `700 25px ${FONT}`;
    ctx.fillText(fitText(ctx, toChineseUpper(cover.totalCents), CONTENT - labelW), PAD + labelW, cursorY);
    cursorY += 42;

    ctx.font = `400 19px ${FONT}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(
      `目标金额 ${formatYuan(cover.targetCents)}，发票合计 ${formatYuan(cover.totalCents)}，${diffLabel(cover.diffCents)}。`,
      PAD,
      cursorY,
    );

    const sigY = Math.min(H - 200, Math.max(cursorY + 100, H - 300));
    const sigs = ['报销人：', '部门负责人：', '财务审核：', '领款人：'];
    const sw = (CONTENT - 40 * 3) / 4;
    ctx.font = `400 21px ${FONT}`;
    ctx.fillStyle = '#334155';
    sigs.forEach((s, i) => {
      const sx = PAD + i * (sw + 40);
      ctx.textAlign = 'left';
      ctx.fillText(s, sx, sigY);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, sigY + 56);
      ctx.lineTo(sx + sw, sigY + 56);
      ctx.stroke();
    });
  }

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, H - 76);
  ctx.lineTo(W - PAD, H - 76);
  ctx.stroke();
  ctx.font = `400 16px ${FONT}`;
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText('发票分类报销助手 · 本地生成', PAD, H - 48);
  ctx.textAlign = 'right';
  ctx.fillText(`第 ${page.pageNo} / ${page.totalPages} 页`, W - PAD, H - 48);
}

/** 生成报销单封面 PNG（明细超过一页时自动分页） */
export async function renderCoverPngs(cover: PrintCoverData): Promise<Uint8Array[]> {
  const pages = paginateCover(cover.items);
  const dateStr = formatDateTime(cover.createdAt);
  const out: Uint8Array[] = [];
  for (const page of pages) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布上下文');
    drawCoverPage(ctx, cover, page, dateStr);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('报销单封面生成失败'))), 'image/png');
    });
    out.push(new Uint8Array(await blob.arrayBuffer()));
  }
  return out;
}
