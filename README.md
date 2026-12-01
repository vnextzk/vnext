# vnext

vnext 是一个面向**静态前端产物**的部署平台，整体跑在 Cloudflare 上。

用户在本地完成构建，通过 CLI 或 Web 上传 `zip` / `html` 产物；平台把产物写入 R2，
同步 KV 路由，再由边缘网关 Workers 直接把请求分发到对应产物。

> 本仓库是 vnext 的**开源版本**：不含任何真实的 Cloudflare 账号 ID、资源 ID 和
> 部署凭据，全部替换成了 `<your-...>` 占位符。按下面的步骤换成你自己的资源即可跑起来。

---

## 功能概览

- **账号体系**：邮箱注册 / 登录 / 登出 / 密码重置、GitHub 与 Google 第三方登录、Turnstile 人机校验。
- **两种访问方式**：Web Session + CLI Token，CLI 支持设备授权登录。
- **项目管理**：创建、改名、上下线、删除，免费 / Pro 套餐与额度。
- **部署链路**：预签名直传 R2 → 队列消费 → 产物落盘 → KV 路由同步 → 网关分发；支持部署历史与 Pro 回滚。
- **自定义域名**：Pro 子域名与自定义域名（Cloudflare Custom Hostnames）。
- **计费**：套餐配置、兑换码、订单、支付回调、权益事件。
- **运营**：公告、站内信、模板，多语言本地化。
- **统计**：项目流量统计、站点访问聚合、埋点漏斗。
- **管理后台**：用户、项目、部署、套餐、兑换码、订单、支付事件、公告、站内信、
  系统配置和审计日志。

**不做**：云端源码构建、SSR / Node 运行时托管、Git 仓库集成、多环境发布模型、
团队协作与复杂 RBAC。

详细产品边界见 [`doc/01_产品范围.md`](doc/01_产品范围.md)。

---

## 仓库结构

```
apps/
  api/                   # Hono API Worker（核心后端）
  gateway/               # 边缘网关 Worker：按 Host 分发到 R2 产物
  deploy-consumer/       # 部署队列消费者：处理上传完成的产物
  maintenance-consumer/  # 定时维护 + 统计聚合消费者
  admin/                 # 管理后台（React + Vite）
  web/                   # 用户端前端（React + Vite）
  cli/                   # vnext CLI（npm 包 @vnxt/cli）
  docs/                  # 文档站静态页（vnext 自托管）
packages/
  shared/                # 共享类型、Drizzle schema、工具函数
doc/                     # 中文项目文档（架构 / 数据模型 / API / 部署）
tasks/                   # 需求规格与任务清单
scripts/                 # 校验脚本
```

技术栈：`pnpm` workspace + `turbo` + TypeScript + Hono + Drizzle/D1 + React/Vite + Biome。

> 关于 `apps/admin`：管理后台 UI 基于开源项目 **Shadcn Admin Dashboard**
> (`satnaing/shadcn-admin`, MIT, © Sat Naing) 二次开发，`apps/admin/LICENSE`
> 保留的是该上游项目的许可证，与原项目 LICENSE 不同，请一并保留。
---

## 本地开发

环境要求：Node.js ≥ 20、pnpm 9、一个已 `wrangler login` 的 Cloudflare 账号（跑本地 Worker 时需要）。

```bash
pnpm install

# 前端
pnpm --filter @vnext/web dev        # http://localhost:5173
pnpm --filter @vnext/admin dev      # http://localhost:5174

# Worker（本地 dev，用 miniflare 模拟 D1/R2/KV/Queue）
pnpm dev:api                         # 需要 apps/api/.dev.vars
pnpm dev:gateway

# 质量校验
pnpm verify                          # lint + typecheck + test + build + check:cf
```

本地 API 需要的变量参考 [`apps/api/.dev.vars.example`](apps/api/.dev.vars.example)，
复制成 `apps/api/.dev.vars`（已在 `.gitignore` 中）。本地可以把
`MOCK_CAPTCHA_ENABLED`、`MOCK_EMAIL_ENABLED`、`MOCK_R2_UPLOAD_ENABLED` 设为 `true`，
省掉 Turnstile、Resend 和 R2 签名的真实调用。

---

## 部署到自己的 Cloudflare 账号

> ⚠️ **本仓库里所有 `<your-...>` 占位符都必须先替换**，否则 `wrangler deploy` 会失败。

### 1. 准备 Cloudflare 资源

```bash
pnpm exec wrangler login

pnpm exec wrangler d1 create vnext-db                 # 记下 database_id
pnpm exec wrangler kv namespace create ROUTES         # 记下 id
pnpm exec wrangler kv namespace create CONFIG         # 记下 id
pnpm exec wrangler r2 bucket create vnext-temp
pnpm exec wrangler r2 bucket create vnext-assets
pnpm exec wrangler queues create vnext-deploy
pnpm exec wrangler queues create vnext-deploy-pro
pnpm exec wrangler queues create vnext-deploy-large
pnpm exec wrangler queues create vnext-maintenance
pnpm exec wrangler queues create vnext-route-maintenance
pnpm exec wrangler queues create vnext-asset-maintenance
pnpm exec wrangler queues create vnext-stats-ingest
```

账号 ID 在 Dashboard → Workers & Pages → Account details；Zone ID 在对应域名的 Overview 页。

### 2. 替换占位符

以下几个文件里的 `<your-...>` 都要换掉（生产环境 + `staging` 环境各一套）：

| 文件 | 需要填的东西 |
| --- | --- |
| [`apps/api/wrangler.toml`](apps/api/wrangler.toml) | D1 `database_id`、KV `ROUTES`/`CONFIG` 的 `id`、`R2_ACCOUNT_ID`、`CF_ZONE_ID`、`routes` 域名 |
| [`apps/gateway/wrangler.toml`](apps/gateway/wrangler.toml) | KV `id`、`routes` 域名 |
| [`apps/deploy-consumer/wrangler.toml`](apps/deploy-consumer/wrangler.toml) | D1 `database_id`、KV `id` |
| [`apps/maintenance-consumer/wrangler.toml`](apps/maintenance-consumer/wrangler.toml) | D1 `database_id`、KV `id` |
| [`.vnext/config.json`](.vnext/config.json) | 文档站用的 vnext Project ID（如不用 vnext 部署文档站可忽略） |

换完后执行 `pnpm check:cf` 自检：脚本会从 `apps/api/wrangler.toml` 读取 ID，
再和 `wrangler d1/kv/r2/queues list` 的结果比对；占位符没替换会直接报错提示。

`wrangler.toml` 里 `[vars]` 段中的域名（`vnxt.cc`、`vnext.cc` 等）也是示例生产域名，
需要换成你自己 Zone 下的域名。

### 3. 建表

```bash
pnpm db:migrate          # 本地 D1
pnpm db:migrate:prod     # 远端 D1
```

### 4. 配置 secrets

以下值必须用 `wrangler secret put` 写入，**不要**写进 `wrangler.toml`：

```bash
cd apps/api
pnpm exec wrangler secret put SESSION_SECRET
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
pnpm exec wrangler secret put RESEND_API_KEY
pnpm exec wrangler secret put R2_ACCESS_KEY_ID
pnpm exec wrangler secret put R2_SECRET_ACCESS_KEY
pnpm exec wrangler secret put GITHUB_CLIENT_ID
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
```

### 5. 部署顺序

先部署 API（它创建 Durable Object 与 queue binding），再部署网关和消费者，最后是前端：

```bash
pnpm deploy:api
pnpm deploy:gateway
pnpm deploy:deploy-consumer
pnpm deploy:maintenance-consumer

# 前端 Pages（先在本地准备 apps/*/.env.production 里的 VITE_* 变量）
pnpm --filter @vnext/web build && pnpm exec wrangler pages deploy apps/web/dist --project-name=vnext-web
pnpm --filter @vnext/admin build && pnpm exec wrangler pages deploy apps/admin/dist --project-name=vnext-admin

# 文档站（vnext 自托管，需先 .vnext/config.json 填 Project ID 并 vnext login）
pnpm deploy:docs
```

staging 一键部署：`pnpm deploy:staging:all`。

更多细节见 [`doc/07_运行部署与资源.md`](doc/07_运行部署与资源.md) 和 [`doc/05_CLI与部署流程.md`](doc/05_CLI与部署流程.md)。

---

## CLI 使用

```bash
pnpm cli -- --help        # 从源码运行
# 或 npm i -g @vnxt/cli
vnext login
vnext deploy              # 自动识别 dist / build / out 等产物目录
```

---

## 安全说明（公开仓库）

- 本仓库**不含**真实的 Cloudflare Account ID、D1/KV/Zone ID 和任何 secret。
- 前端 `apps/admin` 与 `apps/web` 的 `.env.production`、`.env.staging` 属于本地部署配置，
  已在 `.gitignore` 中排除，不要加回版本控制。
- `.dev.vars`、`.env`、`.local-secrets/` 均已忽略。
- 如果你 fork 并部署，请用**自己账号的资源**；不要复用本文档中的示例域名。

---

## 文档

| 文档 | 内容 |
| --- | --- |
| [`doc/01_产品范围.md`](doc/01_产品范围.md) | 产品定位与已实现边界 |
| [`doc/02_系统架构.md`](doc/02_系统架构.md) | Monorepo、Cloudflare 链路、各应用职责 |
| [`doc/03_数据模型.md`](doc/03_数据模型.md) | D1 表结构、KV/R2/Queue/DO 边界 |
| [`doc/04_API接口.md`](doc/04_API接口.md) | API 路由与认证方式 |
| [`doc/05_CLI与部署流程.md`](doc/05_CLI与部署流程.md) | CLI 命令与部署状态流 |
| [`doc/06_前端与管理后台.md`](doc/06_前端与管理后台.md) | 页面、路由、API 接入 |
| [`doc/07_运行部署与资源.md`](doc/07_运行部署与资源.md) | 本地命令、Cloudflare 资源、secrets |
| [`doc/08_验收与交接.md`](doc/08_验收与交接.md) | 验证清单与继续开发注意事项 |

---

## License

见 [LICENSE](LICENSE)。
