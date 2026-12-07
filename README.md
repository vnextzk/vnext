# vnext

vnext 是一个面向**静态前端产物**的部署平台，整体跑在 Cloudflare 上。

用户在本地完成构建，通过 CLI 或 Web 上传 `zip` / `html` 产物；平台把产物写入 R2，
同步 KV 路由，再由边缘网关 Workers 直接把请求分发到对应产物。

> 本仓库是 vnext 的**开源版本**：不含任何真实的 Cloudflare 账号 ID、资源 ID 和
> 部署凭据，全部替换成了 `<your-...>` 占位符。按下面的步骤换成你自己的资源即可跑起来。

---

## 在线演示

想先体验一下平台？可以直接用下面的演示账号登录：

| 项 | 值 |
| --- | --- |
| 登录地址 | https://vnext.cc |
| 账号（邮箱） | `vnext@vnext.cc` |
| 密码 | `12345678` |

演示环境开启了**演示模式**，规则如下：

- **只有这个演示账号可以发起部署**，其他账号的部署请求会被拒绝。
- **演示账号部署的项目 5 分钟后自动清理**（连同部署产物），页面随即无法访问。
- 关闭注册；演示账号为 Pro 套餐，可体验项目创建、部署、自定义域名等主要功能。

> ⚠️ 这是公开的演示账号（密码公开），**请勿在其中放置任何敏感或真实业务内容**。
> 由于项目会被定时清理，也不要用它做正式托管。
>
> 想长期使用请按下方步骤部署一套自己的实例。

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
复制成 `apps/api/.dev.vars`（已在 `.gitignore` 中）。

> ⚠️ 本地调试的两个前提，缺一个就只能跑通「读」不能跑通「写」：
>
> - **注册需要真实发信能力**。注册流程是「发邮箱验证码 → 校验验证码」，
>   没有任何 mock 开关可以跳过。本地不做这一步的话，可以先用
>   [第 5 步](#5-创建第一个管理员账号) 的方式直接往本地 D1 插一个管理员账号，
>   或者登录后台/用已有账号的 session 测试。
> - **人机校验默认走本地 Proof-of-Work**（前端自带，零配置）；只有配置了
>   `TURNSTILE_SECRET_KEY` 才会切到 Cloudflare Turnstile。

---

## 部署到自己的 Cloudflare 账号

> ⚠️ **本仓库里所有 `<your-...>` 占位符都必须先替换**，否则 `wrangler deploy` 会失败。

整个平台跑在**同一个 Cloudflare 账号**下，共 4 个 Worker、2 个静态站点以及
D1 / KV / R2 / Queues / Durable Objects。下面按顺序做完即可：

| 步骤 | 内容 | 预计耗时 |
| --- | --- | --- |
| 1 | 建 D1 / KV / R2 / Queues 资源 | 10 分钟（有脚本：1 分钟） |
| 2 | 把资源 ID 回填到 `wrangler.toml` | 10 分钟（有脚本：自动） |
| 3 | 跑 D1 migration 建表 | 2 分钟 |
| 4 | 配置 secrets | 10 分钟 |
| 5 | 创建管理员账号（否则进不去后台） | 2 分钟 |
| 6 | 按顺序部署 4 个 Worker + 2 个 Pages | 15 分钟 |
| 7 | 验收 | 10 分钟 |

### 0. 前置条件

**必须有的：**

| 项 | 说明 |
| --- | --- |
| Cloudflare 账号 + 一个已托管域名（Zone） | 例如 `example.com`，网关要用它的通配符子域名 |
| Node.js ≥ 20、pnpm 9 | 本地构建与 wrangler |
| **一个邮件发送服务（Resend）** | ⚠️ **硬性依赖**。注册流程必须先发邮箱验证码，不配就无法注册任何用户，平台等于不可用。见下方说明 |

**可选的：**

| 项 | 不配的后果 |
| --- | --- |
| Cloudflare Turnstile（`TURNSTILE_SECRET_KEY`） | 前端固定走本地 Proof-of-Work，功能不受影响 |
| GitHub / Google OAuth | 只是少两个第三方登录入口，邮箱注册不受影响 |
| `CF_API_TOKEN` | Pro 用户的自定义域名功能不可用，免费子域名不受影响 |

> **关于邮件服务**：代码只内置了 Resend 一家（`apps/api/src/lib/email.ts`）。
> `sendEmail()` 在缺少 `RESEND_API_KEY` 时直接返回失败，`sendEmailCode()` 抛
> `EMAIL_PROVIDER_FAILED`，注册会停在验证码步骤。想换供应商需要改这个文件（约 30 行）。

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
R2 的 Access Key 在 Dashboard → R2 → Manage R2 API Tokens 里创建。

> **命名要求**：D1 库名、R2 桶名、Queue 名在配置和 `pnpm check:cf` 里是写死的，
> 直接沿用上面的名字最省事；`apps/api/package.json` 里 `db:migrate*` 脚本也写死了 `vnext-db`。
> 如果要改名，除了 `wrangler.toml` 还要同步改 `apps/api/package.json` 和
> `scripts/check-cloudflare-readiness.mjs`。

### 2. 替换占位符

以下几个文件里的 `<your-...>` 都要换掉：

| 文件 | 需要填的东西 |
| --- | --- |
| [`apps/api/wrangler.toml`](apps/api/wrangler.toml) | D1 `database_id`、KV `ROUTES`/`CONFIG` 的 `id`、`R2_ACCOUNT_ID`、`CF_ZONE_ID`、`routes` 域名 |
| [`apps/gateway/wrangler.toml`](apps/gateway/wrangler.toml) | KV `id`、`routes` 域名 |
| [`apps/deploy-consumer/wrangler.toml`](apps/deploy-consumer/wrangler.toml) | D1 `database_id`、KV `id` |
| [`apps/maintenance-consumer/wrangler.toml`](apps/maintenance-consumer/wrangler.toml) | D1 `database_id`、KV `id` |
| [`.vnext/config.json`](.vnext/config.json) | 文档站用的 vnext Project ID（如不用 vnext 部署文档站可忽略） |

**域名怎么替换**（这是最容易踩坑的部分）：`wrangler.toml` 里出现了多个域名角色，
它们必须是**你自己 Zone 下真实存在（或可以创建）的域名**：

| 配置位置 | 作用 | 示例 |
| --- | --- | --- |
| `routes` 里的 `api.<你的域名>` | API Worker 的域名 | `api.example.com` |
| `routes` 里的 `<你的域名>/api/*` | 主站同域的 `/api` 反代到 API | `example.com/api/*` |
| gateway 的 `*.vnxt.cc/*`、`vnxt.cc/*` | 用户部署产物访问入口（通配符子域名） | `*.deploy.example.com` |
| `vars.APP_BASE_DOMAIN` | 免费用户项目默认域名后缀 | `deploy.example.com` |
| `vars.WEB_ORIGIN` / `ADMIN_ORIGIN` | 前端与后台地址（CORS、邮件链接） | `https://example.com` |
| `vars.API_PUBLIC_BASE_URL` / `OAUTH_REDIRECT_BASE_URL` | API 公网地址 / OAuth 回调基址 | `https://api.example.com` |
| `vars.CF_ZONE_ID` | 创建自定义域名（Custom Hostnames）用 | 你的 Zone ID |
| `vars.CF_FALLBACK_DOMAIN` | 自定义域名兜底后缀 | `custom.example.com` |

> 通配符路由（`*.xxx`）要求该域名在 Cloudflare 上有 DNS 记录，并且使用
> Custom Domain / 通配符证书；没有通配符证书时，网关只能服务已知子域名。

**不想手填？** 上面第 1、2 步可以用引导脚本一次完成（创建或复用资源 + 自动回填 ID）：

```bash
cp .env.setup.example .env.setup    # 填域名和账号 ID
pnpm setup:cf                       # 预演，只打印将要做的事
pnpm setup:cf --apply               # 真正创建资源并回填 wrangler.toml
```

脚本具备幂等性：已存在的资源直接复用，已填好的 ID 不会覆盖（要覆盖加 `--force`），
回填前会把原文件备份成 `*.toml.bak`。

换完后执行 `pnpm check:cf` 自检：脚本会从 `apps/api/wrangler.toml` 读取 ID，
再和 `wrangler d1/kv/r2/queues list` 的结果比对；占位符没替换会直接报错提示。

### 3. 建表

```bash
pnpm --filter @vnext/api db:migrate:prod      # 远端 D1（30 个 migration）
pnpm db:migrate                               # 本地 D1 开发用
```

### 4. 配置 secrets

以下值必须用 `wrangler secret put` 写入，**不要**写进 `wrangler.toml`：

```bash
cd apps/api

# ---- 必填 ----
pnpm exec wrangler secret put SESSION_SECRET          # 随机长字符串，会话签名
pnpm exec wrangler secret put RESEND_API_KEY          # 不发信就无法注册用户
pnpm exec wrangler secret put R2_ACCESS_KEY_ID        # 部署产物上传
pnpm exec wrangler secret put R2_SECRET_ACCESS_KEY

# ---- 可选 ----
pnpm exec wrangler secret put CF_API_TOKEN            # Pro 自定义域名（Custom Hostnames）
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY    # Turnstile 人机校验（不配走 PoW）
pnpm exec wrangler secret put GITHUB_CLIENT_ID        # 第三方登录
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
```

> `CF_API_TOKEN` 需要 Zone 级别的 `SSL and Certificates: Edit` 权限（用于创建
> Custom Hostnames），在 Cloudflare Dashboard → My Profile → API Tokens 创建。
> 不配的话，Pro 用户添加自定义域名会返回
> `INTERNAL_ERROR: Cloudflare custom hostname is not configured`。

### 5. 创建第一个管理员账号

**这一步不做的话，管理后台没有任何账号可以登录**（`admin_users` 表建出来是空的，
项目不提供网页端注册入口）。照着下面的命令生成一条插入语句：

```bash
# 1) 生成密码哈希（与 apps/api/src/lib/crypto.ts 的 PBKDF2 格式一致）
node -e '
const { pbkdf2Sync, randomBytes } = require("crypto");
const it = 100000, salt = randomBytes(16), pw = process.argv[1];
const bits = pbkdf2Sync(pw, salt, it, 32, "sha256");
console.log(`pbkdf2_sha256$${it}$${salt.toString("hex")}$${bits.toString("hex")}`);
' 'ChangeMe_123456'

# 2) 插入管理员（把 <hash> 换成上一步输出）
pnpm exec wrangler d1 execute vnext-db --remote --command "
INSERT INTO admin_users (id, username, password_hash, status, created_at, updated_at)
VALUES ('adm_root', 'admin', '<hash>', 'active', strftime('%s','now'), strftime('%s','now'));"

# 3) 验证
pnpm exec wrangler d1 execute vnext-db --remote --command "SELECT id, username, status FROM admin_users;"
```

之后用 `admin` / `ChangeMe_123456` 登录管理后台，**记得马上改密码**。

### 6. 部署

先部署 API（它创建 Durable Object 和 queue binding），再部署网关和消费者，最后是前端：

```bash
# Worker 层
pnpm deploy:api                    # vnext-api
pnpm deploy:gateway                # vnext-gateway
pnpm deploy:deploy-consumer        # vnext-deploy-consumer
pnpm deploy:maintenance-consumer   # vnext-maintenance-consumer
```

#### 前端部署前必须先建两个 env 文件

`apps/web` 和 `apps/admin` 的 `VITE_*` 变量**不在仓库里**（含生产域名，已被 gitignore）。
部署前自己新建：

```bash
# apps/web/.env.production
VITE_APP_BASE_DOMAIN=example.com        # 用户项目默认域名后缀，对应 vars.APP_BASE_DOMAIN

# apps/admin/.env.production
VITE_API_BASE_URL=/api/admin            # 走同域反代；也可填 https://api.example.com/api/admin
VITE_APP_BASE_DOMAIN=example.com
```

然后构建并部署 Pages：

```bash
pnpm --filter @vnext/web build
pnpm exec wrangler pages project create vnext-web      # 首次才需要
pnpm exec wrangler pages deploy apps/web/dist --project-name=vnext-web

pnpm --filter @vnext/admin build
pnpm exec wrangler pages project create vnext-admin    # 首次才需要
pnpm exec wrangler pages deploy apps/admin/dist --project-name=vnext-admin
```

> ### ⚠️ 关键约束：Web 前端必须和 API 同域
>
> `apps/web` 的 API 客户端用的是**相对路径**（`apps/web/src/lib/api.ts` 直接 `fetch("/api/...")`），
> 而不是绝对地址。也就是说 **Web 站点和 `/api/*` 必须落在同一个域名下**，靠
> `apps/api/wrangler.toml` 里这条路由把请求转给 API Worker：
>
> ```toml
> { pattern = "example.com/api/*", zone_name = "example.com" }
> ```
>
> 具体含义：
>
> - **正确做法**：Web 绑定到 `example.com`（Cloudflare Pages 的自定义域名），
>   API 通过 `example.com/api/*` 这条路由接管同路径请求。若把 Web 换成
>   `vnext-web.pages.dev` 之类的独立域名，**整站所有请求都会 404**。
> - **管理后台**（`apps/admin`）用的是 `VITE_API_BASE_URL`，默认 `/api/admin` 同样走同域；
>   如果后台放在 `admin.example.com`，需要把 `VITE_API_BASE_URL` 改成
>   `https://api.example.com/api/admin`，并把 `admin.example.com` 加进 API 的
>   `vars.ADMIN_ORIGIN`（CORS 白名单从这里读）。
> - 换域名时记得同步三处：`wrangler.toml` 的 `routes`、`vars.WEB_ORIGIN`/`ADMIN_ORIGIN`、
>   前端 `.env.production`。漏一处就会出现 CORS 报错或 404。

```bash
# 文档站（可选，用 vnext 自托管）
# 先在 .vnext/config.json 填 Project ID，vnext login 后再：
pnpm deploy:docs
```

### 7. 验收

- 打开 `https://<WEB_ORIGIN>`，能注册/登录。
- 打开 `https://<ADMIN_ORIGIN>`，用第 5 步的管理员账号登录，能看到用户列表。
- 用 CLI 走通一次部署，然后访问生成的项目域名：

```bash
pnpm cli -- login
cd 一个静态站点目录
vnext deploy
```

- `pnpm check:cf` 通过。

更多细节见 [`doc/07_运行部署与资源.md`](doc/07_运行部署与资源.md)、
[`doc/05_CLI与部署流程.md`](doc/05_CLI与部署流程.md) 和
[`doc/08_验收与交接.md`](doc/08_验收与交接.md)。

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
- 前端 `apps/admin` 与 `apps/web` 的 `.env.production` 属于本地部署配置，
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
