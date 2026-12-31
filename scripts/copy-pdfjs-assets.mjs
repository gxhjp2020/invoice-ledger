// 把 pdfjs-dist 的 cmaps / standard_fonts 复制到 public/pdfjs/，供开发服务器与构建产物使用。
// 这些资源用于解码使用 CID 字体、未内嵌 ToUnicode 的中文 PDF 发票。
import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

const targets = [
  ['cmaps', 'cmaps'],
  ['standard_fonts', 'standard_fonts'],
  ['wasm', 'wasm'],
];

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(src))) {
  console.error('[prepare:assets] 未找到 node_modules/pdfjs-dist，请先执行 npm install');
  process.exit(1);
}

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });

for (const [from, to] of targets) {
  const s = join(src, from);
  if (!(await exists(s))) continue;
  await cp(s, join(dest, to), { recursive: true });
  console.log(`[prepare:assets] copied pdfjs-dist/${from} -> public/pdfjs/${to}`);
}
