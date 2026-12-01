# vnext 文档目录

本目录按当前代码重新整理。文档以代码和配置为准，不再保留历史规划、页面生成稿和重复产品说明。

## 文档清单

| 文件 | 作用 | 主要代码依据 |
| --- | --- | --- |
| `01_产品范围.md` | 产品定位、支持边界、当前已实现模块 | `apps/*`, `packages/shared` |
| `02_系统架构.md` | Monorepo、Cloudflare 链路、各应用职责 | `package.json`, `turbo.json`, `apps/*/wrangler.toml` |
| `03_数据模型.md` | D1 表结构、KV/R2/Queue/DO 数据边界 | `packages/shared/src/db/schema.ts` |
| `04_API接口.md` | 当前 API 路由、认证方式、响应格式 | `apps/api/src/index.ts`, `apps/api/src/routes/*` |
| `05_CLI与部署流程.md` | CLI 命令、配置文件、ZIP 上传部署状态流 | `apps/cli/src/index.ts`, `apps/deploy-consumer/src/index.ts` |
| `06_前端与管理后台.md` | 用户端和管理端页面、路由、API 接入 | `apps/web/src`, `apps/admin/src` |
| `07_运行部署与资源.md` | 本地命令、Cloudflare 资源、secrets、部署顺序 | `package.json`, `wrangler.toml` |
| `08_验收与交接.md` | 当前能力、验证清单、继续开发注意事项 | 以上全部 |
| `09_功能盘点与路线图.md` | 已实现功能、缺口和新增功能优先级 | `apps/*`, `packages/shared` |
| `10_埋点与漏斗统计技术方案.md` | 启动期埋点、激活漏斗、D1 表和后台报表方案 | `apps/api`, `apps/web`, `apps/admin`, `apps/*consumer` |

## 维护原则

- 文档只描述当前代码已经实现或配置中明确存在的能力。
- 业务事实优先级：代码 > Wrangler 配置 > migration/schema > 文档。
- 新增 API、表、页面、Worker binding 时，同步更新对应文档。
- 历史里程碑、旧方案和页面生成提示不再单独保留。
