import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { StatusBadge } from '../components/CategoryChip';
import { formatYuan } from '../lib/money';
import { availableYears, calcTotals, invoiceYear, summarizeByCategory } from '../lib/stats';
import { currentYear } from '../lib/format';

const COLLAPSE_LIMIT = 6;

export function CategoriesPage() {
  const { invoices, categories } = useApp();
  const yearNow = currentYear();
  const years = useMemo(() => availableYears(invoices, yearNow), [invoices, yearNow]);
  const [year, setYear] = useState<string>(String(yearNow));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const filtered = useMemo(
    () => (year === 'all' ? invoices : invoices.filter((i) => invoiceYear(i) === year)),
    [invoices, year],
  );
  const summaries = useMemo(() => summarizeByCategory(filtered, categories), [filtered, categories]);
  const totals = useMemo(() => calcTotals(filtered), [filtered]);
  const nonEmpty = summaries.filter((s) => s.count > 0).length;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">分类统计</h1>
          <p className="page-sub">按品类汇总发票：时间、内容名称、金额与小计一目了然；自动归类结果可在「发票库」中随时调整</p>
        </div>
        <div className="page-actions">
          <label className="field-label" htmlFor="cat-year" style={{ marginRight: -4 }}>
            统计年度
          </label>
          <select id="cat-year" className="select" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="all">全部年度</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y} 年{y === yearNow ? '（当前年份）' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="cat-summary-strip">
        <div className="mini-stat">
          <label>发票合计金额</label>
          <b>{formatYuan(totals.totalCents)}</b>
          <span>{year === 'all' ? '全部年度' : `${year} 年`} · 共 {totals.count} 张</span>
        </div>
        <div className="mini-stat">
          <label>未报销金额</label>
          <b style={{ color: 'var(--primary)' }}>{formatYuan(totals.unusedCents)}</b>
          <span>{totals.unusedCount} 张待报销</span>
        </div>
        <div className="mini-stat">
          <label>已报销金额</label>
          <b style={{ color: 'var(--success)' }}>{formatYuan(totals.reimbursedCents)}</b>
          <span>{totals.reimbursedCount} 张已标记「已报销」</span>
        </div>
        <div className="mini-stat">
          <label>涉及品类</label>
          <b>
            {nonEmpty}
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-3)', marginLeft: 4 }}>/ {categories.length} 个</span>
          </b>
          <span>空分类也会保留显示，便于对照</span>
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon">
            <Icon name="tag" size={24} />
          </div>
          <h3>还没有分类</h3>
          <p>请先在「设置」中添加发票品类。</p>
        </div>
      ) : (
        <div className="cat-grid">
          {summaries.map((s) => {
            const isExpanded = Boolean(expanded[s.category.id]);
            const visible = isExpanded ? s.invoices : s.invoices.slice(0, COLLAPSE_LIMIT);
            const hiddenCount = s.invoices.length - visible.length;
            return (
              <section className="cat-card" key={s.category.id} style={{ ['--cat-color' as string]: s.category.color }}>
                <div className="cat-card-head">
                  <div className="cat-card-title">
                    <div className="cat-card-name">
                      <span className="cat-dot" style={{ background: s.category.color }} />
                      {s.category.name}
                    </div>
                    <span className="cat-card-count">{s.count} 张</span>
                  </div>
                  <div className="cat-card-total">{formatYuan(s.totalCents)}</div>
                  <div className="cat-card-meta">
                    <span>
                      未报销 <b>{formatYuan(s.unusedCents)}</b>（{s.unusedCount} 张）
                    </span>
                    <span>
                      已报销 <b>{formatYuan(s.reimbursedCents)}</b>（{s.reimbursedCount} 张）
                    </span>
                  </div>
                </div>
                {s.invoices.length === 0 ? (
                  <div className="cat-empty">该分类下暂无发票</div>
                ) : (
                  <>
                    <div className="cat-invoice-list">
                      {visible.map((inv) => (
                        <div className="cat-invoice-row" key={inv.id}>
                          <span className="cat-invoice-date">{inv.date || '日期待核对'}</span>
                          <div className="cat-invoice-main">
                            <div className="cat-invoice-name" title={inv.itemName || '未识别项目'}>
                              {inv.itemName || '未识别项目'}
                            </div>
                            <div className="cat-invoice-sub" title={inv.seller}>
                              {inv.seller || '未识别销售方'}
                              {inv.invoiceNumber ? ` · ${inv.invoiceNumber}` : ''}
                            </div>
                          </div>
                          <StatusBadge status={inv.status} />
                          <span className="cat-invoice-amount">{formatYuan(inv.amountCents)}</span>
                        </div>
                      ))}
                    </div>
                    {s.invoices.length > COLLAPSE_LIMIT ? (
                      <div className="cat-more">
                        <button
                          className="link-btn"
                          type="button"
                          onClick={() => setExpanded((prev) => ({ ...prev, [s.category.id]: !isExpanded }))}
                        >
                          {isExpanded ? '收起' : `展开其余 ${hiddenCount} 张`}
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
