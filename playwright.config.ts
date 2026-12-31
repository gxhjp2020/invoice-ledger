import { defineConfig } from '@playwright/test';

/**
 * 端到端测试配置。
 * 本地默认使用系统已安装的 Microsoft Edge（channel: 'msedge'），无需下载浏览器；
 * CI 环境（设置 CI=true）使用 `npx playwright install chromium` 安装的 Chromium。
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    ...(process.env.CI ? {} : { channel: 'msedge' }),
  },
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
