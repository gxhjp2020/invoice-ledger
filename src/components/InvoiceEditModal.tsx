import { useState } from 'react';
import type { Invoice } from '../types';
import { useApp, type InvoicePatch } from '../state/AppContext';
import { toast } from '../state/toast';
import { centsToInput, formatYuan, parseAmountToCents } from '../lib/money';
import { Modal } from './Modal';
import { Icon } from './Icon';

export function InvoiceEditModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { updateInvoice, reclassifyInvoice, categories } = useApp();
  const [date, setDate] = useState(invoice.date);
  const [amount, setAmount] = useState(invoice.amountCents ? centsToInput(invoice.amountCents) : '');
  const [itemName, setItemName] = useState(invoice.itemName);
  const [seller, setSeller] = useState(invoice.seller);
  const [invoiceNumber, setInvoiceNumber] = useState(invoice.invoiceNumber);
  const [category, setCategory] = useState(invoice.category);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setError(null);
    const cents = parseAmountToCents(amount);
    if (cents === null) {
      setError('请输入有效的金额，例如 123.45');
      return;
    }
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('开票日期格式应为 YYYY-MM-DD，可留空');
      return;
    }
    if (date) {
      const [y, m, d] = date.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
        setError('开票日期不是有效日期');
        return;
      }
    }
    setSaving(true);
    try {
      const patch: InvoicePatch = {
        date,
        amountCents: cents,
        itemName: itemName.trim(),
        seller: seller.trim(),
        invoiceNumber: invoiceNumber.trim(),
      };
      if (category !== invoice.category) patch.category = category;
      await updateInvoice(invoice.id, patch);
      toast.success('发票信息已更新');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
      setSaving(false);
    }
  };

  const handleReclassify = async () => {
    setSaving(true);
    try {
      await reclassifyInvoice(invoice.id);
      toast.success('已按当前关键词规则重新自动归类');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
      setSaving(false);
    }
  };

  return (
    <Modal
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Icon name="edit" size={17} />
          编辑 / 核对发票信息
        </span>
      }
      onClose={onClose}
      width={620}
      footer={
        <>
          {error ? <div className="foot-note" style={{ color: 'var(--danger)', fontWeight: 600 }}>{error}</div> : null}
          {invoice.categoryManual ? (
            <button className="btn btn-ghost" type="button" disabled={saving} onClick={handleReclassify}>
              <Icon name="refresh" size={15} /> 恢复自动分类
            </button>
          ) : null}
          <button className="btn" type="button" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving}>
            {saving ? '保存中…' : '保存修改'}
          </button>
        </>
      }
    >
      <div className="edit-form">
        <div className="field">
          <label className="field-label" htmlFor="edit-date">
            开票日期
          </label>
          <input id="edit-date" className="input" value={date} placeholder="YYYY-MM-DD" onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-amount">
            价税合计（元）
            <span className="muted" style={{ fontWeight: 400 }}>
              {invoice.amountCents ? `当前 ${formatYuan(invoice.amountCents)}` : '未识别'}
            </span>
          </label>
          <input
            id="edit-amount"
            className="input"
            inputMode="decimal"
            value={amount}
            placeholder="例如 123.45"
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="field span-2">
          <label className="field-label" htmlFor="edit-item">
            内容名称 / 项目
          </label>
          <input id="edit-item" className="input" value={itemName} placeholder="例如 95号车用汽油" onChange={(e) => setItemName(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-seller">
            销售方名称
          </label>
          <input id="edit-seller" className="input" value={seller} placeholder="销售方 / 开票单位" onChange={(e) => setSeller(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-number">
            发票号码
          </label>
          <input id="edit-number" className="input" value={invoiceNumber} placeholder="发票号码" onChange={(e) => setInvoiceNumber(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-cat">
            品类
            <span className="muted" style={{ fontWeight: 400 }}>
              {invoice.categoryManual ? '手动指定' : '自动归类'}
            </span>
          </label>
          <select id="edit-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span className="field-label">票种 / 识别信息</span>
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.7, paddingTop: 6 }}>
            {invoice.invoiceType}
            <span className="muted"> · {invoice.pageCount} 页 · 文本 {invoice.rawText.length} 字</span>
          </div>
        </div>
      </div>
      {invoice.warnings.length > 0 ? (
        <div className="upload-result" style={{ marginTop: 14, marginBottom: 0 }}>
          <Icon name="alert" size={16} />
          <div className="grow">识别警告：{invoice.warnings.join('；')}。请核对后保存。</div>
        </div>
      ) : null}
      {invoice.rawText ? (
        <details className="raw-details">
          <summary>查看识别出的原始文本（用于排查识别偏差）</summary>
          <pre>{invoice.rawText}</pre>
        </details>
      ) : null}
    </Modal>
  );
}
