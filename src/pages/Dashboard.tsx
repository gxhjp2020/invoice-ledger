import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { CategoryChip, StatusBadge } from '../components/CategoryChip';
import { formatYuan } from '../lib/money';
import { availableYears, calcTotals, invoiceYear, isEligibleForReimbursement, sortInvoices, summarizeByCategory } from '../lib/stats';
import { currentYear } from '../lib/format';
import { toast } from '../state/toast';

export function Dashboard({ navigate }: { navigate: (hash: string) => void }) {
  const { invoices, categories, categoryMap, loadDemo } = useApp();
  const yearNow = currentYear();
  const [distYear, setDistYear] = useState<string>(String(yearNow));
  const [demoLoading, setDemoLoading] = useState(false);

  const totalsAll = useMemo(() => calcTotals(invoices), [invoices]);
  const totalsYear = useMemo(
    () => calcTotals(invoices.filter((i) => invoiceYear(i) === String(yearNow))),
    [invoices, yearNow],
  );
  const eligible = useMemo(() => invoices.filter((i) => isEligibleForReimbursement(i, yearNow)), [invoices, yearNow]);
  const eligibleTotal = useMemo(() => eligible.reduce((s, i) => s + i.amountCents, 0), [eligible]);
  const years = useMemo(() => availableYears(invoices, yearNow), [invoices, yearNow]);
  const activeCategoryCount = useMemo(
    () => new Set(invoices.map((i) => i.category)).size,
    [invoices],
  );

  const distSummaries = useMemo(() => {
    const list = distYear === 'all' ? invoices : invoices.filter((i) => invoiceYear(i) === distYear);
    return summarizeByCategory(list, categories)
      .filter((s) => s.count > 0)
      .sort((a, b) => b.totalCents - a.totalCents);
  }, [invoices, categories, distYear]);
  const distTotal = useMemo(() => distSummaries.reduce((s, x) => s + x.totalCents, 0), [distSummaries]);
  const distMax = useMemo(() => Math.max(1, ...distSummaries.map((s) => s.totalCents)), [distSummaries]);

  const recent = useMemo(() => sortInvoices(invoices).slice(0, 6), [invoices]);

  const handleDemo = async () => {
    setDemoLoading(true);
    try {
      const r = await loadDemo();
      if (r.added.length > 0) {
        toast.success(`已载入 ${r.added.length} 张示例发票，快去「分类统计」和「报销方案」体验吧`);
      }
      if (r.failed.length > 0) toast.error(`${r.failed.length} 个示例文件导入失败：${r.failed[0].reason}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '示例数据载入失败');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">总览</h1>
          <p className="page-sub">发票分类、统计与报销的一站式本地工作台 · 所有数据仅保存在本机浏览器</p>
        </div>
        <div className="page-actions">
          <button className="btn" type="button" onClick={() => navigate('#/reimburse')}>
            <Icon name="wallet" size={16} /> 新建报销方案
          </button>
          <button className="btn btn-primary" type="button" onClick={() => navigate('#/invoices?upload=1')}>
            <Icon name="upload" size={16} /> 上传发票
          </button>
        </div>
      </div>

      {invoices.length === 0 ? (
        <div className="card hero-empty">
          <div className="hero-icon">
            <Icon name="receipt" size={30} />
          </div>
          <h2>还没有发票，先从第一张 PDF 开始</h2>
          <p>
            把电子发票（增值税发票、全电发票、铁路客票等）拖进来，系统会自动识别金额、日期与项目名称，
            按油费、家电、五金、运输、工程等品类归类统计，并按你填写的报销金额智能匹配最接近的发票组合。
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" type="button" onClick={() => navigate('#/invoices?upload=1')}>
              <Icon name="upload" size={17} /> 上传发票 PDF
            </button>
            <button className="btn btn-lg" type="button" onClick={handleDemo} disabled={demoLoading}>
              {demoLoading ? <span className="spinner sm" /> : <Icon name="sparkles" size={17} />}
              {demoLoading ? '正在载入示例…' : '载入示例发票体验'}
            </button>
          </div>
          <div className="feature-row">
            <div className="feature-item">
              <b>① 自动识别归类</b>
              <span>解析 PDF 文本层，提取发票号码、日期、价税合计、项目名称与销售方，按关键词规则自动归入对应品类。</span>
            </div>
            <div className="feature-item">
              <b>② 分类统计看板</b>
              <span>按年度查看每个品类的发票明细：时间、内容名称、金额、小计与未报销 / 已报销拆分。</span>
            </div>
            <div className="feature-item">
              <b>③ 智能报销匹配</b>
              <span>输入报销金额，从当年未报销发票中搜索最接近的若干组合方案，采用后自动标记「已报销」并合并打印。</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-top">
                <span className="stat-label">发票总数</span>
                <span className="stat-icon">
                  <Icon name="file" size={17} />
                </span>
              </div>
              <div className="stat-value">
                {totalsAll.count}
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-3)', marginLeft: 4 }}>张</span>
              </div>
              <div className="stat-sub">
                覆盖 {activeCategoryCount} 个品类 · 本年 {totalsYear.count} 张
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span className="stat-label">发票总金额</span>
                <span className="stat-icon">
                  <Icon name="coins" size={17} />
                </span>
              </div>
              <div className="stat-value">{formatYuan(totalsAll.totalCents)}</div>
              <div className="stat-sub">本年合计 {formatYuan(totalsYear.totalCents)}</div>
            </div>
            <div className="stat-card highlight">
              <div className="stat-top">
                <span className="stat-label">本年待报销金额（{yearNow} 年）</span>
                <span className="stat-icon">
                  <Icon name="wallet" size={17} />
                </span>
              </div>
              <div className="stat-value">{formatYuan(eligibleTotal)}</div>
              <div className="stat-sub">
                {eligible.length} 张未报销发票可参与匹配 · 往年及已报销发票自动排除
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span className="stat-label">已报销金额</span>
                <span className="stat-icon">
                  <Icon name="check" size={17} />
                </span>
              </div>
              <div className="stat-value">{formatYuan(totalsAll.reimbursedCents)}</div>
              <div className="stat-sub">{totalsAll.reimbursedCount} 张发票已标记「已报销」</div>
            </div>
          </div>

          <div className="dash-grid">
            <div className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">
                    <Icon name="tag" size={16} /> 品类金额分布
                  </div>
                  <div className="card-desc">按品类汇总发票金额与占比</div>
                </div>
                <select className="select" value={distYear} onChange={(e) => setDistYear(e.target.value)} aria-label="选择统计年度">
                  <option value="all">全部年度</option>
                  {years.map((y) => (
                    <option key={y} value={String(y)}>
                      {y} 年
                    </option>
                  ))}
                </select>
              </div>
              {distSummaries.length === 0 ? (
                <div className="empty">
                  <p style={{ marginBottom: 0 }}>{distYear === 'all' ? '暂无发票' : `${distYear} 年暂无发票`}</p>
                </div>
              ) : (
                <div className="bar-list">
                  {distSummaries.map((s) => {
                    const pct = distTotal > 0 ? (s.totalCents / distTotal) * 100 : 0;
                    return (
                      <div className="bar-row" key={s.category.id}>
                        <div className="bar-name">
                          <span className="cat-dot" style={{ background: s.category.color }} />
                          {s.category.name}
                        </div>
                        <div className="bar-track">
                          <div
                            className="bar-fill"
                            style={{ width: `${Math.max(2, (s.totalCents / distMax) * 100)}%`, background: s.category.color }}
                          />
                        </div>
                        <div className="bar-val">
                          <b>{formatYuan(s.totalCents)}</b>
                          <span>
                            {s.count} 张 · {pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">
                    <Icon name="clock" size={16} /> 最近发票
                  </div>
                  <div className="card-desc">按开票日期倒序展示最近 6 张</div>
                </div>
                <button className="link-btn" type="button" onClick={() => navigate('#/invoices')}>
                  查看全部 →
                </button>
              </div>
              <div className="table-wrap" style={{ padding: '10px 8px 6px' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>开票日期</th>
                      <th>内容名称 / 销售方</th>
                      <th>品类</th>
                      <th className="num">金额</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((inv) => (
                      <tr key={inv.id}>
                        <td className="nowrap" style={{ fontSize: 13 }}>
                          {inv.date || <span className="muted">—</span>}
                        </td>
                        <td>
                          <div className="cell-item" style={{ maxWidth: 260 }}>
                            <span className="name ellipsis">{inv.itemName || '未识别项目'}</span>
                            <span className="sub">{inv.seller || '未识别销售方'}</span>
                          </div>
                        </td>
                        <td>
                          <CategoryChip category={categoryMap.get(inv.category)} />
                        </td>
                        <td className="num amount">{formatYuan(inv.amountCents)}</td>
                        <td>
                          <StatusBadge status={inv.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
