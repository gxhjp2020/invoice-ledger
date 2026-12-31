import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { CategoryChip } from '../components/CategoryChip';
import { formatYuan, parseAmountToCents } from '../lib/money';
import { findReimbursementPlans, type PlanResult, type ReimbursePlan } from '../lib/reimburse';
import { availableYears, isEligibleForReimbursement } from '../lib/stats';
import { currentYear, formatDateTime } from '../lib/format';
import { diffLabel } from '../lib/printDoc';
import { printReimbursement } from '../lib/printService';
import { toast } from '../state/toast';
import { useRecordActions } from '../state/useRecordActions';
import type { Invoice, Reimbursement } from '../types';

interface ResultState {
  result: PlanResult;
  targetCents: number;
  year: number;
  maxPlans: number;
  allowOver: boolean;
}

function PlanDiffChip({ diffCents }: { diffCents: number }) {
  if (diffCents === 0) {
    return (
      <span className="plan-diff exact">
        <Icon name="check" size={12} /> 精确匹配
      </span>
    );
  }
  if (diffCents < 0) {
    return <span className="plan-diff under">少 {formatYuan(-diffCents)}</span>;
  }
  return <span className="plan-diff over">超出 {formatYuan(diffCents)}</span>;
}

export function ReimbursePage({ navigate }: { navigate: (hash: string) => void }) {
  const { invoices, categoryMap, adoptPlan } = useApp();
  const { busy, printRecord, exportRecord, undoRecord } = useRecordActions();
  const yearNow = currentYear();
  const years = useMemo(() => availableYears(invoices, yearNow), [invoices, yearNow]);

  const [amountInput, setAmountInput] = useState('');
  const [year, setYear] = useState<number>(yearNow);
  const [maxPlans, setMaxPlans] = useState<number>(5);
  const [allowOver, setAllowOver] = useState<boolean>(true);
  const [result, setResult] = useState<ResultState | null>(null);
  const [generating, setGenerating] = useState(false);
  const [adoptingKey, setAdoptingKey] = useState<string | null>(null);
  const [lastAdopted, setLastAdopted] = useState<Reimbursement | null>(null);

  const invoiceMap = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  const eligible = useMemo(() => invoices.filter((i) => isEligibleForReimbursement(i, year)), [invoices, year]);
  const eligibleTotal = useMemo(() => eligible.reduce((s, i) => s + i.amountCents, 0), [eligible]);

  const handleGenerate = () => {
    if (generating) return;
    const targetCents = parseAmountToCents(amountInput);
    if (targetCents === null || targetCents <= 0) {
      toast.error('请输入大于 0 的报销金额，例如 1000 或 1000.50');
      return;
    }
    if (eligible.length === 0) {
      toast.error(`${year} 年没有可用于报销的发票（需未报销且开票日期在该年度）`);
      return;
    }
    setGenerating(true);
    setResult(null);
    window.setTimeout(() => {
      try {
        const res = findReimbursementPlans(
          eligible.map((i) => ({ id: i.id, amountCents: i.amountCents })),
          targetCents,
          { maxPlans, allowOver, timeLimitMs: 600 },
        );
        setResult({ result: res, targetCents, year, maxPlans, allowOver });
        if (res.plans.length === 0) toast.info('没有找到可用方案，请调整报销金额或年度');
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '方案计算失败');
      } finally {
        setGenerating(false);
      }
    }, 30);
  };

  const handleAdopt = async (plan: ReimbursePlan, withPrint: boolean, idx: number) => {
    if (!result || adoptingKey) return;
    const { targetCents, year: planYear, maxPlans: planMax, allowOver: planAllowOver } = result;
    // 打印需要在点击事件内同步预开窗口，否则会被弹窗拦截
    const win = withPrint ? window.open('about:blank', '_blank') : null;
    setAdoptingKey(`${withPrint ? 'print' : 'adopt'}-${idx}`);
    try {
      const record = await adoptPlan(plan, { targetCents, year: planYear });
      setLastAdopted(record);
      // 采用后立即用剩余可用发票重新计算备选方案
      const adoptedSet = new Set(plan.invoiceIds);
      const remaining = eligible.filter((i) => !adoptedSet.has(i.id));
      const nextRes = findReimbursementPlans(
        remaining.map((i) => ({ id: i.id, amountCents: i.amountCents })),
        targetCents,
        { maxPlans: planMax, allowOver: planAllowOver, timeLimitMs: 600 },
      );
      setResult({ result: nextRes, targetCents, year: planYear, maxPlans: planMax, allowOver: planAllowOver });
      toast.success(`已采用方案 ${record.batchNo}：${record.items.length} 张发票已标记为「已报销」`);
      if (withPrint) {
        try {
          await printReimbursement(record, invoices, win);
        } catch (e) {
          if (win && !win.closed) win.close();
          toast.error(
            `发票已标记为「已报销」，但打印窗口打开失败：${e instanceof Error ? e.message : '未知错误'}。可在「报销记录」中重新打印。`,
          );
        }
      }
    } catch (e) {
      if (win && !win.closed) win.close();
      toast.error(e instanceof Error ? e.message : '采用方案失败');
    } finally {
      setAdoptingKey(null);
    }
  };

  const handleBannerUndo = async () => {
    if (!lastAdopted) return;
    const ok = await undoRecord(lastAdopted);
    if (ok) {
      setLastAdopted(null);
      setResult(null);
    }
  };

  const shownResult = result && result.year === year && !generating ? result : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">报销方案</h1>
          <p className="page-sub">
            输入需要报销的金额，从当前年度未报销发票中搜索合计最接近的若干组合方案；采用后所选发票自动标记「已报销」并锁定
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" type="button" onClick={() => navigate('#/history')}>
            <Icon name="clock" size={16} /> 报销记录
          </button>
        </div>
      </div>

      <div className="reimburse-layout">
        <div className="card form-card">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="wallet" size={16} /> 报销条件
              </div>
              <div className="card-desc">仅使用所选年度内、未报销且金额有效的发票</div>
            </div>
          </div>
          <div className="form-body">
            <div className="field">
              <label className="field-label" htmlFor="target-amount">
                需要报销的金额
              </label>
              <div className="input-affix">
                <span className="affix">¥</span>
                <input
                  id="target-amount"
                  className="input"
                  inputMode="decimal"
                  placeholder="例如 1000.00"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setResult(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGenerate();
                  }}
                />
              </div>
            </div>
            <div className="form-row-2">
              <div className="field">
                <label className="field-label" htmlFor="re-year">
                  发票年度
                </label>
                <select
                  id="re-year"
                  className="select"
                  value={year}
                  onChange={(e) => {
                    setYear(Number(e.target.value));
                    setResult(null);
                  }}
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y} 年{y === yearNow ? '（今年）' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="re-plans">
                  备选方案数
                </label>
                <select
                  id="re-plans"
                  className="select"
                  value={maxPlans}
                  onChange={(e) => {
                    setMaxPlans(Number(e.target.value));
                    setResult(null);
                  }}
                >
                  {[3, 5, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} 个
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allowOver}
                onChange={(e) => {
                  setAllowOver(e.target.checked);
                  setResult(null);
                }}
              />
              <span>
                允许合计金额超出目标
                <span className="sub-line" style={{ marginTop: 0 }}>
                  关闭后只在合计不超过目标金额的方案中优选
                </span>
              </span>
            </label>

            <div className={`eligible-box${eligible.length === 0 ? ' empty' : ''}`} data-testid="eligible-box">
              {eligible.length === 0 ? (
                <>
                  <b>{year} 年暂无可用于报销的发票。</b>
                  <br />
                  可用发票需同时满足：未报销、金额大于 0、开票日期属于 {year} 年。往年发票与已报销发票会自动排除。
                </>
              ) : (
                <>
                  <b>{year} 年可用发票</b>（未报销 · 已排除往年与已报销）
                  <div className="eligible-nums">
                    <span>
                      <b>{eligible.length}</b> 张
                    </span>
                    <span>
                      合计 <b>{formatYuan(eligibleTotal)}</b>
                    </span>
                  </div>
                </>
              )}
            </div>

            <button
              className="btn btn-primary btn-lg btn-block"
              type="button"
              onClick={handleGenerate}
              disabled={generating || eligible.length === 0}
            >
              {generating ? <span className="spinner sm" /> : <Icon name="sparkles" size={17} />}
              {generating ? '正在搜索最优方案…' : '生成报销方案'}
            </button>
            <div className="field-hint">
              匹配规则：差额绝对值最小优先 → 同差额优先不超过目标 → 发票张数更少优先。相同金额构成只保留一个方案，让备选更有区分度。
            </div>
          </div>
        </div>

        <div>
          {lastAdopted ? (
            <div className="adopted-banner" data-testid="adopted-banner">
              <div className="ok-icon">
                <Icon name="check" size={18} />
              </div>
              <div className="ab-main">
                <div className="ab-title">
                  已采用方案 {lastAdopted.batchNo} · {lastAdopted.items.length} 张发票已标记为「已报销」
                </div>
                <div className="ab-sub">
                  目标 {formatYuan(lastAdopted.targetCents)} · 合计 {formatYuan(lastAdopted.totalCents)} ·{' '}
                  {diffLabel(lastAdopted.diffCents)} · {formatDateTime(lastAdopted.createdAt)}
                </div>
              </div>
              <div className="ab-actions">
                <button
                  className="btn btn-sm btn-primary"
                  type="button"
                  disabled={busy === `print-${lastAdopted.id}`}
                  onClick={() => printRecord(lastAdopted)}
                >
                  <Icon name="printer" size={14} /> 重新打印
                </button>
                <button
                  className="btn btn-sm"
                  type="button"
                  disabled={busy === `export-${lastAdopted.id}`}
                  onClick={() => exportRecord(lastAdopted)}
                >
                  <Icon name="download" size={14} /> 导出 PDF
                </button>
                <button
                  className="btn btn-sm btn-danger"
                  type="button"
                  disabled={busy === `undo-${lastAdopted.id}`}
                  onClick={handleBannerUndo}
                >
                  <Icon name="undo" size={14} /> 撤销
                </button>
              </div>
            </div>
          ) : null}

          {!shownResult && !generating ? (
            <div className="card">
              <div className="card-head">
                <div>
                  <div className="card-title">
                    <Icon name="info" size={16} /> 使用说明
                  </div>
                  <div className="card-desc">四步完成一次报销匹配与打印</div>
                </div>
              </div>
              <div className="steps-hint">
                <div className="step">
                  <span className="step-num">1</span>
                  <div>
                    在左侧输入需要报销的金额，确认发票年度（默认当前年份）。系统只使用<b>未报销</b>且开票日期在所选年度内的发票。
                  </div>
                </div>
                <div className="step">
                  <span className="step-num">2</span>
                  <div>点击「生成报销方案」，系统按合计金额最接近目标的原则给出多个优先方案，并标注差额、张数。</div>
                </div>
                <div className="step">
                  <span className="step-num">3</span>
                  <div>
                    选择满意的方案点击「采用并打印」：所选发票立即标记为「已报销」，并生成「报销单封面 + 发票 A4 双联」打印件。
                  </div>
                </div>
                <div className="step">
                  <span className="step-num">4</span>
                  <div>需要留档可在「报销记录」中重新打印或导出合并 PDF；撤销报销后，发票恢复为未报销。</div>
                </div>
              </div>
            </div>
          ) : null}

          {generating ? (
            <div className="card">
              <div className="empty">
                <div className="spinner" style={{ margin: '0 auto 12px' }} />
                <p style={{ marginBottom: 0 }}>正在可用发票中搜索最接近的方案…</p>
              </div>
            </div>
          ) : null}

          {shownResult ? (
            <>
              <div className="result-head">
                <div>
                  <div className="result-title">
                    目标 {formatYuan(shownResult.targetCents)} · 找到 {shownResult.result.plans.length} 个方案
                  </div>
                  <div className="result-meta">
                    年度 {shownResult.year} · 搜索 {shownResult.result.eligibleCount} 张可用发票 · 用时{' '}
                    {Math.max(1, Math.round(shownResult.result.elapsedMs))} ms
                    {shownResult.result.timedOut ? ' · 已达搜索时间上限，展示当前较优方案' : ''}
                  </div>
                </div>
              </div>
              {shownResult.result.plans.length === 0 ? (
                <div className="card empty">
                  <div className="empty-icon">
                    <Icon name="check" size={24} />
                  </div>
                  <h3>{shownResult.year} 年已无可用发票</h3>
                  <p>当前年度未报销的发票已全部采用完毕，可切换年度或前往「报销记录」查看。</p>
                  <button className="btn" type="button" onClick={() => navigate('#/history')}>
                    查看报销记录
                  </button>
                </div>
              ) : (
                <div className="plan-list" data-testid="plan-list">
                  {shownResult.result.plans.map((plan, idx) => {
                    const items = plan.invoiceIds
                      .map((id) => invoiceMap.get(id))
                      .filter((x): x is Invoice => Boolean(x))
                      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
                    const isRecommended = idx === 0;
                    const printKey = `print-${idx}`;
                    const adoptKey = `adopt-${idx}`;
                    return (
                      <div className={`plan-card${isRecommended ? ' recommended' : ''}`} key={plan.invoiceIds.join('|')} data-testid="plan-card">
                        <div className="plan-head">
                          <div className="plan-rank">
                            <span className="rank-num">{idx + 1}</span>
                            {isRecommended ? '推荐方案' : `备选方案 ${idx + 1}`}
                          </div>
                          <PlanDiffChip diffCents={plan.diffCents} />
                          <span className="muted" style={{ fontSize: 12.5 }}>
                            共 {plan.count} 张
                          </span>
                          <div className="plan-total">{formatYuan(plan.totalCents)}</div>
                        </div>
                        <div className="plan-body">
                          {items.map((inv) => (
                            <div className="plan-invoice-row" key={inv.id}>
                              <span className="cat-invoice-date">{inv.date || '日期待核对'}</span>
                              <CategoryChip category={categoryMap.get(inv.category)} />
                              <div className="plan-invoice-main">
                                <div className="name" title={inv.itemName}>
                                  {inv.itemName || '未识别项目'}
                                </div>
                                <span className="sub-line">{inv.seller || inv.invoiceType}</span>
                              </div>
                              <span className="cat-invoice-amount">{formatYuan(inv.amountCents)}</span>
                            </div>
                          ))}
                        </div>
                        <div className="plan-foot">
                          <button
                            className="btn btn-primary"
                            type="button"
                            disabled={!!adoptingKey || !!busy}
                            onClick={() => handleAdopt(plan, true, idx)}
                          >
                            {adoptingKey === printKey ? <span className="spinner sm" /> : <Icon name="printer" size={15} />}
                            {adoptingKey === printKey ? '正在生成打印件…' : '采用并打印'}
                          </button>
                          <button
                            className="btn"
                            type="button"
                            disabled={!!adoptingKey || !!busy}
                            onClick={() => handleAdopt(plan, false, idx)}
                          >
                            {adoptingKey === adoptKey ? <span className="spinner sm" /> : <Icon name="check" size={15} />}
                            {adoptingKey === adoptKey ? '处理中…' : '仅采用方案'}
                          </button>
                          <span className="hint">采用后所选发票标记为「已报销」，并生成批次号</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
