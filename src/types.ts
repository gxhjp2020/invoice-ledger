/** 全局数据类型定义 */

export interface CategoryDef {
  /** 稳定标识，发票通过 id 引用分类 */
  id: string;
  name: string;
  color: string;
  keywords: string[];
  /** 内置分类不可删除（关键词可编辑） */
  builtin?: boolean;
}

export type InvoiceStatus = 'unused' | 'reimbursed';

export interface Invoice {
  id: string;
  fileName: string;
  fileSize: number;
  /** 原始 PDF 文件，保存在浏览器 IndexedDB 中，不会上传 */
  pdf: Blob;
  pageCount: number;
  addedAt: number;

  invoiceNumber: string;
  invoiceCode: string;
  invoiceType: string;
  /** YYYY-MM-DD，未识别时为空字符串 */
  date: string;
  /** 价税合计（分），未识别时为 0 */
  amountCents: number;
  seller: string;
  buyer: string;
  /** 自动提取的项目/货物名称，多个以顿号分隔 */
  itemName: string;
  /** 税收分类简称（*前缀*），辅助归类 */
  itemCategoryHint: string;

  category: string;
  categoryManual: boolean;

  status: InvoiceStatus;
  reimbursementId: string | null;

  warnings: string[];
  /** 识别出的纯文本（截断保存），便于排查与手动核对 */
  rawText: string;
}

/** 报销单中的发票快照：即使发票之后被修改/删除也能还原报销单内容 */
export interface InvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  date: string;
  category: string;
  categoryName: string;
  itemName: string;
  seller: string;
  amountCents: number;
}

export interface Reimbursement {
  id: string;
  batchNo: string;
  createdAt: number;
  year: number;
  targetCents: number;
  totalCents: number;
  /** total - target，正数表示超出，负数表示不足 */
  diffCents: number;
  invoiceIds: string[];
  items: InvoiceSnapshot[];
  note: string;
}

export interface Settings {
  categories: CategoryDef[];
}

export interface BackupFile {
  app: 'invoice-ledger';
  version: 1;
  exportedAt: string;
  settings: Settings;
  reimbursements: Reimbursement[];
  invoices: (Omit<Invoice, 'pdf'> & { pdfBase64: string })[];
}
