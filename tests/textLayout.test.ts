import { describe, expect, it } from 'vitest';
import { buildTextLines, buildTextRows, type RawTextItem } from '../src/lib/textLayout';

const it_ = (str: string, x: number, y: number, width: number, height = 10): RawTextItem => ({
  str,
  x,
  y,
  width,
  height,
});

describe('textLayout：按坐标重建文本行', () => {
  it('相邻片段直接拼接，不拆断日期与金额', () => {
    const items = [
      it_('开票日期：', 50, 700, 50),
      it_('2026', 100, 700, 20),
      it_('年', 120, 700, 10),
      it_('03', 130, 700, 10),
      it_('月', 140, 700, 10),
      it_('05', 150, 700, 10),
      it_('日', 160, 700, 10),
      it_('¥', 300, 700, 8),
      it_('440.70', 310, 700, 35),
    ];
    expect(buildTextLines(items)).toEqual(['开票日期：2026年03月05日 ¥440.70']);
  });

  it('同一行相距较远的片段之间插入空格（分栏表格）', () => {
    const items = [
      it_('名称：北京示例科技有限公司', 50, 600, 120),
      it_('名称：中国石化销售有限公司', 320, 600, 120),
    ];
    const rows = buildTextRows(items);
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe('名称：北京示例科技有限公司 名称：中国石化销售有限公司');
  });

  it('按 y 从大到小分行，并过滤空片段', () => {
    const items = [
      it_('第二行', 50, 500, 30),
      it_('第一行', 50, 700, 30),
      it_('', 50, 600, 0),
      it_('   ', 60, 600, 5),
      it_('第一行右侧', 300, 701, 50),
    ];
    expect(buildTextLines(items)).toEqual(['第一行 第一行右侧', '第二行']);
  });

  it('空输入返回空数组', () => {
    expect(buildTextLines([])).toEqual([]);
  });
});
