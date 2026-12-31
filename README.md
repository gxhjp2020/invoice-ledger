# 发票分类报销助手 · Invoice Ledger

一个**纯前端、本地运行**的 PDF 发票管理工具：拖入发票 PDF，自动识别号码、日期、金额、购销方与项目名称，按品类归类统计；需要报销时输入目标金额，自动从「当前年度、未报销」的发票中选出合计最接近的若干方案，一键生成带报销单封面 + 发票 A4 双联的打印件或合并 PDF。

> 所有解析、存储都在浏览器本地完成（IndexedDB），**发票文件不会上传到任何服务器**，断网也能用。

![总览](docs/screenshots/dashboard.png)

## 功能特性

### 1. 发票识别与分类统计

- 批量上传（点击或拖拽）PDF 发票，自动提取：发票号码、开票日期、价税合计（含小写转「分」整数运算）、购买方、销售方、项目名称（`*税收分类*名称` 格式）。
- 按关键词自动归类：内置 **油费、家电、五金、运输、工程、餐饮、住宿、办公、其他** 九类，支持自定义分类、自定义关键词与项目名映射；**自定义分类优先于内置分类**，结果可在发票库中随时手动调整。
- **总览**：发票总数、总金额、本年待报销金额、已报销金额；按品类的金额分布条形图（可切换年度）；最近发票列表。
- **分类统计**：按年度 × 品类展示该类的发票张数、合计金额、未报销 / 已报销拆分，以及每张发票的开票日期、内容名称（销售方）、发票号码、金额与状态。
- **发票库**：按年度、品类、状态、关键词筛选与排序；行内修改品类；点击预览原始 PDF；编辑发票字段；单张删除。
- **多选与批量删除**：每行前有复选框，可逐张勾选，或用表头复选框「全选 / 取消全选」当前筛选结果中的未报销发票（部分勾选时显示半选状态）；切换筛选条件会保留已勾选项并提示不在当前结果内的数量；勾选后显示已选张数与合计金额，可一键批量删除。已报销发票处于锁定状态，不可勾选或删除，需先撤销对应报销记录。
- 重复发票自动识别并跳过（按发票号码 + 金额 + 日期）。

![分类统计](docs/screenshots/categories.png)

### 2. 报销方案匹配

- 输入需要报销的金额（支持 `1000`、`1000.5` 等写法），从**所选年度、尚未报销**的发票中搜索合计金额最接近目标的组合。
- 排序规则（依次比较）：差额绝对值最小 → 优先不超过目标金额 → 发票张数更少 → 稳定字典序；相同金额构成自动去重。
- 默认给出前 5 个备选方案，每个方案展示逐张发票明细、合计与差额（超出 / 结余）。
- 可勾选「允许合计金额超出目标」；取消后只在不超过目标的方案中择优。
- 采用方案后：所选发票立即标记为**「已报销」**并锁定（不可再次参与匹配、不可单独删除），同时生成报销批次号 `BXYYYYMMDD-NNN` 与报销记录。
- 支持「撤销报销」：发票恢复为「未报销」，重新参与匹配。

![报销方案](docs/screenshots/reimburse-plans.png)

### 3. 打印与导出

- **采用并打印**：新窗口打开打印件（不依赖任何打印插件），650ms 后自动调起系统打印对话框；也可手动点「打印」。
  - 第 1 页起为**报销单封面**：批次号、报销日期、年度、报销目标、发票合计、差额、逐张明细、合计人民币大写、签字栏；明细超过 16 行自动分页。
  - 之后每张 A4 纸**双联排版**两张发票（2×1），带裁剪虚线；原 PDF 页面以高清图片渲染，保证与原件一致。
- **导出合并 PDF**：同样结构输出为单个 PDF 文件（封面用 Canvas 绘制后嵌入），文件名 `报销单_<批次号>.pdf`，便于邮件提交或归档。
- **报销记录**：按批次查看历史方案，可重新打印、重新导出 PDF 或撤销报销。

![打印预览](docs/screenshots/print-preview.png)

### 4. 数据与备份

- 数据全部保存在浏览器 IndexedDB，刷新 / 关闭不丢失。
- **导出备份 / 导入恢复**：单个 JSON 文件包含全部发票（PDF 以 Base64 内嵌）、报销记录与分类配置；导入时校验格式并整体替换。
- **载入示例**：内置 16 张示例发票（2025 年 2 张 + 2026 年 14 张，合计 ¥17,628.90），一键体验完整流程。
- 设置页可管理分类（增删改、配色、关键词）、一键「重新自动归类」、清空全部数据。

![设置](docs/screenshots/settings.png)

## 截图

| 发票库 | 报销记录 |
| --- | --- |
| ![发票库](docs/screenshots/invoices.png) | ![报销记录](docs/screenshots/history.png) |

## 快速开始

要求：Node.js ≥ 20，npm ≥ 10。

```bash
npm install --legacy-peer-deps   # 依赖树中 vite 8 / @vitejs/plugin-react 6 的 peer 声明较新，需放开校验
npm run dev                      # 启动开发服务器
```

常用脚本：

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发服务器（自动先复制 pdf.js 资源到 `public/pdfjs/`） |
| `npm run build` | 类型检查 + 生产构建，输出到 `dist/` |
| `npm run preview` | 本地预览构建产物（端口 4173） |
| `npm test` | 运行 Vitest 单元测试（82 项） |
| `npm run test:e2e` | 构建并运行 Playwright 端到端测试（3 个完整场景） |
| `npm run samples` | 重新生成 `public/samples/` 下的示例发票 PDF |

> 端到端测试本地默认使用系统已安装的 Microsoft Edge（`channel: 'msedge'`），无需额外下载浏览器；CI 环境（`CI=true`）自动改用 Chromium。

## Docker 部署

> 本项目是**纯前端静态站点**：没有后端、没有数据库，不需要 `.env` 或任何环境变量。容器只负责用 nginx 分发构建产物；发票数据保存在使用者浏览器的 IndexedDB 中，**不需要挂载数据卷**。

镜像为多阶段构建：`node:22-alpine` 安装依赖并执行 `npm run build`，运行阶段仅保留 `nginx:1.28-alpine` 与 `dist/` 静态产物。

### 方式一：直接拉取已发布镜像（最快，无需克隆仓库）

镜像发布在 GitHub Container Registry（`ghcr.io`），由 `.github/workflows/docker-publish.yml` 在推送 `v*` 标签时自动构建：

```bash
docker pull ghcr.io/gxhjp2020/invoice-ledger:1.1.0
docker run -d --name invoice-ledger --restart unless-stopped \
  -p 127.0.0.1:8080:80 \
  ghcr.io/gxhjp2020/invoice-ledger:1.1.0
```

> 已发布镜像为 `linux/amd64`，标签有版本号（如 `1.1.0`）与 `latest`；ARM 架构服务器请使用下方的 Compose 本地构建，或直接使用 Release 中的静态包。

### 方式二：Docker Compose（克隆仓库，本地构建或拉取镜像）

```bash
git clone https://github.com/gxhjp2020/invoice-ledger.git
cd invoice-ledger
docker compose up -d --build        # 本地构建并启动；默认只监听 127.0.0.1:8080
docker compose pull && docker compose up -d   # 直接拉取 ghcr.io 上的已发布镜像启动
PORT=9000 BIND_IP=0.0.0.0 docker compose up -d   # 自定义端口 / 允许局域网直连
docker compose logs -f              # 查看日志
docker compose down                 # 停止并移除容器
```

国内服务器构建时 npm 官方源可能较慢，可切换镜像源：

```bash
NPM_REGISTRY=https://registry.npmmirror.com docker compose up -d --build
```

### 方式三：docker build / docker run

```bash
docker build -t invoice-ledger .
docker run -d --name invoice-ledger -p 127.0.0.1:8080:80 --restart unless-stopped invoice-ledger
```

启动后访问 `http://localhost:8080`。升级版本：`docker compose pull && docker compose up -d`（使用已发布镜像）或 `git pull && docker compose up -d --build`（本地构建）。

### 宝塔面板部署（VPS + 域名 + HTTPS）

1. **安装 Docker**：宝塔面板「软件商店」搜索 Docker 安装（或使用面板左侧「Docker」菜单）。
2. **启动容器**（二选一）：
   - 拉取已发布镜像（最省事）：
     ```bash
     docker pull ghcr.io/gxhjp2020/invoice-ledger:1.1.0
     docker run -d --name invoice-ledger --restart unless-stopped -p 127.0.0.1:8080:80 ghcr.io/gxhjp2020/invoice-ledger:1.1.0
     ```
   - 克隆仓库本地构建：
     ```bash
     mkdir -p /www/wwwroot/invoice-ledger && cd /www/wwwroot/invoice-ledger
     git clone https://github.com/gxhjp2020/invoice-ledger.git .
     docker compose up -d --build
     ```
3. **本机验证**：`docker ps` 应看到 `invoice-ledger` 状态为 `Up ... (healthy)`；`curl -I http://127.0.0.1:8080/` 返回 `HTTP/1.1 200 OK`。
4. **建站并反向代理**：宝塔「网站」→ 添加站点（填写域名，PHP 版本选「纯静态」，不创建数据库）→ 站点设置 → 反向代理 → 添加反向代理：
   - 代理名称：`invoice-ledger`
   - 目标 URL：`http://127.0.0.1:8080`
   - 发送域名：`$host`（或留空）
   - 保存后访问 `http://你的域名` 应直接打开应用。
5. **开启 HTTPS**：站点设置 → SSL → Let's Encrypt → 申请证书，并开启「强制 HTTPS」。

说明：

- 容器端口默认只绑定 `127.0.0.1`，公网只能经宝塔的 Nginx（80/443）访问，**无需在防火墙放行 8080**。
- 应用使用 hash 路由且资源为相对路径，反向代理直接整站转发即可，无需额外的 `location` 重写规则。
- **不想用 Docker 也可以**：把 Release 中附带的 `invoice-ledger-1.1.0-dist.zip` 解压到宝塔站点根目录，就是一个纯静态站点（效果等价，只是没有下表中的 nginx 缓存 / 安全头配置）。

常见问题：

| 现象 | 排查 |
| --- | --- |
| `docker pull ghcr.io/...` 超时或失败 | 镜像发布在 `ghcr.io` 而不是 Docker Hub（`docker pull gxhjp2020/invoice-ledger` 不存在）；国内服务器可在 `/etc/docker/daemon.json` 配置可用的镜像加速，或改用「克隆仓库 + 本地构建」，或下载 Release 的静态包用宝塔静态站点 |
| `docker compose up --build` 卡在 `npm ci` | 切换 npm 镜像源：`NPM_REGISTRY=https://registry.npmmirror.com docker compose up -d --build` |
| 宝塔反代 502 Bad Gateway | `docker ps` 确认容器在运行；`docker logs invoice-ledger` 查看原因；确认反代目标端口与容器映射端口（默认 8080）一致 |
| 打开页面空白或资源 404 | 确认反向代理是整站转发到 `http://127.0.0.1:8080`，没有改写路径；清浏览器缓存后重试 |
| 容器重建会丢数据吗？ | 不会。发票保存在浏览器 IndexedDB 中，与容器无关；换浏览器 / 换设备请用应用内「导出备份 / 导入恢复」 |

**镜像内包含的站点配置**（`docker/nginx.conf`）：

| 项目 | 行为 |
| --- | --- |
| 入口页 `/index.html` | `Cache-Control: no-cache`，重新部署后立即生效 |
| `/assets/*`（带内容哈希） | `max-age=31536000` 长期缓存；文本资源 gzip 压缩 |
| `/pdfjs/*`（cmaps / standard_fonts / wasm） | 缓存 30 天；补充 `.mjs` → `application/javascript` 映射，保证 pdf.js worker 正常加载 |
| 安全响应头 | `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy`，隐藏 `Server` 版本号 |
| 未知路径 | 回退到 `index.html`（应用使用 hash 路由，无服务端路由依赖） |
| 健康检查 | 容器内置 `HEALTHCHECK`：`wget -q -O /dev/null http://127.0.0.1/` |

镜像不依赖任何外部网络，可离线运行；放在反向代理（宝塔 Nginx / Caddy / Traefik）之后时，直接代理到容器 80 端口即可。

相关文件：`Dockerfile`、`docker/nginx.conf`、`docker-compose.yml`、`.dockerignore`、`.github/workflows/docker-publish.yml`。CI 的 `docker` 任务会在每次提交时校验 compose 文件、构建镜像并对容器做冒烟测试（入口页、gzip 与缓存头、`.mjs` MIME、wasm、示例清单、健康检查）。

## 在线体验

GitHub Pages：<https://gxhjp2020.github.io/invoice-ledger/>

打开后点「载入示例」即可看到完整效果；要体验上传，请使用 `public/samples/` 目录下的示例 PDF。

## 技术栈与架构

- **React 19 + TypeScript（strict）+ Vite 8**，无 UI 组件库，样式为手写 CSS。
- **pdfjs-dist 6**：提取 PDF 文本层（按坐标重建行与间距，再以正则解析字段）；渲染页面为图片用于预览与打印。
- **pdf-lib 1.17**：A4 双联合并、嵌入封面 PNG。
- **idb**：IndexedDB 封装，库名 `invoice-ledger`，对象仓库 `invoices` / `reimbursements` / `settings`。
- **Vitest**：单元测试；**Playwright**：端到端测试与文档截图。

```
src/
  lib/          纯函数核心（均有单元测试）
    money.ts          金额解析 / 格式化 / 人民币大写（全整数「分」运算）
    textLayout.ts     PDF 文本项 → 文本行（按 y 聚类、按 x 排序、按间距插空格）
    invoiceParser.ts  发票字段解析（号码 / 日期 / 价税合计 / 购销方 / 项目名）
    classifier.ts     关键词分类（自定义优先）、默认分类定义
    reimburse.ts      报销方案搜索（分支定界 + 去重 + 提前终止）
    stats.ts          年度 / 资格判定 / 排序 / 汇总
    mergePdf.ts       A4 双联合并
    printDoc.ts       打印 HTML 文档（封面分页 + 发票双联 + 自动打印）
    coverCanvas.ts    Canvas 绘制封面 PNG（供导出 PDF 使用）
    printService.ts   打印 / 导出流程编排（预开窗口、渲染图片、写文档）
    backup.ts         备份序列化与校验
    importer.ts       上传文件解析、去重与入库
  db/db.ts      IndexedDB 读写；采用 / 撤销报销在事务内校验发票状态
  state/        AppContext（全局数据与动作）、轻提示
  pages/        总览、发票库、分类统计、报销方案、报销记录、设置
  components/   弹窗、品类标签、PDF 预览、发票编辑等
scripts/        资源复制、示例发票生成
tests/          单元测试（含真实样例 PDF 解析）
e2e/            Playwright 端到端测试
```

### 报销方案算法

问题可表述为：给定 `n` 张可用发票（金额为正整数「分」）与目标 `T`，找出合计最接近 `T` 的 `K` 个组合。这是子集和问题的变体，属于 NP-hard，但实际发票数量与目标金额有限，采用**分支定界 + 剪枝**即可在毫秒级得到最优解：

1. 候选按金额降序排列，深度优先枚举；每层尝试「选 / 不选」。
2. 剪枝：当前和已超过「目标 + 最大允许超出额」则回溯；当前和 + 剩余全部金额仍不足以追平当前最优差额则回溯。
3. 用长度不超过 `K` 的有序数组维护当前最优的 `K` 个方案（按排序规则比较），新方案优于末位才替换。
4. 相同金额构成去重；时间上限（默认 500ms）与 `stopOnExact`（集齐 `K` 个零差额方案即提前结束）保证最坏情况可控。
5. 单测中用暴力枚举对拍随机用例，验证结果与穷举一致。

## 数据安全与隐私

- 无后端、无统计、无网络请求（除加载本站静态资源）。
- 发票 PDF 仅保存在本机浏览器的 IndexedDB 中；清除浏览器站点数据会一并删除，请善用「导出备份」。
- 打印件中的发票图片由本机浏览器渲染，不经任何第三方。

## 浏览器兼容性

推荐最新版 Chrome / Edge / Safari / Firefox（需支持 IndexedDB、Canvas、`pdfjs-dist` 所需的 ES2022 特性与 Wasm）。

## 参与贡献

欢迎 Issue 与 PR：先 `npm test` 与 `npm run test:e2e` 全部通过，再提交。

## 致谢

- 依赖的开源项目：[pdf.js](https://github.com/mozilla/pdf.js)、[pdf-lib](https://github.com/Hopding/pdf-lib)、[React](https://react.dev)、[Vite](https://vite.dev)、[Playwright](https://playwright.dev)、[Vitest](https://vitest.dev)。

## 许可

[MIT](LICENSE) © 2026 gxhjp2020
