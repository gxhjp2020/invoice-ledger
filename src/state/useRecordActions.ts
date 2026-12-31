/** 报销记录的通用操作：重新打印、导出合并 PDF、撤销报销 */
import { useCallback, useState } from 'react';
import type { Reimbursement } from '../types';
import { exportReimbursementPdf, preopenPrintWindow, printReimbursement } from '../lib/printService';
import { useApp } from './AppContext';
import { toast } from './toast';

export function useRecordActions() {
  const { invoices, undoReimbursement } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const printRecord = useCallback(
    async (record: Reimbursement): Promise<void> => {
      // 在用户点击事件中同步预开窗口，避免异步渲染后被浏览器拦截
      const win = preopenPrintWindow();
      setBusy(`print-${record.id}`);
      try {
        await printReimbursement(record, invoices, win);
        toast.info('已生成打印文档，请在打印窗口中选择 A4 纵向打印');
      } catch (e) {
        if (win && !win.closed) win.close();
        toast.error(e instanceof Error ? e.message : '打印失败');
      } finally {
        setBusy(null);
      }
    },
    [invoices],
  );

  const exportRecord = useCallback(
    async (record: Reimbursement): Promise<void> => {
      setBusy(`export-${record.id}`);
      try {
        const r = await exportReimbursementPdf(record, invoices);
        if (r.failedIndexes.length > 0) {
          toast.error(`已导出，但有 ${r.failedIndexes.length} 张发票 PDF 无法解析，未能合并`);
        } else {
          toast.success(`已导出合并 PDF：报销单封面 + ${r.sheetCount} 页 A4 双联（共 ${r.pageCount} 张发票）`);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '导出失败');
      } finally {
        setBusy(null);
      }
    },
    [invoices],
  );

  const undoRecord = useCallback(
    async (record: Reimbursement): Promise<boolean> => {
      const ok = window.confirm(
        `撤销报销批次 ${record.batchNo}？\n\n${record.items.length} 张发票将恢复为「未报销」，可重新参与方案匹配；该报销记录会被删除。`,
      );
      if (!ok) return false;
      setBusy(`undo-${record.id}`);
      try {
        await undoReimbursement(record.id);
        toast.success(`已撤销批次 ${record.batchNo}，${record.items.length} 张发票恢复为未报销`);
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '撤销失败');
        return false;
      } finally {
        setBusy(null);
      }
    },
    [undoReimbursement],
  );

  return { busy, printRecord, exportRecord, undoRecord };
}
