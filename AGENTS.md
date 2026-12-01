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
