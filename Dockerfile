# syntax=docker/dockerfile:1
#
# 发票分类报销助手 · 生产镜像
# 多阶段构建：Node 阶段完成依赖安装与静态构建，运行阶段仅包含 nginx 与构建产物。
#
#   docker build -t invoice-ledger .
#   docker run -d --name invoice-ledger -p 127.0.0.1:8080:80 invoice-ledger
#
# 也可直接使用 GitHub Actions 发布的镜像：
#   docker pull ghcr.io/gxhjp2020/invoice-ledger:latest
#
# 国内服务器构建较慢时可切换 npm 镜像源：
#   docker build --build-arg NPM_REGISTRY=https://registry.npmmirror.com -t invoice-ledger .
#
# 说明：应用为纯前端本地处理（数据保存在使用者浏览器的 IndexedDB 中），
# 容器只负责分发静态文件，不需要挂载数据卷，也不需要任何环境变量 / 数据库。

# ---------- 构建阶段 ----------
FROM node:22-alpine AS build
WORKDIR /app

# npm 镜像源（默认官方源；可用 --build-arg NPM_REGISTRY=... 覆盖）
ARG NPM_REGISTRY=https://registry.npmjs.org
RUN npm config set registry "$NPM_REGISTRY"

# 先只拷贝依赖清单，依赖未变化时可复用缓存层
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

# 拷贝源码并构建（prebuild 会把 pdf.js 的 cmaps / standard_fonts / wasm 复制到 public/pdfjs）
COPY . .
RUN npm run build

# ---------- 运行阶段 ----------
FROM nginx:1.28-alpine AS runtime

LABEL org.opencontainers.image.title="invoice-ledger" \
      org.opencontainers.image.description="发票分类报销助手：纯前端本地处理 PDF 发票，自动识别、分类统计、智能匹配报销方案并合并打印" \
      org.opencontainers.image.source="https://github.com/gxhjp2020/invoice-ledger" \
      org.opencontainers.image.licenses="MIT"

# 站点配置（gzip、缓存策略、安全响应头）与构建产物
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

# 使用官方镜像默认入口：启动时校验配置、以前台模式运行 nginx
