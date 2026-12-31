import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  OTHER_CATEGORY_ID,
  classifyInvoice,
  normalizeCategories,
  parseKeywords,
} from '../src/lib/classifier';

describe('classifier：默认分类自动归类', () => {
  const cases: [string, string, string, string][] = [
    ['95号车用汽油', '汽油', '中国石油天然气股份有限公司', 'fuel'],
    ['92号车用柴油', '成品油', '中国石化销售股份有限公司', 'fuel'],
    ['空调', '家用电器', '格力电器销售有限公司', 'appliance'],
    ['电冰箱', '家用电器', '某某家电有限公司', 'appliance'],
    ['不锈钢螺栓', '五金', '某某五金商行', 'hardware'],
    ['水暖管件', '五金', '某某建材经营部', 'hardware'],
    ['货物运输服务', '运输服务', '某某物流有限公司', 'transport'],
    ['通行费', '通行费', '某某高速公路有限公司', 'transport'],
    ['工程款', '建筑服务', '某某建筑工程有限公司', 'engineering'],
    ['装饰装修', '建筑服务', '某某装饰工程有限公司', 'engineering'],
    ['餐饮服务', '餐饮服务', '某某餐厅', 'dining'],
    ['住宿服务', '住宿服务', '某某酒店', 'hotel'],
    ['办公用品', '办公用品', '某某文具店', 'office'],
  ];
  for (const [itemName, hint, seller, expected] of cases) {
    it(`${itemName} -> ${expected}`, () => {
      const r = classifyInvoice({ itemName, itemCategoryHint: hint, seller }, DEFAULT_CATEGORIES);
      expect(r.categoryId).toBe(expected);
      expect(r.keyword).not.toBeNull();
    });
  }

  it('项目未命中时按销售方归类', () => {
    const r = classifyInvoice({ itemName: '配件', seller: '上海某某五金商行' }, DEFAULT_CATEGORIES);
    expect(r.categoryId).toBe('hardware');
    expect(r.field).toBe('seller');
  });

  it('都不命中归入其他', () => {
    const r = classifyInvoice({ itemName: '未知物品', seller: '某某商贸有限公司' }, DEFAULT_CATEGORIES);
    expect(r.categoryId).toBe(OTHER_CATEGORY_ID);
    expect(r.keyword).toBeNull();
  });

  it('关键词大小写不敏感（ETC）', () => {
    const r = classifyInvoice({ itemName: 'etc通行费', seller: '' }, DEFAULT_CATEGORIES);
    expect(r.categoryId).toBe('transport');
  });

  it('自定义分类参与匹配，顺序优先', () => {
    const cats = normalizeCategories([
      ...DEFAULT_CATEGORIES.filter((c) => c.id !== OTHER_CATEGORY_ID),
      { id: 'custom_tel', name: '通讯费', color: '#22c55e', keywords: ['话费', '流量'] },
      DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1],
    ]);
    const r = classifyInvoice({ itemName: '手机话费充值', seller: '中国移动' }, cats);
    expect(r.categoryId).toBe('custom_tel');
    expect(cats[cats.length - 1].id).toBe(OTHER_CATEGORY_ID);
  });
});

describe('classifier：分类配置工具', () => {
  it('normalizeCategories 补齐内置分类并把「其他」放最后', () => {
    const cats = normalizeCategories([{ id: 'other', name: '其他', color: '#000', keywords: [] }]);
    expect(cats.map((c) => c.id)).toEqual(DEFAULT_CATEGORIES.map((c) => c.id));
    expect(cats[cats.length - 1].id).toBe(OTHER_CATEGORY_ID);
  });

  it('parseKeywords 去重并支持中英文分隔符', () => {
    expect(parseKeywords('汽油, 柴油、加油；汽油\nETC, etc')).toEqual(['汽油', '柴油', '加油', 'ETC']);
  });
});
