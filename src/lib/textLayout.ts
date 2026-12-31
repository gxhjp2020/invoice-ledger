/**
 * 把 pdf.js 输出的零散文本片段按坐标重建为「行」。
 * 纯函数，便于单元测试。
 */

export interface RawTextItem {
  str: string;
  /** 文本起点 x（pt） */
  x: number;
  /** 文本基线 y（pt，PDF 坐标系，越大越靠上） */
  y: number;
  /** 文本宽度（pt） */
  width: number;
  /** 字号/行高（pt） */
  height: number;
}

export interface TextRow {
  y: number;
  height: number;
  /** 同一行内按 x 排序后的片段 */
  parts: { str: string; x: number; width: number; height: number }[];
  text: string;
}

/**
 * 同一行的 y 容差：默认 3pt，并随字号适度放大。
 * 同一行内片段间距超过阈值时插入一个空格（用于分列表格列），
 * 间距很小时直接拼接（避免把 "2026" "年" "03" "月" 拆开，或把金额数字拆断）。
 */
export function buildTextRows(items: RawTextItem[], yTolerance = 3): TextRow[] {
  const cleaned = items
    .map((it) => ({
      str: it.str.replace(/\u00a0/g, ' '),
      x: it.x,
      y: it.y,
      width: Math.max(0, it.width),
      height: it.height > 0 ? it.height : 10,
    }))
    .filter((it) => it.str.trim() !== '');

  cleaned.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 0.01) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: TextRow[] = [];
  for (const it of cleaned) {
    const last = rows[rows.length - 1];
    const tol = last ? Math.max(yTolerance, Math.min(last.height, it.height) * 0.4) : 0;
    if (last && Math.abs(last.y - it.y) <= tol) {
      last.parts.push(it);
      last.height = Math.max(last.height, it.height);
    } else {
      rows.push({ y: it.y, height: it.height, parts: [it], text: '' });
    }
  }

  for (const row of rows) {
    row.parts.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd: number | null = null;
    let prevHeight = row.parts[0]?.height ?? 10;
    for (const part of row.parts) {
      if (prevEnd !== null) {
        const gap = part.x - prevEnd;
        const threshold = Math.max(2, Math.min(prevHeight, part.height) * 0.6);
        if (gap > threshold) text += ' ';
      }
      text += part.str;
      prevEnd = part.x + part.width;
      prevHeight = part.height;
    }
    row.text = text.replace(/[ \t]+/g, ' ').trim();
  }

  return rows.filter((r) => r.text !== '');
}

export function buildTextLines(items: RawTextItem[], yTolerance = 3): string[] {
  return buildTextRows(items, yTolerance).map((r) => r.text);
}
