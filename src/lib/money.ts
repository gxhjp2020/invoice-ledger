/** 金额工具：全部使用「分」为单位的整数运算，避免浮点误差 */

const CN_DIGITS = '零壹贰叁肆伍陆柒捌玖';
const CN_UNITS = ['', '拾', '佰', '仟'];
const CN_BIG_UNITS = ['', '万', '亿', '万亿'];

/**
 * 把用户输入或识别出的金额字符串解析为「分」。
 * 支持 ¥ / ￥ / 千分位逗号 / 空格 / 末尾「元」；超过两位小数按四舍五入处理。
 */
export function parseAmountToCents(input: string): number | null {
  if (typeof input !== 'string') return null;
  let s = input.normalize('NFKC').trim();
  s = s.replace(/[¥￥,，\s]/g, '').replace(/元$/, '');
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const yuan = Number(m[1]);
  if (!Number.isFinite(yuan)) return null;
  const fracRaw = m[2] ?? '';
  const frac2 = (fracRaw + '00').slice(0, 2);
  let cents = yuan * 100 + Number(frac2);
  // 第三位小数四舍五入
  if (fracRaw.length > 2 && Number(fracRaw[2]) >= 5) cents += 1;
  if (!Number.isSafeInteger(cents) || cents < 0) return null;
  return cents;
}

/** 1234567 -> "12,345.67"（不带货币符号，负数带前置负号） */
export function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const yuan = Math.floor(abs / 100);
  const frac = abs % 100;
  const withSep = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${withSep}.${String(frac).padStart(2, '0')}`;
}

/** 1234567 -> "¥12,345.67"；负数输出 "-¥12.34" */
export function formatYuan(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded < 0) return `-¥${formatCents(-rounded)}`;
  return `¥${formatCents(rounded)}`;
}

/** 用于输入框回填：1234567 -> "12345.67"（无千分位） */
export function centsToInput(cents: number): string {
  return formatCents(cents).replace(/,/g, '');
}

function sectionToChinese(section: number): string {
  // 0..9999
  const str = String(section).padStart(4, '0');
  let out = '';
  let pendingZero = false;
  for (let i = 0; i < 4; i++) {
    const d = Number(str[i]);
    const unit = CN_UNITS[3 - i];
    if (d === 0) {
      if (out !== '') pendingZero = true;
    } else {
      if (pendingZero) {
        out += '零';
        pendingZero = false;
      }
      out += CN_DIGITS[d] + unit;
    }
  }
  return out;
}

function integerToChinese(n: number): string {
  if (n === 0) return '零';
  const groups: number[] = [];
  let rest = n;
  while (rest > 0) {
    groups.push(rest % 10000);
    rest = Math.floor(rest / 10000);
  }
  if (groups.length > CN_BIG_UNITS.length) {
    throw new Error('金额超出支持范围');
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
    out += sectionToChinese(sec) + CN_BIG_UNITS[g];
    needZero = false;
  }
  return out;
}

/**
 * 人民币大写金额（财务规范写法）。
 * 例：100.05 -> 壹佰元零伍分；1001.00 -> 壹仟零壹元整；0.50 -> 零元伍角。
 */
export function toChineseUpper(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded < 0) throw new Error('金额不能为负数');
  if (!Number.isFinite(rounded)) throw new Error('无效金额');
  const yuan = Math.floor(rounded / 100);
  const jiao = Math.floor((rounded % 100) / 10);
  const fen = rounded % 10;

  let out = `${integerToChinese(yuan)}元`;
  if (jiao === 0 && fen === 0) {
    return `${out}整`;
  }
  if (jiao > 0) {
    out += `${CN_DIGITS[jiao]}角`;
    if (fen > 0) out += `${CN_DIGITS[fen]}分`;
  } else {
    out += `零${CN_DIGITS[fen]}分`;
  }
  return out;
}
