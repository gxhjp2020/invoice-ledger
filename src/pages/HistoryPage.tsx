import { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { formatYuan } from '../lib/money';
import { formatDateTime } from '../lib/format';
import { diffLabel } from '../lib/printDoc';
import { useRecordActions } from '../state/useRecordActions';
import type { Reimbursement } from '../types';

const COLLAPSE_LIMIT = 5;

export function HistoryPage({ navigate }: { navigate: (hash: string) => void }) {
  const { reimbursements, invoices } = useApp();
  const { busy, printRecord, exportRecord, undoRecord } = useRecordActions();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const invoiceIds = useMemo(() => new Set(invoices.map((i) => i.id)), [invoices]);

  const handleUndo = async (record: Reimbursement) => {
    await undoRecord(record);
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">报销记录</h1>
          <p className="page-sub">
            每次采用方案都会生成一个报销批次；已报销的发票被锁定，撤销后恢复为「未报销」并可重新参与匹配
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" type="button" onClick={() => navigate('#/reimburse')}>
            <Icon name="wallet" size={16} /> 新建报销方案
          </button>
        </div>
      </div>

      {reimbursements.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon">
            <Icon name="clock" size={24} />
          </div>
          <h3>还没有报销记录</h3>
          <p>前往「报销方案」输入需要报销的金额，采用一个方案后这里会生成报销批次，可随时重新打印或导出。</p>
          <button className="btn btn-primary" type="button" onClick={() => navigate('#/reimburse')}>
            <Icon name="sparkles" size={15} /> 去生成报销方案
          </button>
        </div>
      ) : (
        <div className="history-list">
          {reimbursements.map((rec) => {
            const isExpanded = Boolean(expanded[rec.id]);
            const rows = isExpanded ? rec.items : rec.items.slice(0, COLLAPSE_LIMIT);
            const missing = rec.invoiceIds.filter((id) => !invoiceIds.has(id)).length;
            const isBusy = busy !== null && busy.endsWith(`-${rec.id}`);
            return (
              <section className="history-card" key={rec.id} data-testid="history-card" data-batch={rec.batchNo}>
                <div className="history-head">
                  <div>
                    <div className="history-batch">
                      {rec.batchNo}
                      <span className="badge badge-teal" style={{ marginLeft: 8, verticalAlign: 'middle', fontFamily: 'var(--font)' }}>
                        {rec.year} 年
                      </span>
                    </div>
                    <div className="history-meta">
                      创建于 {formatDateTime(rec.createdAt)} · {rec.items.length} 张发票 · {diffLabel(rec.diffCents)}
                    </div>
                  </div>
                  <div className="history-stats">
                    <div className="history-stat">
                      <label>报销目标</label>
                      <b>{formatYuan(rec.targetCents)}</b>
                    </div>
                    <div className="history-stat">
                      <label>发票合计</label>
                      <b>{formatYuan(rec.totalCents)}</b>
                    </div>
                    <div className="history-stat">
                      <label>差额</label>
                      <b style={{ color: rec.diffCents === 0 ? 'var(--success)' : 'var(--warning)' }}>
                        {rec.diffCents === 0 ? '¥0.00' : `${rec.diffCents > 0 ? '+' : '-'}${formatYuan(Math.abs(rec.diffCents))}`}
                      </b>
                    </div>
                  </div>
                </div>
                <div className="history-body table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th style={{ paddingLeft: 20 }}>开票日期</th>
                        <th>品类</th>
                        <th>内容名称 / 销售方</th>
                        <th>发票号码</th>
                        <th className="num" style={{ paddingRight: 20 }}>
                          金额
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((it) => (
                        <tr key={it.id}>
                          <td className="nowrap" style={{ paddingLeft: 20, fontSize: 13 }}>
                            {it.date || '—'}
                          </td>
                          <td>
                            <span className="badge badge-slate">{it.categoryName}</span>
                          </td>
                          <td>
                            <div className="cell-item" style={{ maxWidth: 380 }}>
                              <span className="name ellipsis">{it.itemName || '未识别项目'}</span>
                              <span className="sub">{it.seller || '—'}</span>
                            </div>
                          </td>
                          <td className="mono nowrap">{it.invoiceNumber || '—'}</td>
                          <td className="num amount" style={{ paddingRight: 20 }}>
                            {formatYuan(it.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rec.items.length > COLLAPSE_LIMIT ? (
                  <div style={{ padding: '8px 20px', borderTop: '1px solid var(--border)' }}>
                    <button
                      className="link-btn"
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [rec.id]: !isExpanded }))}
                    >
                      {isExpanded ? '收起明细' : `展开全部 ${rec.items.length} 张发票`}
                    </button>
                  </div>
                ) : null}
                <div className="history-foot">
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    disabled={isBusy || missing > 0}
                    title={missing > 0 ? '部分发票已不在发票库中，无法打印' : '生成报销单封面 + 发票 A4 双联打印件'}
                    onClick={() => printRecord(rec)}
                  >
                    {busy === `print-${rec.id}` ? <span className="spinner sm" /> : <Icon name="printer" size={14} />}
                    重新打印
                  </button>
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled={isBusy || missing > 0}
                    onClick={() => exportRecord(rec)}
                  >
                    {busy === `export-${rec.id}` ? <span className="spinner sm" /> : <Icon name="download" size={14} />}
                    导出合并 PDF
                  </button>
                  <button className="btn btn-sm btn-danger" type="button" disabled={isBusy} onClick={() => handleUndo(rec)}>
                    {busy === `undo-${rec.id}` ? <span className="spinner sm" /> : <Icon name="undo" size={14} />}
                    撤销报销
                  </button>
                  <span className="hint">
                    {missing > 0 ? `有 ${missing} 张发票已不在发票库中` : '打印件 = 报销单封面 + 每页 2 张发票的 A4 双联'}
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
