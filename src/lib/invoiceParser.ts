/**
 * 发票文本解析：把重建后的文本行解析为结构化字段。
 * 纯函数、无浏览器依赖，便于单元测试；针对增值税发票、全电发票（数电票）、
 * 铁路电子客票、航空行程单、通行费等常见版式做了容错。
 */
import { parseAmountToCents } from './money';

export interface ParsedInvoice {
  invoiceNumber: string;
  invoiceCode: string;
  invoiceType: string;
  /** YYYY-MM-DD，未识别为空字符串 */
  date: string;
  amountCents: number | null;
  seller: string;
  buyer: string;
  itemName: string;
  itemCategoryHint: string;
  warnings: string[];
  rawText: string;
}

function nfkc(s: string): string {
  // 去掉 PDF 文本中可能出现的控制字符（字体缺少字形时可能映射为 \u0000 等）
  return s
    .normalize('NFKC')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

function validDate(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function extractDate(flat: string): string {
  const labeled = /(?:开票日期|开票时间|填开日期|开具日期)\s*[:：]?\s*(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})\s*日?/.exec(
    flat,
  );
  if (labeled) {
    const [y, m, d] = [Number(labeled[1]), Number(labeled[2]), Number(labeled[3])];
    if (validDate(y, m, d)) return iso(y, m, d);
  }
  const cnDate = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(flat);
  if (cnDate) {
    const [y, m, d] = [Number(cnDate[1]), Number(cnDate[2]), Number(cnDate[3])];
    if (validDate(y, m, d)) return iso(y, m, d);
  }
  const dashDate = /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(flat);
  if (dashDate) {
    const [y, m, d] = [Number(dashDate[1]), Number(dashDate[2]), Number(dashDate[3])];
    if (validDate(y, m, d)) return iso(y, m, d);
  }
  return '';
}

function extractInvoiceNumber(flat: string): { number: string; code: string } {
  let number = '';
  const labeled = /(?:发票号码|发票号|票据号码|票号)\s*[:：]?\s*((?:\d[ ]?){8,20})/.exec(flat);
  if (labeled) {
    const digits = labeled[1].replace(/\s/g, '');
    if (digits.length >= 8 && digits.length <= 20) number = digits;
  }
  if (!number) {
    const twenty = /(?:^|\s)(\d{20})(?=\s|$)/.exec(flat);
    if (twenty) number = twenty[1];
  }
  if (!number) {
    const eight = /(?:^|\s)(\d{8})(?=\s|$)/.exec(flat);
    if (eight) number = eight[1];
  }
  const codeMatch = /发票代码\s*[:：]?\s*(\d{10,12})/.exec(flat);
  return { number, code: codeMatch ? codeMatch[1] : '' };
}

function extractAmount(flat: string): number | null {
  const patterns: RegExp[] = [
    // 小写金额（全电发票与增值税发票通用）
    /(?:小写|价税合计\s*\(?\s*小写\s*\)?)\s*[:：]?\s*[¥]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/,
    // 价税合计 ¥xxx
    /(?:价税合计|价税总计)\s*[:：]?\s*[¥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/,
    // 价税合计(大写) 壹佰元整 (小写) ¥xxx / 价税合计 后第一个两位小数金额
    /(?:价税合计|价税总计)[\s\S]{0,80}?([0-9][0-9,]*\.[0-9]{2})/,
    // 带明确标签的金额：票价、合计金额、应付金额等
    /(?:合计金额|金额合计|总金额|应付金额|实付金额|支付金额|票价)\s*[:：]?\s*[¥]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/,
    // 合计 ¥xxx
    /(?:合计|应付|实付|总计)\s*[:：]?\s*[¥]\s*([0-9][0-9,]*\.[0-9]{2})/,
  ];
  for (const re of patterns) {
    const m = re.exec(flat);
    if (!m) continue;
    const cents = parseAmountToCents(m[1]);
    if (cents !== null && cents > 0) return cents;
  }
  // 兜底：所有 ¥ 金额中取最大值（增值税发票中价税合计是最大的 ¥ 金额）
  const yuanAmounts: number[] = [];
  const reYuan = /[¥]\s*([0-9][0-9,]*\.[0-9]{2})/g;
  let m: RegExpExecArray | null;
  while ((m = reYuan.exec(flat))) {
    const cents = parseAmountToCents(m[1]);
    if (cents !== null && cents > 0) yuanAmounts.push(cents);
  }
  if (yuanAmounts.length > 0) return Math.max(...yuanAmounts);

  const plainAmounts: number[] = [];
  const rePlain = /([0-9][0-9,]*\.[0-9]{2})\s*元/g;
  while ((m = rePlain.exec(flat))) {
    const cents = parseAmountToCents(m[1]);
    if (cents !== null && cents > 0) plainAmounts.push(cents);
  }
  if (plainAmounts.length > 0) return Math.max(...plainAmounts);
  return null;
}

const BUYER_LABEL = /(?:购买方|购方|付款方|购货单位)/g;
const SELLER_LABEL = /(?:销售方|销方|收款单位|开票单位|销货单位|供货单位)/g;
const PARTY_FALSE = /(?:项目|货物|服务|商品|费用|品名|银行|开户)$/;

interface NameMatch {
  index: number;
  name: string;
}

function findNameMatches(flat: string): NameMatch[] {
  const out: NameMatch[] = [];
  const re = /名\s*称\s*[:：]\s*([^\s:：,，;；]{2,60})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat))) {
    const before = flat.slice(Math.max(0, m.index - 4), m.index);
    if (PARTY_FALSE.test(before)) continue;
    const name = m[1].replace(/[()（）]+$/g, '');
    if (!name || /^(名称|纳税人|统一社会)/.test(name)) continue;
    out.push({ index: m.index, name });
  }
  return out;
}

function lastLabelBefore(flat: string, index: number): 'buyer' | 'seller' | null {
  let best: { index: number; type: 'buyer' | 'seller' } | null = null;
  for (const [re, type] of [
    [BUYER_LABEL, 'buyer'],
    [SELLER_LABEL, 'seller'],
  ] as const) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat))) {
      if (m.index > index) break;
      if (!best || m.index > best.index) best = { index: m.index, type };
    }
  }
  return best ? best.type : null;
}

function extractParties(flat: string): { buyer: string; seller: string } {
  const names = findNameMatches(flat);
  let buyer = '';
  let seller = '';
  for (const nm of names) {
    const type = lastLabelBefore(flat, nm.index);
    if (type === 'buyer' && !buyer) buyer = nm.name;
    else if (type === 'seller' && !seller) seller = nm.name;
  }
  if (!buyer && !seller) {
    if (names.length >= 2) {
      buyer = names[0].name;
      seller = names[1].name;
    } else if (names.length === 1) {
      seller = names[0].name;
    }
  } else if (!seller && names.length >= 2) {
    // 只识别到购买方：取剩余名称中的第一个作为销售方
    const rest = names.find((n) => n.name !== buyer);
    if (rest) seller = rest.name;
  } else if (!buyer && names.length >= 2) {
    const rest = names.find((n) => n.name !== seller);
    if (rest) buyer = rest.name;
  }
  return { buyer, seller };
}

function extractItems(flat: string, lines: string[]): { itemName: string; hint: string } {
  const names: string[] = [];
  const hints: string[] = [];
  const starRe = /\*([^*\s]{1,24})\*([^\s*]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = starRe.exec(flat))) {
    const hint = m[1].replace(/[()（）]/g, '').trim();
    const name = m[2].replace(/[,，;；:：]+$/g, '').trim();
    if (!name || /^\d+(\.\d+)?$/.test(name)) continue;
    if (hint && !hints.includes(hint)) hints.push(hint);
    if (!names.includes(name)) names.push(name);
  }

  // 没有 *税收分类* 前缀时，尝试读取「项目名称」表头之后的行
  if (names.length === 0) {
    const headerIdx = lines.findIndex(
      (l) => /(?:项目名称|服务名称|货物或应税劳务|货物名称|品名规格)/.test(l) && !/价税合计/.test(l),
    );
    if (headerIdx >= 0) {
      for (let i = headerIdx + 1; i < lines.length && i <= headerIdx + 8; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        if (/^(合\s*计|价税合计|备注|开票人|收款人|复核)/.test(line)) break;
        if (/(规格型号|单位|数量|单价|金额|税率|税额)/.test(line) && line.split(' ').length >= 4) continue;
        const token = line.split(' ')[0].replace(/[,，;；]+$/g, '');
        if (!token || token.length > 40 || /^\d+(\.\d+)?$/.test(token)) continue;
        if (/^(项目名称|货物|服务名称|规格型号|单位|数量|单价|金额|税率|税额)$/.test(token)) continue;
        if (!names.includes(token)) names.push(token);
        if (names.length >= 6) break;
      }
    }
  }

  let itemName = names.slice(0, 4).join('、');
  if (names.length > 4) itemName += ` 等${names.length}项`;
  if (itemName.length > 90) itemName = `${itemName.slice(0, 88)}…`;
  return { itemName, hint: hints.join('、') };
}

function detectInvoiceType(flat: string): string {
  if (/铁路电子客票|铁路客票/.test(flat)) return '铁路电子客票';
  if (/航空运输电子客票|航空电子客票行程单|行程单/.test(flat)) return '航空运输电子客票行程单';
  if (/机动车销售统一发票/.test(flat)) return '机动车销售统一发票';
  if (/二手车销售统一发票/.test(flat)) return '二手车销售统一发票';
  if (/电子发票\s*\(\s*(?:普通发票|增值税专用发票)\s*\)/.test(flat)) return '电子发票（数电票）';
  if (/增值税专用发票/.test(flat)) return '增值税专用发票';
  if (/增值税普通发票/.test(flat)) return '增值税普通发票';
  if (/通行费/.test(flat) && /发票/.test(flat)) return '通行费电子发票';
  if (/区块链电子发票/.test(flat)) return '区块链电子发票';
  return '其他发票';
}

/** 解析发票文本行；lines 为 buildTextLines 的输出（每行一个字符串） */
export function parseInvoiceText(lines: string[]): ParsedInvoice {
  const normLines = lines
    .map((l) => nfkc(l).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const flat = normLines.join(' ');
  const rawText = flat.slice(0, 6000);

  const invoiceType = detectInvoiceType(flat);
  const { number: invoiceNumber, code: invoiceCode } = extractInvoiceNumber(flat);
  const date = extractDate(flat);
  const amountCents = extractAmount(flat);
  const { buyer, seller } = extractParties(flat);
  let { itemName, hint } = extractItems(flat, normLines);

  // 特殊票种：没有标准项目行时给出可读名称与归类提示
  if (!itemName) {
    if (invoiceType === '铁路电子客票') {
      itemName = '铁路电子客票';
      hint = hint || '铁路';
    } else if (invoiceType === '航空运输电子客票行程单') {
      itemName = '航空运输电子客票';
      hint = hint || '航空';
    } else if (invoiceType === '通行费电子发票') {
      itemName = '通行费';
      hint = hint || '通行费';
    }
  }

  const warnings: string[] = [];
  if (!invoiceNumber) warnings.push('未识别到发票号码');
  if (!date) warnings.push('未识别到开票日期');
  if (amountCents === null) warnings.push('未识别到价税合计金额');
  if (!seller) warnings.push('未识别到销售方名称');
  if (!itemName) warnings.push('未识别到项目名称');

  return {
    invoiceNumber,
    invoiceCode,
    invoiceType,
    date,
    amountCents,
    seller,
    buyer,
    itemName,
    itemCategoryHint: hint,
    warnings,
    rawText,
  };
}
