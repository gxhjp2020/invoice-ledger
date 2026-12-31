import { useEffect, useState } from 'react';
import type { Invoice } from '../types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { renderPdfPages, type RenderedPage } from '../lib/pdfRender';
import { formatBytes, formatDateTime } from '../lib/format';

export function PdfPreviewModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const [pages, setPages] = useState<RenderedPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setPages([]);
    setIdx(0);
    (async () => {
      try {
        const buf = await invoice.pdf.arrayBuffer();
        const rendered = await renderPdfPages(buf, { targetWidth: 1100, format: 'image/jpeg', quality: 0.9 });
        if (alive) setPages(rendered);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '预览失败');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [invoice]);

  const current = pages[idx];

  return (
    <Modal
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Icon name="eye" size={17} />
          发票预览 · {invoice.fileName}
        </span>
      }
      onClose={onClose}
      width={900}
      bodyClassName="no-pad"
      footer={
        <>
          <div className="foot-note">
            {invoice.invoiceType} · {invoice.date || '日期未识别'} · {invoice.seller || '销售方未识别'} ·{' '}
            {formatBytes(invoice.fileSize)} · 导入于 {formatDateTime(invoice.addedAt)}
          </div>
          <button className="btn" type="button" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="preview-wrap">
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 40 }}>
            <div className="spinner" />
            <span className="muted" style={{ fontSize: 13 }}>
              正在渲染发票页面…
            </span>
          </div>
        ) : error ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="alert" size={24} />
            </div>
            <h3>无法预览该 PDF</h3>
            <p>{error}</p>
          </div>
        ) : current ? (
          <>
            <img src={current.dataUrl} alt={`发票第 ${idx + 1} 页`} style={{ maxHeight: '68vh', width: 'auto' }} />
            <div className="preview-pager">
              <button
                className="btn btn-sm"
                type="button"
                disabled={idx === 0}
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
              >
                <Icon name="chevronLeft" size={14} /> 上一页
              </button>
              <span>
                第 {idx + 1} / {pages.length} 页
              </span>
              <button
                className="btn btn-sm"
                type="button"
                disabled={idx >= pages.length - 1}
                onClick={() => setIdx((i) => Math.min(pages.length - 1, i + 1))}
              >
                下一页 <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </>
        ) : (
          <div className="empty">暂无页面</div>
        )}
      </div>
    </Modal>
  );
}
