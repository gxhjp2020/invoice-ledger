import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base: './' 让构建产物可以部署在任意子路径（GitHub Pages 项目页 / 本地 file 服务）
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
