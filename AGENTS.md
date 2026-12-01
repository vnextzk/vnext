<!-- vnext:start -->
## Deploy with vnext

Only the docs site is deployed with vnext. Do not use `vnext deploy` for API,
admin, web, gateway, or consumer changes; those targets are deployed on
Cloudflare.

- Project ID: `p_gr5q3l8bv049`
- Config: `.vnext/config.json`
- Target: `apps/docs/build`
- Deploy docs only: `vnext deploy`

## Deploy with Cloudflare

- API Worker: `pnpm --filter @vnext/api run deploy`
- Gateway Worker: `pnpm --filter @vnext/gateway run deploy`
- Deploy consumer Worker: `pnpm --filter @vnext/deploy-consumer run deploy`
- Maintenance consumer Worker: `pnpm --filter @vnext/maintenance-consumer run deploy`
- Admin Pages: build `apps/admin`, then deploy `apps/admin/dist` to Cloudflare
  Pages project `vnext-admin`
- Web frontend: build `apps/web`, then deploy `apps/web/dist` to Cloudflare
  Pages project `vnext-web`

<!-- vnext:end -->

## 开放源代码版本备注

> 上面 `vnext:start` / `vnext:end` 之间的内容由 `vnext deploy` 自动重写，
> 所以需要长期保留的说明请写在这个区块之外。

- 本仓库是 vnext 的开源版本。公开仓库里不含任何真实的 Cloudflare 资源 ID、
  账号 ID、Zone ID 和 vnext (Project ID)，全部是 `<your-...>` 占位符。
  部署前必须先在 `apps/*/wrangler.toml` 填自己的值，见根目录 `README.md`。
- `AGENTS.md` 里的 Project ID `p_gr5q3l8bv049` 只是示例，`vnext` 命令
  会读取本地的 `.vnext/config.json`，所以对 AI/协作者没有实际影响。
- 前端 `apps/admin`、`apps/web` 的 `.env.production` 是本地部署配置，不属于版本控制。
- 项目只保留生产环境，不使用 Cloudflare 的 `staging` 环境（无 `[env.staging]` 段、
  无 `deploy:staging:*` 脚本）。
- AI 相关能力（公告本地化、翻译等）依赖 `RESEND_API_KEY`、
  `GITHUB_CLIENT_SECRET`、`GOOGLE_CLIENT_SECRET` 等 secret，
  用 `wrangler secret put` 配置，不要写进配置文件。
