import { describe, expect, it } from 'vitest';
import { parseInvoiceText } from '../src/lib/invoiceParser';

describe('invoiceParser：全电发票（数电票）', () => {
  const lines = [
    '电子发票（普通发票）',
    '发票号码：26312000000123456789',
    '开票日期：2026年03月05日',
    '购买方信息 名称：北京示例科技有限公司 统一社会信用代码/纳税人识别号：91110000XXXXXXXXXX',
    '销售方信息 名称：中国石油天然气股份有限公司北京销售分公司 统一社会信用代码/纳税人识别号：91110000YYYYYYYYYY',
    '项目名称 规格型号 单位 数量 单价 金额 税率/征收率 税额',
    '*汽油*95号车用汽油 升 50 7.80 390.00 13% 50.70',
    '合计 ¥390.00 ¥50.70',
    '价税合计（大写） 肆佰肆拾元柒角整 （小写）¥440.70',
    '备注',
    '开票人：张三',
  ];

  it('提取关键字段', () => {
    const r = parseInvoiceText(lines);
    expect(r.invoiceNumber).toBe('26312000000123456789');
    expect(r.invoiceType).toBe('电子发票（数电票）');
    expect(r.date).toBe('2026-03-05');
    expect(r.amountCents).toBe(44070);
    expect(r.buyer).toBe('北京示例科技有限公司');
    expect(r.seller).toBe('中国石油天然气股份有限公司北京销售分公司');
    expect(r.itemName).toBe('95号车用汽油');
    expect(r.itemCategoryHint).toBe('汽油');
    expect(r.warnings).toEqual([]);
  });
});

describe('invoiceParser：增值税专用发票', () => {
  const lines = [
    '北京增值税专用发票',
    '发票代码：1100261130 发票号码：12345678',
    '开票日期：2026年02月18日',
    '购买方 名称：北京示例科技有限公司 纳税人识别号：91110000XXXXXXXXXX',
    '销售方 名称：格力电器销售有限公司 纳税人识别号：91110000ZZZZZZZZZZ',
    '货物或应税劳务、服务名称 规格型号 单位 数量 单价 金额 税率 税额',
    '*家用电器*空调 KFR-35GW 台 1 2919.47 2919.47 13% 379.53',
    '合计 ¥2919.47 ¥379.53',
    '价税合计（大写） 叁仟贰佰玖拾玖元整 （小写）¥3299.00',
  ];

  it('提取关键字段', () => {
    const r = parseInvoiceText(lines);
    expect(r.invoiceCode).toBe('1100261130');
    expect(r.invoiceNumber).toBe('12345678');
    expect(r.invoiceType).toBe('增值税专用发票');
    expect(r.date).toBe('2026-02-18');
    expect(r.amountCents).toBe(329900);
    expect(r.buyer).toBe('北京示例科技有限公司');
    expect(r.seller).toBe('格力电器销售有限公司');
    expect(r.itemName).toBe('空调');
    expect(r.itemCategoryHint).toBe('家用电器');
    expect(r.warnings).toEqual([]);
  });
});

describe('invoiceParser：销售方信息排在购买方之前', () => {
  it('根据最近的抬头标签归属名称', () => {
    const lines = [
      '增值税普通发票',
      '发票号码：87654321',
      '开票日期：2025-08-08',
      '销售方 名称：上海某某五金商行 纳税人识别号：91310000AAAA',
      '购买方 名称：北京示例科技有限公司 纳税人识别号：91110000BBBB',
      '项目名称 规格型号 单位 数量 单价 金额 税率 税额',
      '*五金*不锈钢螺栓 M10 个 100 2.00 200.00 13% 26.00',
      '价税合计（大写） 贰佰贰拾陆元整 （小写）¥226.00',
    ];
    const r = parseInvoiceText(lines);
    expect(r.seller).toBe('上海某某五金商行');
    expect(r.buyer).toBe('北京示例科技有限公司');
    expect(r.amountCents).toBe(22600);
    expect(r.date).toBe('2025-08-08');
    expect(r.itemName).toBe('不锈钢螺栓');
  });
});

describe('invoiceParser：铁路电子客票', () => {
  const lines = [
    '电子发票（铁路电子客票）',
    '发票号码：26119123456000123456',
    '开票日期：2026年06月01日',
    '购买方信息 名称：北京示例科技有限公司',
    '销售方信息 名称：中国铁路北京局集团有限公司',
    '北京南站 G105 上海虹桥站',
    '2026年06月01日 08:00开 08车05A号 二等座',
    '票价：¥553.00',
  ];

  it('识别票价与站名票种', () => {
    const r = parseInvoiceText(lines);
    expect(r.invoiceType).toBe('铁路电子客票');
    expect(r.invoiceNumber).toBe('26119123456000123456');
    expect(r.date).toBe('2026-06-01');
    expect(r.amountCents).toBe(55300);
    expect(r.seller).toBe('中国铁路北京局集团有限公司');
    expect(r.itemName).toBe('铁路电子客票');
    expect(r.itemCategoryHint).toBe('铁路');
  });
});

describe('invoiceParser：兜底与容错', () => {
  it('没有「小写」标签时取最大 ¥ 金额，名称按出现顺序归属', () => {
    const lines = [
      '增值税电子普通发票',
      '发票号码：12345678 开票日期：2026/04/15',
      '名称：某某物流有限公司 名称：北京示例科技有限公司',
      '*运输服务*货物运输服务',
      '¥200.00 ¥100.00 ¥300.00',
    ];
    const r = parseInvoiceText(lines);
    expect(r.amountCents).toBe(30000);
    expect(r.date).toBe('2026-04-15');
    expect(r.buyer).toBe('某某物流有限公司');
    expect(r.seller).toBe('北京示例科技有限公司');
    expect(r.itemName).toBe('货物运输服务');
  });

  it('无 * 前缀时从项目名称表头后读取', () => {
    const lines = [
      '增值税普通发票',
      '发票号码：11223344',
      '开票日期：2026年01月20日',
      '购买方 名称：北京示例科技有限公司',
      '销售方 名称：某某建筑工程有限公司',
      '项目名称 规格型号 单位 数量 单价 金额 税率 税额',
      '工程款 项 1 1260.00 1260.00 9% 113.40',
      '合计 ¥1260.00 ¥113.40',
      '价税合计（大写） 壹仟叁佰柒拾叁元肆角整 （小写）¥1373.40',
    ];
    const r = parseInvoiceText(lines);
    expect(r.itemName).toBe('工程款');
    expect(r.amountCents).toBe(137340);
    expect(r.seller).toBe('某某建筑工程有限公司');
  });

  it('无法识别的文本返回空字段并给出警告', () => {
    const r = parseInvoiceText(['这是一张扫描件，没有可提取的文字']);
    expect(r.invoiceNumber).toBe('');
    expect(r.date).toBe('');
    expect(r.amountCents).toBeNull();
    expect(r.invoiceType).toBe('其他发票');
    expect(r.warnings.length).toBe(5);
  });

  it('多个 * 项目合并为可读名称', () => {
    const lines = [
      '电子发票（普通发票）',
      '发票号码：26110000000000000001',
      '开票日期：2026年05月11日',
      '销售方信息 名称：某某建材商行',
      '*五金*不锈钢螺栓 个 10 5.00 50.00 13% 6.50',
      '*五金*水暖管件 个 4 20.00 80.00 13% 10.40',
      '价税合计（大写） 壹佰伍拾玖元玖角整 （小写）¥159.90',
    ];
    const r = parseInvoiceText(lines);
    expect(r.itemName).toBe('不锈钢螺栓、水暖管件');
    expect(r.itemCategoryHint).toBe('五金');
    expect(r.amountCents).toBe(15990);
  });
});
