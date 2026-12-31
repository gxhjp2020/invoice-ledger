import { describe, expect, it } from 'vitest';
import { centsToInput, formatCents, formatYuan, parseAmountToCents, toChineseUpper } from '../src/lib/money';

const upperOf = (yuan: string): string => toChineseUpper(parseAmountToCents(yuan)!);

describe('money：金额解析与格式化', () => {
  it('解析带货币符号、千分位与空格的金额', () => {
    expect(parseAmountToCents('¥1,234.56')).toBe(123456);
    expect(parseAmountToCents('￥ 12.3 ')).toBe(1230);
    expect(parseAmountToCents('100')).toBe(10000);
    expect(parseAmountToCents('0.05元')).toBe(5);
    expect(parseAmountToCents('１２３．４５')).toBe(12345); // 全角数字
    expect(parseAmountToCents('12.345')).toBe(1235); // 四舍五入
    expect(parseAmountToCents('12.344')).toBe(1234);
  });

  it('拒绝非法输入', () => {
    expect(parseAmountToCents('')).toBeNull();
    expect(parseAmountToCents('abc')).toBeNull();
    expect(parseAmountToCents('-5')).toBeNull();
    expect(parseAmountToCents('1.2.3')).toBeNull();
  });

  it('格式化', () => {
    expect(formatCents(123456)).toBe('1,234.56');
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(100000000)).toBe('1,000,000.00');
    expect(formatCents(-123456)).toBe('-1,234.56');
    expect(formatYuan(123456)).toBe('¥1,234.56');
    expect(formatYuan(-1234)).toBe('-¥12.34');
    expect(centsToInput(123456)).toBe('1234.56');
  });
});

describe('money：人民币大写', () => {
  const cases: [string, string][] = [
    ['0', '零元整'],
    ['0.05', '零元零伍分'],
    ['0.50', '零元伍角'],
    ['0.55', '零元伍角伍分'],
    ['1', '壹元整'],
    ['1.05', '壹元零伍分'],
    ['10', '壹拾元整'],
    ['100.10', '壹佰元壹角'],
    ['1001', '壹仟零壹元整'],
    ['1010', '壹仟零壹拾元整'],
    ['10001', '壹万零壹元整'],
    ['100000', '壹拾万元整'],
    ['1000000', '壹佰万元整'],
    ['20000000', '贰仟万元整'],
    ['100000000', '壹亿元整'],
    ['100000001', '壹亿零壹元整'],
    ['100010000', '壹亿零壹万元整'],
    ['123456789.01', '壹亿贰仟叁佰肆拾伍万陆仟柒佰捌拾玖元零壹分'],
    ['3299', '叁仟贰佰玖拾玖元整'],
    ['440.70', '肆佰肆拾元柒角'],
    ['553', '伍佰伍拾叁元整'],
  ];
  for (const [yuan, expected] of cases) {
    it(`${yuan} -> ${expected}`, () => {
      expect(upperOf(yuan)).toBe(expected);
    });
  }

  it('负数抛错', () => {
    expect(() => toChineseUpper(-1)).toThrow();
  });
});
