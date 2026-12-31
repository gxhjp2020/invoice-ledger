// 生成合成样例发票（仅用于演示与测试，不具备任何法律效力）。
// 用法：node scripts/make-samples.mjs   （需要本机存在中文字体，可用 FONT_PATH 指定 .ttf）
// 输出：public/samples/*.pdf + public/samples/manifest.json
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'samples');

const FONT_CANDIDATES = [
  process.env.FONT_PATH,
  'C:/Windows/Fonts/simhei.ttf',
  'C:/Windows/Fonts/simfang.ttf',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  '/System/Library/Fonts/STHeiti Medium.ttc',
].filter(Boolean);
const fontPath = FONT_CANDIDATES.find((p) => existsSync(p));
if (!fontPath) {
  console.error('未找到中文字体，请设置环境变量 FONT_PATH 指向一个中文 .ttf 字体文件');
  process.exit(1);
}

const C = {
  ink: rgb(0.06, 0.09, 0.16),
  gray: rgb(0.42, 0.47, 0.55),
  light: rgb(0.94, 0.96, 0.98),
  line: rgb(0.75, 0.8, 0.86),
  teal: rgb(0.06, 0.46, 0.43),
  red: rgb(0.72, 0.15, 0.15),
  blue: rgb(0.12, 0.35, 0.75),
};

const PAGE_W = 595.28;
const PAGE_H = 420;

// ---------- 金额与中文大写 ----------
const yuan = (cents) => (cents / 100).toFixed(2);
const fmt = (cents) => yuan(cents).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const CN_DIGITS = '零壹贰叁肆伍陆柒捌玖';
const CN_UNITS = ['', '拾', '佰', '仟'];
const CN_BIG = ['', '万', '亿', '万亿'];
function sectionToChinese(section) {
  const str = String(section).padStart(4, '0');
  let out = '';
  let zero = false;
  for (let i = 0; i < 4; i++) {
    const d = Number(str[i]);
    if (d === 0) {
      if (out !== '') zero = true;
    } else {
      if (zero) {
        out += '零';
        zero = false;
      }
      out += CN_DIGITS[d] + CN_UNITS[3 - i];
    }
  }
  return out;
}
function toChineseUpper(cents) {
  const total = Math.round(cents);
  const intPart = Math.floor(total / 100);
  const jiao = Math.floor((total % 100) / 10);
  const fen = total % 10;
  let intStr;
  if (intPart === 0) intStr = '零';
  else {
    const groups = [];
    let rest = intPart;
    while (rest > 0) {
      groups.push(rest % 10000);
      rest = Math.floor(rest / 10000);
    }
    let out = '';
    let needZero = false;
    for (let g = groups.length - 1; g >= 0; g--) {
      const sec = groups[g];
      if (sec === 0) {
        if (out !== '') needZero = true;
        continue;
      }
      if (out !== '' && (needZero || sec < 1000)) out += '零';
      out += sectionToChinese(sec) + CN_BIG[g];
      needZero = false;
    }
    intStr = out;
  }
  let out = `${intStr}元`;
  if (jiao === 0 && fen === 0) return `${out}整`;
  if (jiao > 0) {
    out += `${CN_DIGITS[jiao]}角`;
    if (fen > 0) out += `${CN_DIGITS[fen]}分`;
  } else {
    out += `零${CN_DIGITS[fen]}分`;
  }
  return out;
}
const cnDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${y}年${m}月${d}日`;
};

// ---------- 绘制辅助 ----------
function drawText(page, font, str, x, y, opts = {}) {
  const { size = 9, color = C.ink, align = 'left' } = opts;
  const w = font.widthOfTextAtSize(str, size);
  let px = x;
  if (align === 'center') px = x - w / 2;
  else if (align === 'right') px = x - w;
  page.drawText(str, { x: px, y, size, font, color });
  return w;
}
function fitText(str, font, size, maxW) {
  if (font.widthOfTextAtSize(str, size) <= maxW) return str;
  let s = str;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

// ---------- 样例数据（金额单位：分） ----------
const BUYER = '北京示例科技有限公司';
const invoices = [
  {
    file: '2026-01-12_油费_中国石化_386.50.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456001',
    date: '2026-01-12',
    seller: '中国石化销售股份有限公司北京石油分公司',
    categoryId: 'fuel',
    categoryName: '油费',
    items: [{ tax: '汽油', name: '92号车用汽油', spec: '92#', unit: '升', qty: 50, amountCents: 34204, rate: '13%', taxCents: 4446 }],
  },
  {
    file: '2026-03-05_油费_中国石油_420.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456002',
    date: '2026-03-05',
    seller: '中国石油天然气股份有限公司北京销售分公司',
    categoryId: 'fuel',
    categoryName: '油费',
    items: [{ tax: '汽油', name: '95号车用汽油', spec: '95#', unit: '升', qty: 50, amountCents: 37168, rate: '13%', taxCents: 4832 }],
  },
  {
    file: '2026-02-18_家电_格力空调_3299.00.pdf',
    style: 'vat',
    typeLabel: '北京增值税专用发票',
    invoiceCode: '1100261130',
    invoiceNumber: '31000003',
    date: '2026-02-18',
    seller: '北京格力电器销售有限公司',
    categoryId: 'appliance',
    categoryName: '家电',
    items: [{ tax: '家用电器', name: '空调', spec: 'KFR-35GW', unit: '台', qty: 1, amountCents: 291947, rate: '13%', taxCents: 37953 }],
  },
  {
    file: '2026-04-02_家电_苏宁易购电冰箱_4599.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456004',
    date: '2026-04-02',
    seller: '北京苏宁易购销售有限公司',
    categoryId: 'appliance',
    categoryName: '家电',
    items: [{ tax: '家用电器', name: '电冰箱', spec: 'BCD-452W', unit: '台', qty: 1, amountCents: 406991, rate: '13%', taxCents: 52909 }],
  },
  {
    file: '2026-03-22_五金_不锈钢螺栓电动工具_286.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456005',
    date: '2026-03-22',
    seller: '北京某某五金建材商行',
    categoryId: 'hardware',
    categoryName: '五金',
    items: [
      { tax: '五金', name: '不锈钢螺栓', spec: 'M10', unit: '个', qty: 100, amountCents: 12000, rate: '13%', taxCents: 1560 },
      { tax: '五金', name: '电动工具', spec: 'DL-18V', unit: '套', qty: 1, amountCents: 13310, rate: '13%', taxCents: 1730 },
    ],
  },
  {
    file: '2026-05-11_五金_水暖管件_158.40.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456006',
    date: '2026-05-11',
    seller: '北京某某建材经营部',
    categoryId: 'hardware',
    categoryName: '五金',
    items: [{ tax: '五金', name: '水暖管件', spec: 'DN25', unit: '个', qty: 20, amountCents: 14018, rate: '13%', taxCents: 1822 }],
  },
  {
    file: '2026-02-27_运输_物流货运_860.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456007',
    date: '2026-02-27',
    seller: '北京顺达物流有限公司',
    categoryId: 'transport',
    categoryName: '运输',
    items: [{ tax: '运输服务', name: '货物运输服务', spec: '整车', unit: '次', qty: 2, amountCents: 78899, rate: '9%', taxCents: 7101 }],
  },
  {
    file: '2026-04-15_运输_高速通行费_126.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456008',
    date: '2026-04-15',
    seller: '北京首发高速公路经营管理有限公司',
    categoryId: 'transport',
    categoryName: '运输',
    items: [{ tax: '经营租赁', name: '通行费', spec: 'ETC', unit: '次', qty: 3, amountCents: 12233, rate: '3%', taxCents: 367 }],
  },
  {
    file: '2026-01-20_工程_建筑工程款_1260.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456009',
    date: '2026-01-20',
    seller: '北京某某建筑工程有限公司',
    categoryId: 'engineering',
    categoryName: '工程',
    items: [{ tax: '建筑服务', name: '工程款', spec: '一期', unit: '项', qty: 1, amountCents: 115596, rate: '9%', taxCents: 10404 }],
  },
  {
    file: '2026-05-20_工程_装饰装修_2380.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456010',
    date: '2026-05-20',
    seller: '北京某某装饰工程有限公司',
    categoryId: 'engineering',
    categoryName: '工程',
    items: [{ tax: '建筑服务', name: '装饰装修服务', spec: '办公室', unit: '项', qty: 1, amountCents: 218349, rate: '9%', taxCents: 19651 }],
  },
  {
    file: '2026-03-08_餐饮_工作餐_368.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456011',
    date: '2026-03-08',
    seller: '北京某某餐饮有限公司',
    categoryId: 'dining',
    categoryName: '餐饮',
    items: [{ tax: '餐饮服务', name: '餐饮服务', spec: '工作餐', unit: '桌', qty: 1, amountCents: 34717, rate: '6%', taxCents: 2083 }],
  },
  {
    file: '2026-04-18_住宿_酒店住宿_456.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456012',
    date: '2026-04-18',
    seller: '北京某某酒店管理有限公司',
    categoryId: 'hotel',
    categoryName: '住宿',
    items: [{ tax: '住宿服务', name: '住宿服务', spec: '标准间', unit: '间夜', qty: 2, amountCents: 43019, rate: '6%', taxCents: 2581 }],
  },
  {
    file: '2026-05-06_办公_打印纸文件夹_178.00.pdf',
    style: 'digital',
    invoiceNumber: '26112000000123456013',
    date: '2026-05-06',
    seller: '北京某某办公用品有限公司',
    categoryId: 'office',
    categoryName: '办公',
    items: [
      { tax: '办公用品', name: '打印纸', spec: 'A4/70g', unit: '箱', qty: 5, amountCents: 10442, rate: '13%', taxCents: 1358 },
      { tax: '办公用品', name: '文件夹', spec: 'A4', unit: '个', qty: 20, amountCents: 5310, rate: '13%', taxCents: 690 },
    ],
  },
  {
    file: '2026-06-01_运输_铁路电子客票_553.00.pdf',
    style: 'rail',
    invoiceNumber: '26119123456000123456',
    date: '2026-06-01',
    seller: '中国铁路北京局集团有限公司',
    categoryId: 'transport',
    categoryName: '运输',
    from: '北京南站',
    to: '上海虹桥站',
    train: 'G105',
    passenger: '张三',
    totalCents: 55300,
  },
  {
    file: '2025-11-10_油费_中国石化_300.00.pdf',
    style: 'digital',
    invoiceNumber: '25112000000123456015',
    date: '2025-11-10',
    seller: '中国石化销售股份有限公司北京石油分公司',
    categoryId: 'fuel',
    categoryName: '油费',
    items: [{ tax: '汽油', name: '92号车用汽油', spec: '92#', unit: '升', qty: 44, amountCents: 26549, rate: '13%', taxCents: 3451 }],
  },
  {
    file: '2025-08-08_家电_国美洗衣机_1999.00.pdf',
    style: 'vat',
    typeLabel: '北京增值税普通发票',
    invoiceCode: '1100251130',
    invoiceNumber: '31000016',
    date: '2025-08-08',
    seller: '北京国美电器有限公司',
    categoryId: 'appliance',
    categoryName: '家电',
    items: [{ tax: '家用电器', name: '洗衣机', spec: 'XQG100', unit: '台', qty: 1, amountCents: 176903, rate: '13%', taxCents: 22997 }],
  },
];

function totalsOf(inv) {
  if (inv.style === 'rail') return { amountCents: inv.totalCents, taxCents: 0, totalCents: inv.totalCents };
  const amountCents = inv.items.reduce((s, it) => s + it.amountCents, 0);
  const taxCents = inv.items.reduce((s, it) => s + it.taxCents, 0);
  return { amountCents, taxCents, totalCents: amountCents + taxCents };
}

// ---------- 标准版式（全电发票 / 增值税发票） ----------
function drawStandard(page, font, inv) {
  const { style } = inv;
  const isVat = style === 'vat';
  const accent = isVat ? C.red : C.teal;
  const { amountCents, taxCents, totalCents } = totalsOf(inv);
  const title = isVat ? inv.typeLabel : '电子发票（普通发票）';
  const x0 = 36;
  const x1 = 560;

  // 外框
  page.drawRectangle({ x: 22, y: 20, width: 551.28, height: 380, borderColor: C.line, borderWidth: 1 });

  drawText(page, font, title, PAGE_W / 2, PAGE_H - 48, { size: 19, color: accent, align: 'center' });
  page.drawLine({ start: { x: x0, y: PAGE_H - 58 }, end: { x: x1, y: PAGE_H - 58 }, thickness: 1.1, color: accent });

  if (isVat) {
    drawText(page, font, `发票代码：${inv.invoiceCode}`, x0, PAGE_H - 78, { size: 9.2, color: C.gray });
    drawText(page, font, `发票号码：${inv.invoiceNumber}`, x0, PAGE_H - 94, { size: 9.2, color: C.gray });
    drawText(page, font, `开票日期：${cnDate(inv.date)}`, x1, PAGE_H - 94, { size: 9.2, color: C.gray, align: 'right' });
  } else {
    drawText(page, font, `发票号码：${inv.invoiceNumber}`, x0, PAGE_H - 78, { size: 9.2, color: C.gray });
    drawText(page, font, `开票日期：${cnDate(inv.date)}`, x0, PAGE_H - 94, { size: 9.2, color: C.gray });
    drawText(page, font, '机器编号：661234567890', x1, PAGE_H - 78, { size: 8.6, color: C.gray, align: 'right' });
  }

  if (isVat) {
    drawText(page, font, `购买方  名称：${fitText(BUYER, font, 9, 200)}`, x0, PAGE_H - 122, { size: 9 });
    drawText(page, font, '纳税人识别号：91110000XXXXXXXXXX', x0, PAGE_H - 137, { size: 8.4, color: C.gray });
    drawText(page, font, `销售方  名称：${fitText(inv.seller, font, 9, 196)}`, 312, PAGE_H - 122, { size: 9 });
    drawText(page, font, '纳税人识别号：91110000YYYYYYYYYY', 312, PAGE_H - 137, { size: 8.4, color: C.gray });
  } else {
    drawText(page, font, `购买方信息  名称：${fitText(BUYER, font, 9, 330)}`, x0, PAGE_H - 122, { size: 9 });
    drawText(page, font, '统一社会信用代码/纳税人识别号：91110000XXXXXXXXXX', x0, PAGE_H - 136, { size: 8.4, color: C.gray });
    drawText(page, font, `销售方信息  名称：${fitText(inv.seller, font, 9, 330)}`, x0, PAGE_H - 158, { size: 9 });
    drawText(page, font, '统一社会信用代码/纳税人识别号：91110000YYYYYYYYYY', x0, PAGE_H - 172, { size: 8.4, color: C.gray });
  }

  // 明细表格
  const cols = [198, 50, 30, 34, 52, 60, 44, 55.28];
  const headers = ['项目名称', '规格型号', '单位', '数量', '单价', '金额', '税率/征收率', '税额'];
  const tableTop = isVat ? PAGE_H - 162 : PAGE_H - 184;
  const headH = 22;
  const rowH = 24;
  page.drawRectangle({ x: x0, y: tableTop - headH, width: x1 - x0, height: headH, color: C.light });
  let hx = x0;
  headers.forEach((h, i) => {
    const align = i === 0 ? 'left' : i >= 4 ? 'right' : 'center';
    const tx = align === 'left' ? hx + 5 : align === 'right' ? hx + cols[i] - 5 : hx + cols[i] / 2;
    drawText(page, font, h, tx, tableTop - 15, { size: 7.6, color: C.gray, align });
    hx += cols[i];
  });

  let y = tableTop - headH;
  for (const it of inv.items) {
    const price = it.amountCents / 100 / it.qty;
    const cells = [
      { v: `*${it.tax}*${it.name}`, align: 'left' },
      { v: it.spec, align: 'center' },
      { v: it.unit, align: 'center' },
      { v: String(it.qty), align: 'right' },
      { v: price.toFixed(2), align: 'right' },
      { v: fmt(it.amountCents), align: 'right' },
      { v: it.rate, align: 'center' },
      { v: fmt(it.taxCents), align: 'right' },
    ];
    let x = x0;
    cells.forEach((c, i) => {
      const tx = c.align === 'left' ? x + 5 : c.align === 'right' ? x + cols[i] - 5 : x + cols[i] / 2;
      drawText(page, font, fitText(c.v, font, 8.6, cols[i] - 8), tx, y - 16, { size: 8.6, align: c.align });
      x += cols[i];
    });
    y -= rowH;
  }

  // 合计行
  drawText(page, font, '合  计', x0 + 5, y - 16, { size: 8.6 });
  const amountRight = x0 + cols[0] + cols[1] + cols[2] + cols[3] + cols[4] + cols[5] - 5;
  drawText(page, font, fmt(amountCents), amountRight, y - 16, { size: 8.6, align: 'right' });
  drawText(page, font, fmt(taxCents), x1 - 5, y - 16, { size: 8.6, align: 'right' });
  y -= rowH;

  // 价税合计
  page.drawLine({ start: { x: x0, y: y + 2 }, end: { x: x1, y: y + 2 }, thickness: 0.8, color: C.line });
  drawText(page, font, '价税合计（大写）', x0 + 5, y - 17, { size: 8.8, color: C.gray });
  drawText(page, font, toChineseUpper(totalCents), x0 + 102, y - 17, { size: 9.6, color: accent });
  drawText(page, font, `（小写）￥${fmt(totalCents)}`, x1 - 5, y - 17, { size: 10.5, color: accent, align: 'right' });
  y -= 34;

  drawText(page, font, '备注：', x0, y, { size: 8.4, color: C.gray });
  drawText(page, font, '本发票为合成演示样例，仅用于功能测试，不具备任何法律效力', x0 + 32, y, { size: 8.4, color: C.gray });
  drawText(page, font, '开票人：系统管理员', x0, 34, { size: 8.4, color: C.gray });
  drawText(page, font, '收款人：系统管理员', x0 + 180, 34, { size: 8.4, color: C.gray });
  drawText(page, font, '复核：系统管理员', x0 + 360, 34, { size: 8.4, color: C.gray });
}

// ---------- 铁路电子客票版式 ----------
function drawRail(page, font, inv) {
  const accent = C.blue;
  drawText(page, font, '电子发票（铁路电子客票）', PAGE_W / 2, PAGE_H - 48, { size: 19, color: accent, align: 'center' });
  page.drawLine({ start: { x: 36, y: PAGE_H - 58 }, end: { x: 560, y: PAGE_H - 58 }, thickness: 1.1, color: accent });
  drawText(page, font, `发票号码：${inv.invoiceNumber}`, 36, PAGE_H - 80, { size: 9.2, color: C.gray });
  drawText(page, font, `开票日期：${cnDate(inv.date)}`, 560, PAGE_H - 80, { size: 9.2, color: C.gray, align: 'right' });

  drawText(page, font, `购买方信息  名称：${BUYER}`, 36, PAGE_H - 112, { size: 9 });
  drawText(page, font, '统一社会信用代码/纳税人识别号：91110000XXXXXXXXXX', 36, PAGE_H - 126, { size: 8.4, color: C.gray });
  drawText(page, font, `销售方信息  名称：${inv.seller}`, 36, PAGE_H - 150, { size: 9 });
  drawText(page, font, '统一社会信用代码/纳税人识别号：91110000YYYYYYYYYY', 36, PAGE_H - 164, { size: 8.4, color: C.gray });

  page.drawRectangle({ x: 36, y: 112, width: 524, height: 132, borderColor: C.line, borderWidth: 1 });
  drawText(page, font, inv.from, 110, 204, { size: 17, color: C.ink });
  drawText(page, font, '→', PAGE_W / 2, 204, { size: 17, color: accent, align: 'center' });
  drawText(page, font, inv.to, 486, 204, { size: 17, color: C.ink, align: 'right' });
  drawText(page, font, `车次 ${inv.train} · ${cnDate(inv.date)} 08:00开 · 08车05A号 · 二等座`, PAGE_W / 2, 178, {
    size: 9.2,
    color: C.gray,
    align: 'center',
  });
  drawText(page, font, `乘车人：${inv.passenger}`, 50, 148, { size: 9 });
  drawText(page, font, `票价：￥${fmt(inv.totalCents)}`, 510, 146, { size: 15, color: accent, align: 'right' });
  drawText(page, font, `票价（大写）：${toChineseUpper(inv.totalCents)}`, 50, 126, { size: 8.8, color: C.gray });

  drawText(page, font, '备注：', 36, 88, { size: 8.4, color: C.gray });
  drawText(page, font, '本发票为合成演示样例，仅用于功能测试，不具备任何法律效力', 68, 88, { size: 8.4, color: C.gray });
  drawText(page, font, '开票人：系统管理员', 36, 34, { size: 8.4, color: C.gray });
}

// ---------- 主流程 ----------
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const fontBytes = await readFile(fontPath);
const manifest = [];

for (const inv of invoices) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  doc.setTitle(`${inv.date} ${inv.seller}`);
  doc.setCreator('invoice-ledger sample generator');
  doc.setProducer('invoice-ledger sample generator');
  const page = doc.addPage([PAGE_W, PAGE_H]);
  if (inv.style === 'rail') drawRail(page, font, inv);
  else drawStandard(page, font, inv);

  const bytes = await doc.save();
  await writeFile(join(outDir, inv.file), bytes);
  const t = totalsOf(inv);
  manifest.push({
    file: inv.file,
    style: inv.style,
    invoiceNumber: inv.invoiceNumber,
    date: inv.date,
    year: Number(inv.date.slice(0, 4)),
    amountCents: t.totalCents,
    categoryId: inv.categoryId,
    categoryName: inv.categoryName,
    itemName: inv.style === 'rail' ? '铁路电子客票' : inv.items.map((it) => it.name).join('、'),
    seller: inv.seller,
    buyer: BUYER,
  });
  console.log(`generated ${inv.file} (${(bytes.length / 1024).toFixed(1)} KB) total=¥${yuan(t.totalCents)}`);
}

await writeFile(
  join(outDir, 'manifest.json'),
  `${JSON.stringify(
    {
      note: '合成样例发票，仅用于演示与测试，不具备任何法律效力',
      generatedAt: new Date().toISOString(),
      font: fontPath.replace(/\\/g, '/').split('/').pop(),
      files: manifest.map((m) => m.file),
      invoices: manifest,
    },
    null,
    2,
  )}\n`,
);

await writeFile(
  join(outDir, 'README.md'),
  `# 示例发票（合成数据）

本目录下的 PDF 均为程序合成的**演示样例**，仅用于体验「发票分类报销助手」的识别、分类统计、报销匹配与打印功能，
**不具备任何法律效力**，请勿用于实际报销或财务入账。

- 生成脚本：\`scripts/make-samples.mjs\`（\`npm run samples\`）
- 覆盖品类：油费、家电、五金、运输（含铁路电子客票）、工程、餐饮、住宿、办公
- 年度分布：2025 年 2 张、2026 年 14 张（合计 16 张，¥17,628.90）
- \`manifest.json\` 记录了每张样例的发票号码、日期、金额与预期归类，供自动化测试校验
`,
);

const files = await readdir(outDir);
console.log(`\n共生成 ${manifest.length} 张样例发票 -> public/samples（目录文件数 ${files.length}）`);
console.log(`总金额 ¥${yuan(manifest.reduce((s, m) => s + m.amountCents, 0))}`);
