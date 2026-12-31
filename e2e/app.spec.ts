import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { findReimbursementPlans } from '../src/lib/reimburse';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SAMPLES_DIR = join(__dirname, '..', 'public', 'samples');
const SHOTS_DIR = join(__dirname, '..', 'docs', 'screenshots');

interface SampleMeta {
  file: string;
  invoiceNumber: string;
  date: string;
  year: number;
  amountCents: number;
  categoryId: string;
  categoryName: string;
  itemName: string;
  seller: string;
  buyer: string;
}

const manifest = JSON.parse(readFileSync(join(SAMPLES_DIR, 'manifest.json'), 'utf8')) as {
  files: string[];
  invoices: SampleMeta[];
};

const fmt = (cents: number): string =>
  (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const yuan = (cents: number): string => `¥${fmt(cents)}`;

const y2026 = manifest.invoices.filter((m) => m.year === 2026);
const total2026 = y2026.reduce((s, m) => s + m.amountCents, 0);
const totalAll = manifest.invoices.reduce((s, m) => s + m.amountCents, 0);

test.beforeAll(() => {
  mkdirSync(SHOTS_DIR, { recursive: true });
});

async function shoot(page: Page, name: string): Promise<void> {
  // 关掉残留提示条再截图，保证文档配图干净
  await page.evaluate(() => {
    document.querySelectorAll<HTMLButtonElement>('.toast .toast-x').forEach((b) => b.click());
  });
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 2000 }).catch(() => undefined);
  await page.waitForTimeout(120);
  await page.screenshot({ path: join(SHOTS_DIR, name) });
}

async function stubPrint(page: Page): Promise<void> {
  // 打印文档加载后会自动调用 window.print()；无头测试里替换为标记函数，避免真实弹出打印对话框
  await page.addInitScript(() => {
    (window as unknown as { __printCalled?: boolean }).__printCalled = false;
    window.print = () => {
      (window as unknown as { __printCalled?: boolean }).__printCalled = true;
    };
  });
}

test('完整流程：上传识别 → 分类统计 → 报销匹配 → 采用并打印 → 记录 / 导出 → 撤销 → 持久化', async ({
  page,
}) => {
  await stubPrint(page);
  const yearNow = new Date().getFullYear();

  // ---------- 1. 空状态 ----------
  await page.goto('/');
  await expect(page.locator('h1.page-title')).toHaveText('总览');
  await expect(page.getByText('还没有发票，先从第一张 PDF 开始')).toBeVisible();

  // ---------- 2. 上传全部 16 张样例发票 ----------
  await page.locator('button[data-route="invoices"]').click();
  await expect(page.locator('h1.page-title')).toHaveText('发票库');
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles(manifest.files.map((f) => join(SAMPLES_DIR, f)));
  await expect(page.locator('.toast.success').last()).toContainText('成功导入 16 张', { timeout: 40_000 });
  await expect(page.locator('.upload-result')).toContainText('成功 16 张');
  await expect(page.locator('.upload-result')).not.toContainText('失败');

  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(16);
  const filterSummary = page.locator('.filter-summary');
  await expect(filterSummary).toContainText('筛选结果 16 张');
  await expect(filterSummary).toContainText(`合计 ${yuan(totalAll)}`);

  // 逐张校验识别结果与自动归类
  for (const m of manifest.invoices) {
    const row = page.locator(`tr[data-invoice-number="${m.invoiceNumber}"]`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(m.date);
    await expect(row).toContainText(yuan(m.amountCents));
    await expect(row).toContainText(m.itemName);
    await expect(row).toContainText(m.seller);
    await expect(row.locator('select.cat-select')).toHaveValue(m.categoryId);
    await expect(row).toContainText('未报销');
    await expect(row).not.toContainText('待核对');
  }
  await shoot(page, 'invoices.png');

  // 重复上传应被跳过
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles(join(SAMPLES_DIR, manifest.files[0]));
  await expect(page.locator('.toast.info').last()).toContainText('跳过重复 1 张');
  await expect(rows).toHaveCount(16);

  // ---------- 3. 预览与编辑弹窗 ----------
  const firstRow = page.locator(`tr[data-invoice-number="${manifest.invoices[0].invoiceNumber}"]`);
  await firstRow.locator('button[aria-label="预览发票"]').click();
  await expect(page.locator('.modal')).toContainText('发票预览');
  await expect(page.locator('.modal img')).toBeVisible({ timeout: 20_000 });
  await page.locator('.modal .modal-head button[aria-label="关闭"]').click();
  await expect(page.locator('.modal')).toHaveCount(0);

  await firstRow.locator('button[aria-label="编辑发票"]').click();
  await expect(page.locator('#edit-date')).toHaveValue('2026-01-12');
  await expect(page.locator('#edit-amount')).toHaveValue('386.50');
  await expect(page.locator('#edit-item')).toHaveValue('92号车用汽油');
  await expect(page.locator('#edit-seller')).toHaveValue(manifest.invoices[0].seller);
  await page.locator('.modal').getByRole('button', { name: '取消' }).click();

  // 手动调整品类 → 筛选联动 → 还原
  await firstRow.locator('select.cat-select').selectOption('office');
  await expect(page.locator('.toast.success').last()).toContainText('已归入「办公」');
  await expect(firstRow.locator('select.cat-select')).toHaveValue('office');
  await page.locator('select[aria-label="按品类筛选"]').selectOption('office');
  await expect(rows).toHaveCount(2);
  await expect(filterSummary).toContainText('筛选结果 2 张');
  await page.locator('.filter-bar').getByRole('button', { name: /清除筛选/ }).click();
  await expect(rows).toHaveCount(16);
  await firstRow.locator('select.cat-select').selectOption('fuel');
  await expect(firstRow.locator('select.cat-select')).toHaveValue('fuel');

  // ---------- 4. 分类统计 ----------
  await page.locator('button[data-route="categories"]').click();
  await expect(page.locator('h1.page-title')).toHaveText('分类统计');
  if (yearNow !== 2026) await page.locator('#cat-year').selectOption('2026');

  await expect(page.locator('.mini-stat').nth(0)).toContainText(yuan(total2026));
  await expect(page.locator('.mini-stat').nth(0)).toContainText('共 14 张');
  await expect(page.locator('.mini-stat').nth(1)).toContainText(yuan(total2026));
  await expect(page.locator('.mini-stat').nth(2)).toContainText('¥0.00');

  const byCat = new Map<string, SampleMeta[]>();
  for (const m of y2026) {
    const list = byCat.get(m.categoryName) ?? [];
    list.push(m);
    byCat.set(m.categoryName, list);
  }
  for (const [name, list] of byCat) {
    const card = page.locator('.cat-card').filter({ has: page.locator('.cat-card-name', { hasText: name }) });
    await expect(card).toHaveCount(1);
    await expect(card.locator('.cat-card-count')).toHaveText(`${list.length} 张`);
    await expect(card.locator('.cat-card-total')).toHaveText(yuan(list.reduce((s, m) => s + m.amountCents, 0)));
    for (const m of list) {
      const itemRow = card.locator('.cat-invoice-row').filter({ hasText: m.itemName });
      await expect(itemRow).toHaveCount(1);
      await expect(itemRow).toContainText(m.date);
      await expect(itemRow).toContainText(yuan(m.amountCents));
    }
  }
  // 空分类也保留显示
  const otherCard = page.locator('.cat-card').filter({ has: page.locator('.cat-card-name', { hasText: '其他' }) });
  await expect(otherCard).toContainText('该分类下暂无发票');
  await shoot(page, 'categories.png');

  // 切换到全部年度：应包含 2025 年的 2 张
  await page.locator('#cat-year').selectOption('all');
  await expect(page.locator('.mini-stat').nth(0)).toContainText(yuan(totalAll));
  await expect(page.locator('.mini-stat').nth(0)).toContainText('共 16 张');
  const fuelCardAll = page.locator('.cat-card').filter({ has: page.locator('.cat-card-name', { hasText: '油费' }) });
  await expect(fuelCardAll.locator('.cat-card-count')).toHaveText('3 张');
  await expect(fuelCardAll.locator('.cat-card-total')).toHaveText('¥1,106.50');

  // ---------- 5. 报销方案 ----------
  await page.locator('button[data-route="reimburse"]').click();
  await expect(page.locator('h1.page-title')).toHaveText('报销方案');
  if (yearNow !== 2026) await page.locator('#re-year').selectOption('2026');

  const eligibleBox = page.locator('[data-testid="eligible-box"]');
  await expect(eligibleBox).toContainText('14 张');
  await expect(eligibleBox).toContainText(yuan(total2026));

  // 非法金额校验
  await page.locator('#target-amount').fill('abc');
  await page.getByRole('button', { name: /生成报销方案/ }).click();
  await expect(page.locator('.toast.error').last()).toContainText('请输入大于 0 的报销金额');

  // 生成方案
  await page.locator('#target-amount').fill('1000');
  await page.getByRole('button', { name: /生成报销方案/ }).click();
  const planList = page.locator('[data-testid="plan-list"]');
  await expect(planList).toBeVisible();
  const planCards = planList.locator('[data-testid="plan-card"]');
  await expect(planCards).toHaveCount(5);

  const expected = findReimbursementPlans(
    y2026.map((m) => ({ id: m.invoiceNumber, amountCents: m.amountCents })),
    100_000,
    { maxPlans: 5, allowOver: true, timeLimitMs: 5000 },
  );
  await expect(planCards.locator('.plan-total')).toHaveText(expected.plans.map((p) => yuan(p.totalCents)));

  // 推荐方案：386.50 + 456.00 + 158.40 = 1000.90（超出 0.90，3 张）
  const firstPlan = planCards.nth(0);
  await expect(firstPlan).toContainText('推荐方案');
  await expect(firstPlan.locator('.plan-total')).toHaveText('¥1,000.90');
  await expect(firstPlan.locator('.plan-diff')).toContainText('超出 ¥0.90');
  await expect(firstPlan).toContainText('共 3 张');
  const adoptedMetas = ['26112000000123456001', '26112000000123456012', '26112000000123456006'].map(
    (id) => manifest.invoices.find((m) => m.invoiceNumber === id)!,
  );
  for (const m of adoptedMetas) {
    await expect(firstPlan).toContainText(m.itemName);
    await expect(firstPlan).toContainText(yuan(m.amountCents));
  }
  await shoot(page, 'reimburse-plans.png');

  // 关闭「允许超出」后只给出不超过目标的方案
  await page.locator('input[type=checkbox]').uncheck();
  await page.getByRole('button', { name: /生成报销方案/ }).click();
  await expect(planList).toBeVisible();
  const underOnly = findReimbursementPlans(
    y2026.map((m) => ({ id: m.invoiceNumber, amountCents: m.amountCents })),
    100_000,
    { maxPlans: 5, allowOver: false, timeLimitMs: 5000 },
  );
  await expect(planCards.locator('.plan-total')).toHaveText(underOnly.plans.map((p) => yuan(p.totalCents)));
  for (const text of await planCards.locator('.plan-total').allTextContents()) {
    const cents = Math.round(Number(text.replace(/[¥,]/g, '')) * 100);
    expect(cents).toBeLessThanOrEqual(100_000);
  }
  await page.locator('input[type=checkbox]').check();
  await page.getByRole('button', { name: /生成报销方案/ }).click();
  await expect(planCards.locator('.plan-total')).toHaveText(expected.plans.map((p) => yuan(p.totalCents)));

  // ---------- 6. 采用并打印 ----------
  const popupPromise = page.waitForEvent('popup');
  await planCards.nth(0).getByRole('button', { name: /采用并打印/ }).click();
  const popup = await popupPromise;
  await expect(popup.locator('.cover h1')).toHaveText('报 销 单');
  await expect(popup.locator('.cover')).toContainText(/BX\d{8}-001/);
  await expect(popup.locator('.cover')).toContainText('1,000.90');
  await expect(popup.locator('.cover')).toContainText('壹仟元玖角');
  await expect(popup.locator('.cover')).toContainText('¥1,000.00');
  await expect(popup.locator('.cover')).toContainText('超出目标金额 ¥0.90');
  for (const m of adoptedMetas) {
    await expect(popup.locator('.cover')).toContainText(m.invoiceNumber);
    await expect(popup.locator('.cover')).toContainText(m.date);
  }
  // 3 张发票 → 2 页 A4 双联（2 + 1）
  await expect(popup.locator('.invoice-sheet')).toHaveCount(2);
  await expect(popup.locator('.invoice-sheet img')).toHaveCount(3);
  await expect(popup.locator('.sheet')).toHaveCount(3);
  await popup.waitForFunction(() => (window as unknown as { __printCalled?: boolean }).__printCalled === true, null, {
    timeout: 8000,
  });
  await popup.setViewportSize({ width: 1100, height: 1400 });
  await popup.screenshot({ path: join(SHOTS_DIR, 'print-preview.png') });
  await popup.close();

  // 采用后的界面状态
  const banner = page.locator('[data-testid="adopted-banner"]');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('3 张发票已标记为「已报销」');
  await expect(banner).toContainText('¥1,000.90');
  await expect(banner).toContainText('超出目标金额 ¥0.90');
  await expect(eligibleBox).toContainText('11 张');
  await expect(eligibleBox).toContainText(yuan(total2026 - 100090));
  // 重新计算后的备选方案不再包含已采用发票
  await expect(planList).toBeVisible();
  await expect(planList).not.toContainText('¥386.50');
  await expect(planList).not.toContainText('¥158.40');

  // ---------- 7. 发票库中已报销发票被锁定 ----------
  await page.locator('button[data-route="invoices"]').click();
  for (const m of adoptedMetas) {
    const row = page.locator(`tr[data-invoice-number="${m.invoiceNumber}"]`);
    await expect(row).toHaveAttribute('data-status', 'reimbursed');
    await expect(row).toContainText('已报销');
    await expect(row.locator('select.cat-select')).toBeDisabled();
    await expect(row.locator('button[aria-label="编辑发票"]')).toBeDisabled();
    await expect(row.locator('button[aria-label="删除发票"]')).toBeDisabled();
  }
  await page.locator('select[aria-label="按状态筛选"]').selectOption('reimbursed');
  await expect(page.locator('table tbody tr')).toHaveCount(3);
  await expect(filterSummary).toContainText('筛选结果 3 张');
  await expect(filterSummary).toContainText('合计 ¥1,000.90');
  await expect(filterSummary).toContainText('已报销 ¥1,000.90');
  await page.locator('select[aria-label="按状态筛选"]').selectOption('unused');
  await expect(page.locator('table tbody tr')).toHaveCount(13);
  await page.locator('select[aria-label="按状态筛选"]').selectOption('all');

  // ---------- 8. 报销记录：重新打印 / 导出 PDF / 撤销 ----------
  await page.locator('button[data-route="history"]').click();
  const historyCard = page.locator('[data-testid="history-card"]');
  await expect(historyCard).toHaveCount(1);
  await expect(historyCard).toContainText(/BX\d{8}-001/);
  await expect(historyCard).toContainText('¥1,000.90');
  await expect(historyCard).toContainText('¥1,000.00');
  await expect(historyCard).toContainText('3 张发票');
  await expect(historyCard).toContainText('超出目标金额 ¥0.90');
  await shoot(page, 'history.png');

  const reprintPromise = page.waitForEvent('popup');
  await historyCard.getByRole('button', { name: /重新打印/ }).click();
  const reprint = await reprintPromise;
  await expect(reprint.locator('.cover h1')).toHaveText('报 销 单');
  await expect(reprint.locator('.invoice-sheet img')).toHaveCount(3);
  await reprint.close();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    historyCard.getByRole('button', { name: /导出合并 PDF/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^报销单_BX\d{8}-001\.pdf$/);
  const dlPath = await download.path();
  const exported = await PDFDocument.load(readFileSync(dlPath!));
  expect(exported.getPageCount()).toBe(3); // 1 页封面 + 2 页 A4 双联
  const size = exported.getPage(0).getSize();
  expect(size.width).toBeCloseTo(595.28, 1);
  expect(size.height).toBeCloseTo(841.89, 1);
  await expect(page.locator('.toast.success').last()).toContainText('已导出合并 PDF');

  // 撤销报销
  page.once('dialog', (d) => d.accept());
  await historyCard.getByRole('button', { name: /撤销报销/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已撤销批次');
  await expect(page.getByText('还没有报销记录')).toBeVisible();

  await page.locator('button[data-route="invoices"]').click();
  await expect(page.locator('tr[data-invoice-number="26112000000123456001"]')).toHaveAttribute('data-status', 'unused');
  await expect(page.locator('tr[data-invoice-number="26112000000123456012"]')).toHaveAttribute('data-status', 'unused');
  await expect(page.locator('.filter-summary')).toContainText(`合计 ${yuan(totalAll)}`);

  // ---------- 9. 再次仅采用 + 刷新验证 IndexedDB 持久化 ----------
  await page.locator('button[data-route="reimburse"]').click();
  if (yearNow !== 2026) await page.locator('#re-year').selectOption('2026');
  await page.locator('#target-amount').fill('1000');
  await page.getByRole('button', { name: /生成报销方案/ }).click();
  await expect(planList).toBeVisible();
  await planList.locator('[data-testid="plan-card"]').nth(0).getByRole('button', { name: /仅采用方案/ }).click();
  await expect(page.locator('[data-testid="adopted-banner"]')).toContainText('3 张发票已标记为「已报销」');
  await expect(page.locator('[data-testid="adopted-banner"]')).toContainText(/BX\d{8}-001/);

  await page.reload();
  await expect(page.locator('h1.page-title')).toHaveText('报销方案');
  await page.locator('button[data-route="invoices"]').click();
  await expect(page.locator('tr[data-invoice-number="26112000000123456001"]')).toHaveAttribute('data-status', 'reimbursed');
  await expect(page.locator('.filter-summary')).toContainText('已报销 ¥1,000.90');
  await page.locator('button[data-route="history"]').click();
  await expect(page.locator('[data-testid="history-card"]')).toHaveCount(1);

  // 总览截图（含报销后的统计）
  await page.locator('button[data-route="dashboard"]').click();
  await expect(page.locator('h1.page-title')).toHaveText('总览');
  const highlight = page.locator('.stat-card.highlight');
  if (yearNow === 2026) {
    await expect(highlight).toContainText(yuan(total2026 - 100090));
    await expect(page.locator('.stat-card').nth(3)).toContainText('¥1,000.90');
    await shoot(page, 'dashboard.png');
  }
  await expect(page.locator('.stat-card').nth(1)).toContainText(yuan(totalAll));
});

test('设置：自定义分类、关键词重新归类、备份导出 / 导入与清空恢复', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('还没有发票，先从第一张 PDF 开始')).toBeVisible();

  // 载入示例发票
  await page.getByRole('button', { name: /载入示例发票体验/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已载入 16 张示例发票', { timeout: 40_000 });
  await expect(page.locator('.stats-grid .stat-card').nth(0)).toContainText('16');
  await expect(page.locator('.stats-grid .stat-card').nth(1)).toContainText(yuan(totalAll));

  // ---------- 自定义分类 ----------
  await page.locator('button[data-route="settings"]').click();
  await expect(page.locator('h1.page-title')).toHaveText('设置');
  await page.locator('#new-cat-name').fill('通讯费');
  await page.locator('#new-cat-kw').fill('话费、流量、宽带、中国移动');
  await page.getByRole('button', { name: /添加分类/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已添加分类「通讯费」');
  const customItem = page.locator('.cat-def-item').filter({ hasText: '通讯费' });
  await expect(customItem).toContainText('自定义');
  await expect(customItem).toContainText('4 个关键词');

  // 修改第一条油费发票的项目名称为「手机话费充值」→ 自定义分类优先命中
  await page.locator('button[data-route="invoices"]').click();
  const row = page.locator('tr[data-invoice-number="26112000000123456001"]');
  await row.locator('button[aria-label="编辑发票"]').click();
  await page.locator('#edit-item').fill('手机话费充值');
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.toast.success').last()).toContainText('发票信息已更新');
  await expect(row.locator('select.cat-select')).toHaveValue(/^custom_/);
  await expect(row).toContainText('通讯费');

  // 分类统计中出现「通讯费」卡片，金额 386.50
  await page.locator('button[data-route="categories"]').click();
  if (new Date().getFullYear() !== 2026) await page.locator('#cat-year').selectOption('2026');
  const telCard = page.locator('.cat-card').filter({ has: page.locator('.cat-card-name', { hasText: '通讯费' }) });
  await expect(telCard.locator('.cat-card-total')).toHaveText('¥386.50');
  await expect(telCard).toContainText('手机话费充值');

  // 恢复原项目名称 → 自动回到「油费」
  await page.locator('button[data-route="invoices"]').click();
  await row.locator('button[aria-label="编辑发票"]').click();
  await page.locator('#edit-item').fill('92号车用汽油');
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(row.locator('select.cat-select')).toHaveValue('fuel');

  // 手动指定分类后，编辑项目名称不会自动改分类；可「恢复自动分类」
  await row.locator('select.cat-select').selectOption('engineering');
  await expect(row.locator('select.cat-select')).toHaveValue('engineering');
  await row.locator('button[aria-label="编辑发票"]').click();
  await expect(page.locator('.modal')).toContainText('手动指定');
  await page.getByRole('button', { name: /恢复自动分类/ }).click();
  await expect(row.locator('select.cat-select')).toHaveValue('fuel');

  // ---------- 编辑规则并重新自动归类 ----------
  await page.locator('button[data-route="settings"]').click();
  const officeItem = page.locator('.cat-def-item[data-cat-id="office"]');
  await officeItem.getByRole('button', { name: /编辑/ }).click();
  // 清空办公分类关键词 → 打印纸/文件夹不再命中 → 重新自动归类后归入「其他」
  await page.locator('#edit-cat-kw-office').fill('');
  await officeItem.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.toast.success').last()).toContainText('分类「办公」已保存');
  await page.getByRole('button', { name: /重新自动归类/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('重新归类 1 张发票');
  await page.locator('button[data-route="categories"]').click();
  if (new Date().getFullYear() !== 2026) await page.locator('#cat-year').selectOption('2026');
  const otherCard = page.locator('.cat-card').filter({ has: page.locator('.cat-card-name', { hasText: '其他' }) });
  await expect(otherCard).toContainText('打印纸、文件夹');
  await expect(otherCard.locator('.cat-card-total')).toHaveText('¥178.00');

  // ---------- 备份导出 / 清空 / 导入 ----------
  await page.locator('button[data-route="settings"]').click();
  await expect(page.locator('.cat-def-item').filter({ hasText: '通讯费' })).toBeVisible();
  await shoot(page, 'settings.png');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /导出备份/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^invoice-ledger-backup-\d{8}\.json$/);
  const backupPath = await download.path();
  const backup = JSON.parse(readFileSync(backupPath!, 'utf8'));
  expect(backup.app).toBe('invoice-ledger');
  expect(backup.version).toBe(1);
  expect(backup.invoices).toHaveLength(16);
  expect(backup.invoices[0].pdfBase64.length).toBeGreaterThan(1000);
  expect(backup.invoices.some((i: { category: string }) => i.category === 'other')).toBe(true);
  expect(backup.settings.categories.some((c: { name: string }) => c.name === '通讯费')).toBe(true);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /清空全部数据/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已清空全部数据');
  await page.locator('button[data-route="invoices"]').click();
  await expect(page.locator('.empty h3')).toHaveText('还没有发票');

  await page.locator('button[data-route="settings"]').click();
  await expect(page.locator('.cat-def-item').filter({ hasText: '通讯费' })).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await page.locator('input[type=file][accept*="json"]').setInputFiles(backupPath!);
  await expect(page.locator('.toast.success').last()).toContainText('备份已导入', { timeout: 20_000 });
  await page.locator('button[data-route="invoices"]').click();
  await expect(page.locator('table tbody tr')).toHaveCount(16);
  await expect(page.locator('.filter-summary')).toContainText(`合计 ${yuan(totalAll)}`);
  await expect(page.locator('tr[data-invoice-number="26112000000123456013"]')).toContainText('其他');
  await page.locator('button[data-route="settings"]').click();
  await expect(page.locator('.cat-def-item').filter({ hasText: '通讯费' })).toBeVisible();

  // 删除自定义分类 → 其下发票移入「其他」
  page.once('dialog', (d) => d.accept());
  await page.locator('.cat-def-item').filter({ hasText: '通讯费' }).getByRole('button', { name: /删除/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已删除');
  await expect(page.locator('.cat-def-item').filter({ hasText: '通讯费' })).toHaveCount(0);

  // 重复载入示例发票应有提示
  await page.getByRole('button', { name: /载入示例发票/ }).click();
  await expect(page.locator('.toast.info').last()).toContainText('无需重复载入');
});

test('发票库多选：全选 / 单选 / 跨筛选保留勾选 → 批量删除 → 持久化', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('button', { name: /载入示例发票/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已载入 16 张示例发票', { timeout: 40_000 });
  await page.locator('button[data-route="invoices"]').click();

  const rows = page.locator('table tbody tr');
  const selectAll = page.getByTestId('select-all');
  const bulkBar = page.getByTestId('bulk-bar');
  const rowChecks = rows.locator('input.row-check');
  await expect(rows).toHaveCount(16);
  await expect(selectAll).not.toBeChecked();
  await expect(bulkBar).toHaveCount(0);

  // 全选：只勾选未报销发票，工具条显示数量与合计
  await selectAll.check();
  await expect(rowChecks).toHaveCount(16);
  for (let i = 0; i < 16; i++) await expect(rowChecks.nth(i)).toBeChecked();
  await expect(selectAll).toBeChecked();
  await expect(bulkBar).toContainText('已选 16 张');
  await expect(bulkBar).toContainText(`合计 ${yuan(totalAll)}`);
  await expect(page.locator('table tbody tr.is-selected')).toHaveCount(16);

  // 取消第一行 → 表头复选框进入半选状态
  await rowChecks.nth(0).uncheck();
  await expect(bulkBar).toContainText('已选 15 张');
  expect(await selectAll.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
  await expect(selectAll).not.toBeChecked();

  // 切换品类筛选：筛选结果内的发票均已勾选 → 表头为全选；点击后仅取消筛选结果内的勾选
  await page.getByLabel('按品类筛选').selectOption('fuel');
  const fuelCount = manifest.invoices.filter((m) => m.categoryId === 'fuel').length;
  await expect(rows).toHaveCount(fuelCount);
  await expect(selectAll).toBeChecked();
  await selectAll.uncheck();
  await expect(rowChecks).toHaveCount(fuelCount);
  for (let i = 0; i < fuelCount; i++) await expect(rowChecks.nth(i)).not.toBeChecked();
  await expect(bulkBar).toContainText(`已选 ${15 - fuelCount} 张`);
  await expect(bulkBar).toContainText('不在当前筛选结果内');

  // 清除筛选 → 半选；再全选补齐到 16 张
  await page.getByRole('button', { name: /清除筛选/ }).click();
  await expect(rows).toHaveCount(16);
  await expect(selectAll).not.toBeChecked();
  expect(await selectAll.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
  await selectAll.check();
  await expect(bulkBar).toContainText('已选 16 张');

  // 取消 3 张后批量删除 13 张
  await rowChecks.nth(2).uncheck();
  await rowChecks.nth(5).uncheck();
  await rowChecks.nth(9).uncheck();
  await expect(bulkBar).toContainText('已选 13 张');
  page.once('dialog', (d) => d.accept());
  await bulkBar.getByRole('button', { name: /删除所选/ }).click();
  await expect(page.locator('.toast.success').last()).toContainText('已删除 13 张发票');
  await expect(rows).toHaveCount(3);
  await expect(bulkBar).toHaveCount(0);
  await expect(selectAll).not.toBeChecked();
  for (let i = 0; i < 3; i++) await expect(rowChecks.nth(i)).not.toBeChecked();
  await shoot(page, 'invoices-batch.png');

  // 刷新后删除结果仍在
  await page.reload();
  await expect(rows).toHaveCount(3);
  await expect(page.locator('.filter-summary')).toContainText('筛选结果 3 张');
});
