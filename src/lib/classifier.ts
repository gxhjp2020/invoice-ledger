/**
 * 发票品类自动归类：基于「项目名称 / 税收分类简称 / 销售方名称」的关键词规则。
 * 匹配顺序：先看项目（含税收分类前缀），再看销售方；同一字段内先匹配自定义分类
 * （按用户添加顺序），再匹配内置分类（按默认优先级）；都不命中归入「其他」。
 */
import type { CategoryDef } from '../types';

export const OTHER_CATEGORY_ID = 'other';

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  {
    id: 'fuel',
    name: '油费',
    color: '#f59e0b',
    builtin: true,
    keywords: [
      '汽油', '柴油', '成品油', '车用汽油', '车用柴油', '加油', '加油站', '燃油', '燃料油',
      '中石化', '中石油', '中国石化', '中国石油', '92号', '95号', '98号', '0号柴油', '油卡', '石油',
    ],
  },
  {
    id: 'appliance',
    name: '家电',
    color: '#3b82f6',
    builtin: true,
    keywords: [
      '家用电器', '家电', '空调', '冰箱', '电冰箱', '洗衣机', '电视机', '电视', '热水器', '微波炉',
      '电磁炉', '电风扇', '吸油烟机', '燃气灶', '厨卫电器', '格力', '美的', '海尔', '苏宁易购', '国美',
      '小米之家', '小家电', '空气净化器', '电饭煲', '洗衣机', '冷柜', '音响',
    ],
  },
  {
    id: 'hardware',
    name: '五金',
    color: '#64748b',
    builtin: true,
    keywords: [
      '五金', '建材', '水暖', '管件', '阀门', '螺丝', '螺栓', '螺母', '轴承', '电动工具', '手动工具',
      '五金工具', '焊材', '电料', '灯具', '锁具', '板材', '铝材', '不锈钢', '钢材', '电线电缆', '劳保用品',
      '标准件', '密封件', '油漆涂料', '合页', '铰链', '水管', '龙头', '开关插座',
    ],
  },
  {
    id: 'transport',
    name: '运输',
    color: '#14b8a6',
    builtin: true,
    keywords: [
      '运输', '货运', '物流', '配送', '快递', '装卸', '搬运', '通行费', '过路费', '高速公路', '高速通行',
      'etc', '停车费', '客运', '出租车', '网约车', '滴滴', '铁路', '客票', '火车票', '机票', '航空', '行程单',
      '运费', '货拉拉', '运输服务', '货物运输', '旅客运输', '车辆维修', '汽车维修', '轮胎', '保养',
    ],
  },
  {
    id: 'engineering',
    name: '工程',
    color: '#8b5cf6',
    builtin: true,
    keywords: [
      '工程', '建筑', '施工', '安装', '装修', '装饰', '修缮', '维修', '劳务', '土建', '水电', '管道',
      '钢结构', '混凝土', '水泥', '砂石', '监理', '机械租赁', '挖掘机', '脚手架', '工程款', '建筑工程',
      '市政工程', '建筑服务', '施工费', '改造',
    ],
  },
  {
    id: 'dining',
    name: '餐饮',
    color: '#ef4444',
    builtin: true,
    keywords: [
      '餐饮', '餐费', '饭店', '餐厅', '食品', '美团', '饿了么', '饮食', '工作餐', '快餐', '火锅', '咖啡',
      '奶茶', '餐饮服务', '酒水',
    ],
  },
  {
    id: 'hotel',
    name: '住宿',
    color: '#ec4899',
    builtin: true,
    keywords: ['住宿', '酒店', '宾馆', '旅馆', '民宿', '客房', '住宿服务', '住宿费'],
  },
  {
    id: 'office',
    name: '办公',
    color: '#0ea5e9',
    builtin: true,
    keywords: [
      '办公', '文具', '打印', '复印', '耗材', '墨盒', '硒鼓', '纸张', '电脑', '计算机', '软件', '技术服务',
      '信息服务', '通信', '话费', '宽带', '办公用品', '办公设备', '文件夹', '笔记本',
    ],
  },
  {
    id: OTHER_CATEGORY_ID,
    name: '其他',
    color: '#94a3b8',
    builtin: true,
    keywords: [],
  },
];

export const CATEGORY_COLOR_PALETTE = [
  '#f59e0b', '#3b82f6', '#64748b', '#14b8a6', '#8b5cf6', '#ef4444', '#ec4899', '#0ea5e9',
  '#22c55e', '#f97316', '#6366f1', '#84cc16', '#a855f7', '#0891b2', '#be123c', '#78716c',
];

export function normalizeForMatch(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

export interface ClassifyInput {
  itemName: string;
  itemCategoryHint?: string;
  seller?: string;
}

export interface ClassifyResult {
  categoryId: string;
  keyword: string | null;
  field: 'item' | 'seller' | null;
}

/** 返回发票应归属的分类 id 及命中的关键词 */
export function classifyInvoice(input: ClassifyInput, categories: CategoryDef[]): ClassifyResult {
  const fallback = categories.find((c) => c.id === OTHER_CATEGORY_ID) ?? categories[categories.length - 1];
  const itemText = normalizeForMatch(`${input.itemCategoryHint ?? ''} ${input.itemName ?? ''}`);
  const sellerText = normalizeForMatch(input.seller ?? '');
  // 自定义分类优先于内置分类，方便用户用自定义规则覆盖默认归类
  const ordered = [
    ...categories.filter((c) => !c.builtin && (!fallback || c.id !== fallback.id)),
    ...categories.filter((c) => c.builtin && (!fallback || c.id !== fallback.id)),
  ];

  for (const [field, text] of [
    ['item', itemText],
    ['seller', sellerText],
  ] as const) {
    if (!text) continue;
    for (const cat of ordered) {
      for (const kw of cat.keywords) {
        const k = normalizeForMatch(kw);
        if (k && text.includes(k)) {
          return { categoryId: cat.id, keyword: kw, field };
        }
      }
    }
  }
  return { categoryId: fallback ? fallback.id : categories[0]?.id ?? OTHER_CATEGORY_ID, keyword: null, field: null };
}

/** 兼容旧设置：补齐缺失的内置分类，保证「其他」始终存在且排在最后 */
export function normalizeCategories(input: CategoryDef[] | undefined | null): CategoryDef[] {
  const list = Array.isArray(input) ? input.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string') : [];
  const byId = new Map(list.map((c) => [c.id, c]));
  const merged: CategoryDef[] = [];
  for (const def of DEFAULT_CATEGORIES) {
    const existing = byId.get(def.id);
    if (existing) {
      merged.push({
        ...def,
        ...existing,
        keywords: Array.isArray(existing.keywords) ? existing.keywords : def.keywords,
        builtin: true,
      });
      byId.delete(def.id);
    } else {
      merged.push({ ...def, keywords: [...def.keywords] });
    }
  }
  const other = merged.find((c) => c.id === OTHER_CATEGORY_ID);
  const rest = merged.filter((c) => c.id !== OTHER_CATEGORY_ID);
  for (const custom of byId.values()) {
    if (custom.id === OTHER_CATEGORY_ID) continue;
    rest.push({ ...custom, builtin: false, keywords: Array.isArray(custom.keywords) ? custom.keywords : [] });
  }
  return other ? [...rest, other] : rest;
}

/** 解析逗号/顿号/换行分隔的关键词输入 */
export function parseKeywords(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(/[,，、;；\n\r]+/)) {
    const kw = raw.trim();
    if (!kw) continue;
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(kw);
  }
  return out;
}
