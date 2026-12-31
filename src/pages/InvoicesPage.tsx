import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { StatusBadge } from '../components/CategoryChip';
import { PdfPreviewModal } from '../components/PdfPreviewModal';
import { InvoiceEditModal } from '../components/InvoiceEditModal';
import { formatYuan } from '../lib/money';
import { availableYears, calcTotals, invoiceYear, sortInvoices } from '../lib/stats';
import { currentYear } from '../lib/format';
import { toast } from '../state/toast';
import type { Invoice } from '../types';

interface UploadState {
  done: number;
  total: number;
  name: string;
}

interface ImportSummary {
  added: number;
  duplicates: number;
  failed: { name: string; reason: string }[];
  needsReview: number;
}

export function InvoicesPage() {
  const { invoices, categories, categoryMap, reimbursements, importFiles, updateInvoice, deleteInvoice, deleteInvoices } = useApp();
  const yearNow = currentYear();
  const years = useMemo(() => availableYears(invoices, yearNow), [invoices, yearNow]);

  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<UploadState | null>(null);
  const [drag, setDrag] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [editing, setEditing] = useState<Invoice | null>(null);
  // 勾选的发票 id（仅未报销发票可勾选，已报销发票处于锁定状态不可删除）
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);

  // 发票被删除 / 撤销后，清理已不存在的勾选项
  useEffect(() => {
    setSelected((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (invoices.some((i) => i.id === id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [invoices]);

  // 从总览「上传发票」跳转过来时自动打开文件选择框
  useEffect(() => {
    if (window.location.hash.includes('upload=1')) {
      window.history.replaceState(null, '', '#/invoices');
      const t = setTimeout(() => inputRef.current?.click(), 180);
      return () => clearTimeout(t);
    }
  }, []);

  const handleFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList) return;
      const all = Array.from(fileList);
      const files = all.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
      if (files.length === 0) {
        toast.error('请选择 PDF 格式的电子发票文件（支持一次选择多个）');
        return;
      }
      const ignored = all.length - files.length;
      setSummary(null);
      setUploading({ done: 0, total: files.length, name: files[0].name });
      try {
        const result = await importFiles(files, (done, total, name) => {
          setUploading({ done, total, name });
        });
        setSummary({
          added: result.added.length,
          duplicates: result.duplicates.length,
          failed: result.failed,
          needsReview: result.needsReview,
        });
        const parts: string[] = [];
        if (result.added.length) parts.push(`成功导入 ${result.added.length} 张`);
        if (result.duplicates.length) parts.push(`跳过重复 ${result.duplicates.length} 张`);
        if (result.failed.length) parts.push(`失败 ${result.failed.length} 张`);
        if (ignored > 0) parts.push(`忽略非 PDF ${ignored} 个`);
        const msg = parts.join('，') || '未导入任何发票';
        if (result.added.length > 0) {
          toast.success(msg + (result.needsReview > 0 ? `；其中 ${result.needsReview} 张有识别警告，请核对` : ''));
        } else if (result.failed.length > 0) {
          toast.error(msg);
        } else {
          toast.info(msg);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '导入失败');
      } finally {
        setUploading(null);
        if (inputRef.current) inputRef.current.value = '';
      }
    },
    [importFiles],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortInvoices(invoices).filter((inv) => {
      if (yearFilter !== 'all' && invoiceYear(inv) !== yearFilter) return false;
      if (catFilter !== 'all' && inv.category !== catFilter) return false;
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (q) {
        const hay = `${inv.itemName} ${inv.seller} ${inv.invoiceNumber} ${inv.fileName} ${inv.invoiceType} ${inv.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, query, yearFilter, catFilter, statusFilter]);

  const visibleTotals = useMemo(() => calcTotals(visible), [visible]);
  const hasFilter = query.trim() !== '' || yearFilter !== 'all' || catFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setQuery('');
    setYearFilter('all');
    setCatFilter('all');
    setStatusFilter('all');
  };

  const handleCategoryChange = async (inv: Invoice, categoryId: string) => {
    if (categoryId === inv.category) return;
    try {
      await updateInvoice(inv.id, { category: categoryId });
      toast.success(`「${inv.itemName || inv.fileName}」已归入「${categoryMap.get(categoryId)?.name ?? '未知'}」`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '修改分类失败');
    }
  };

  const handleDelete = async (inv: Invoice) => {
    const ok = window.confirm(
      `确定删除这张发票吗？\n\n${inv.itemName || '未识别项目'} · ${formatYuan(inv.amountCents)}\n${inv.fileName}\n\n删除后不可恢复。`,
    );
    if (!ok) return;
    try {
      await deleteInvoice(inv.id);
      setSelected((prev) => {
        if (!prev.has(inv.id)) return prev;
        const next = new Set(prev);
        next.delete(inv.id);
        return next;
      });
      toast.success('发票已删除');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败');
    }
  };

  // ---------- 多选与批量删除 ----------
  const invoiceMap = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  /** 当前筛选结果中可删除（未报销）的发票 */
  const deletableVisible = useMemo(() => visible.filter((i) => i.status !== 'reimbursed'), [visible]);
  const selectedList = useMemo(
    () => Array.from(selected).map((id) => invoiceMap.get(id)).filter((i): i is Invoice => !!i),
    [selected, invoiceMap],
  );
  const selectedVisibleCount = deletableVisible.filter((i) => selected.has(i.id)).length;
  const allVisibleSelected = deletableVisible.length > 0 && selectedVisibleCount === deletableVisible.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;
  const selectedTotalCents = selectedList.reduce((s, i) => s + i.amountCents, 0);
  const hiddenSelectedCount = selectedList.length - selectedVisibleCount;

  const toggleOne = (inv: Invoice) => {
    if (inv.status === 'reimbursed') return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(inv.id)) next.delete(inv.id);
      else next.add(inv.id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        for (const i of deletableVisible) next.delete(i.id);
        return next;
      }
      return new Set([...prev, ...deletableVisible.map((i) => i.id)]);
    });
  };

  const handleBatchDelete = async () => {
    const count = selectedList.length;
    if (count === 0) return;
    const preview = selectedList
      .slice(0, 3)
      .map((i) => `${i.itemName || '未识别项目'} · ${formatYuan(i.amountCents)}`)
      .join('\n');
    const ok = window.confirm(
      `确定删除所选的 ${count} 张发票吗？\n\n合计 ${formatYuan(selectedTotalCents)}\n${preview}${count > 3 ? `\n… 等 ${count} 张` : ''}\n\n删除后不可恢复。`,
    );
    if (!ok) return;
    setBatchDeleting(true);
    try {
      const removed = await deleteInvoices(selectedList.map((i) => i.id));
      setSelected(new Set());
      toast.success(`已删除 ${removed} 张发票，合计 ${formatYuan(selectedTotalCents)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '批量删除失败');
    } finally {
      setBatchDeleting(false);
    }
  };

  const progressPct = uploading && uploading.total > 0 ? Math.round((uploading.done / uploading.total) * 100) : 0;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">发票库</h1>
          <p className="page-sub">
            上传 PDF 发票后自动识别金额、日期、项目与销售方，并按关键词自动归类 · 共 {invoices.length} 张，合计{' '}
            {formatYuan(calcTotals(invoices).totalCents)}
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" type="button" onClick={() => inputRef.current?.click()} disabled={!!uploading}>
            {uploading ? <span className="spinner sm" /> : <Icon name="upload" size={16} />}
            {uploading ? '正在识别…' : '上传发票 PDF'}
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div
        className={`dropzone${drag ? ' drag' : ''}`}
        onClick={() => !uploading && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!uploading) handleFiles(e.dataTransfer.files);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <div className="dropzone-icon">
          <Icon name="upload" size={22} />
        </div>
        <div>
          <div className="dropzone-title">把 PDF 发票拖到这里，或点击选择文件</div>
          <div className="dropzone-desc">
            支持增值税专票 / 普票、全电发票、铁路电子客票等含文字层的 PDF；可一次多选，重复发票自动跳过
          </div>
        </div>
        {uploading ? (
          <div className="dropzone-progress">
            正在识别 {Math.min(uploading.done + 1, uploading.total)} / {uploading.total} · {uploading.name}
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        ) : null}
      </div>

      {summary ? (
        <div className={`upload-result${summary.added === 0 && summary.failed.length > 0 ? ' error' : ''}`}>
          <Icon name="info" size={16} />
          <div className="grow">
            本次导入：成功 <b>{summary.added}</b> 张
            {summary.duplicates > 0 ? ` · 跳过重复 ${summary.duplicates} 张` : ''}
            {summary.needsReview > 0 ? ` · 待核对 ${summary.needsReview} 张（带「待核对」标记）` : ''}
            {summary.failed.length > 0 ? (
              <>
                {' '}
                · 失败 {summary.failed.length} 张：
                {summary.failed
                  .slice(0, 3)
                  .map((f) => `${f.name}（${f.reason}）`)
                  .join('；')}
                {summary.failed.length > 3 ? ' 等' : ''}
              </>
            ) : null}
          </div>
          <button className="icon-btn" type="button" aria-label="关闭导入结果" onClick={() => setSummary(null)}>
            <Icon name="x" size={15} />
          </button>
        </div>
      ) : null}

      <div className="card">
        <div className="filter-bar">
          <div className="search-box">
            <Icon name="search" size={15} />
            <input
              className="input"
              placeholder="搜索内容名称、销售方、发票号码…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索发票"
            />
          </div>
          <select className="select" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="按年度筛选">
            <option value="all">全部年度</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y} 年
              </option>
            ))}
          </select>
          <select className="select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="按品类筛选">
            <option value="all">全部品类</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="按状态筛选">
            <option value="all">全部状态</option>
            <option value="unused">未报销</option>
            <option value="reimbursed">已报销</option>
          </select>
          {hasFilter ? (
            <button className="btn btn-ghost btn-sm" type="button" onClick={clearFilters}>
              <Icon name="x" size={13} /> 清除筛选
            </button>
          ) : null}
          <div className="filter-spacer" />
          <div className="filter-summary">
            筛选结果 <b>{visible.length}</b> 张 · 合计 <b>{formatYuan(visibleTotals.totalCents)}</b>
            {visibleTotals.reimbursedCount > 0 ? (
              <>
                {' '}
                · 已报销 <b>{formatYuan(visibleTotals.reimbursedCents)}</b>
              </>
            ) : null}
          </div>
        </div>

        {selectedList.length > 0 ? (
          <div className="bulk-bar" data-testid="bulk-bar">
            <Icon name="check" size={16} />
            <span>
              已选 <b>{selectedList.length}</b> 张 · 合计 <b>{formatYuan(selectedTotalCents)}</b>
              {hiddenSelectedCount > 0 ? <span className="bulk-hint">（其中 {hiddenSelectedCount} 张不在当前筛选结果内）</span> : null}
            </span>
            <div className="filter-spacer" />
            <button className="btn btn-ghost btn-sm" type="button" disabled={batchDeleting} onClick={() => setSelected(new Set())}>
              取消选择
            </button>
            <button className="btn btn-danger btn-sm" type="button" disabled={batchDeleting} onClick={handleBatchDelete}>
              {batchDeleting ? <span className="spinner sm" /> : <Icon name="trash" size={14} />}
              删除所选（{selectedList.length}）
            </button>
          </div>
        ) : null}

        {invoices.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="file" size={24} />
            </div>
            <h3>还没有发票</h3>
            <p>点击上方区域或「上传发票 PDF」按钮，选择电子发票文件开始识别。</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="search" size={24} />
            </div>
            <h3>没有符合条件的发票</h3>
            <p>试试调整筛选条件或搜索关键词。</p>
            <button className="btn" type="button" onClick={clearFilters}>
              清除筛选
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="sel-col">
                    <input
                      type="checkbox"
                      className="row-check"
                      checked={allVisibleSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = someVisibleSelected;
                      }}
                      disabled={deletableVisible.length === 0}
                      onChange={toggleAllVisible}
                      title={
                        deletableVisible.length === 0
                          ? '当前没有可删除的发票'
                          : allVisibleSelected
                            ? '取消全选'
                            : '全选当前筛选结果中的未报销发票'
                      }
                      aria-label="全选当前列表中的未报销发票"
                      data-testid="select-all"
                    />
                  </th>
                  <th>开票日期</th>
                  <th>内容名称 / 销售方</th>
                  <th>发票号码</th>
                  <th>品类（可调整）</th>
                  <th className="num">金额</th>
                  <th>状态</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((inv) => {
                  const cat = categoryMap.get(inv.category);
                  const record = inv.reimbursementId ? reimbursements.find((r) => r.id === inv.reimbursementId) : undefined;
                  const locked = inv.status === 'reimbursed';
                  const warningsTitle = inv.warnings.join('；');
                  return (
                    <tr
                      key={inv.id}
                      data-invoice-number={inv.invoiceNumber}
                      data-status={inv.status}
                      className={selected.has(inv.id) ? 'is-selected' : undefined}
                    >
                      <td className="sel-col">
                        <input
                          type="checkbox"
                          className="row-check"
                          checked={selected.has(inv.id)}
                          disabled={locked}
                          onChange={() => toggleOne(inv)}
                          title={locked ? '已报销发票不可删除，请先撤销报销' : '选择这张发票'}
                          aria-label={`选择发票 ${inv.itemName || inv.fileName}`}
                        />
                      </td>
                      <td className="nowrap">
                        <span style={{ fontSize: 13 }}>{inv.date || <span className="muted">—</span>}</span>
                        {inv.warnings.length > 0 ? (
                          <span className="sub-line">
                            <span className="warn-dot" title={warningsTitle}>
                              <Icon name="alert" size={12} /> 待核对
                            </span>
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className="cell-item">
                          <span className="name ellipsis" title={inv.itemName || inv.fileName}>
                            {inv.itemName || '未识别项目'}
                          </span>
                          <span className="sub" title={`${inv.seller || '未识别销售方'} · ${inv.invoiceType} · ${inv.fileName}`}>
                            {inv.seller || '未识别销售方'} · {inv.invoiceType}
                          </span>
                        </div>
                      </td>
                      <td className="nowrap mono">{inv.invoiceNumber || <span className="muted">—</span>}</td>
                      <td>
                        <span className="cat-select-wrap" style={{ ['--chip-bg' as string]: `${cat?.color ?? '#94a3b8'}1f` }}>
                          <span className="cat-dot" style={{ background: cat?.color ?? '#94a3b8' }} />
                          <select
                            className="cat-select"
                            value={inv.category}
                            disabled={locked}
                            title={locked ? '已报销发票已锁定，请先撤销对应报销记录' : '修改品类'}
                            aria-label="品类"
                            onChange={(e) => handleCategoryChange(inv, e.target.value)}
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </span>
                      </td>
                      <td className="num amount">{formatYuan(inv.amountCents)}</td>
                      <td>
                        <span title={record ? `报销批次 ${record.batchNo}` : undefined}>
                          <StatusBadge status={inv.status} />
                        </span>
                        {record ? <span className="sub-line mono">{record.batchNo}</span> : null}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" type="button" title="预览发票" aria-label="预览发票" onClick={() => setPreview(inv)}>
                            <Icon name="eye" size={17} />
                          </button>
                          <button
                            className="icon-btn"
                            type="button"
                            title={locked ? '已报销发票已锁定，如需修改请先撤销报销' : '编辑 / 核对'}
                            aria-label="编辑发票"
                            disabled={locked}
                            onClick={() => setEditing(inv)}
                          >
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            className="icon-btn danger"
                            type="button"
                            title={locked ? '已报销发票不可删除，请先撤销报销' : '删除发票'}
                            aria-label="删除发票"
                            disabled={locked}
                            onClick={() => handleDelete(inv)}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {preview ? <PdfPreviewModal invoice={preview} onClose={() => setPreview(null)} /> : null}
      {editing ? <InvoiceEditModal invoice={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
