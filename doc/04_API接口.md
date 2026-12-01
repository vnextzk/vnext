# vnext API 接口

API 入口为 `apps/api/src/index.ts`，服务路径统一以 `/api` 开头。

## 响应 envelope

成功：

```json
{
  "ok": true,
  "data": {},
  "request_id": "req_xxx"
}
```

失败：

```json
{
  "ok": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message.",
    "details": {}
  },
  "request_id": "req_xxx"
}
```

错误码定义在 `packages/shared/src/errors.ts`。

## 认证方式

- Web 用户：`vnext_session` Cookie。
- CLI：`Authorization: Bearer <cli_token>`。
- Admin：`vnext_admin_session` Cookie。
- Admin 初始化或应急入口还使用 `ADMIN_SETUP_TOKEN` 相关流程。

## 公共接口

| Method | Path | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | API 健康检查 |
| `GET` | `/api/status` | 平台状态、维护模式 |
| `GET` | `/api/community-entry` | 社群入口配置，返回 QQ 群和 Discord 邀请链接 |
| `GET` | `/api/plans` | 套餐列表 |

`/api/community-entry` 响应数据：

```json
{
  "discord_invite_url": "https://discord.gg/...",
  "qq_group_url": "https://qm.qq.com/..."
}
```

## 用户认证

| Method | Path | 说明 |
| --- | --- | --- |
| `GET` | `/api/auth/pow/challenge` | 获取 PoW challenge |
| `POST` | `/api/auth/register/start` | 开始注册，创建 pending registration 并发送验证码 |
| `POST` | `/api/auth/register/complete` | 完成注册，创建用户、Session 和 CLI Token |
| `POST` | `/api/auth/login` | 用户登录 |
| `POST` | `/api/auth/password-reset/send-email` | 发送密码重置验证码 |
| `POST` | `/api/auth/password-reset/complete` | 完成密码重置 |
| `GET` | `/api/auth/me` | 返回当前用户或 `null` |
| `POST` | `/api/auth/logout` | 登出并撤销 Session |
| `GET` | `/api/auth/oauth/:provider/start` | GitHub/Google OAuth 开始 |
| `GET` | `/api/auth/oauth/:provider/callback` | GitHub/Google OAuth 回调 |

## 账户

需要用户认证。

| Method | Path | 说明 |
| --- | --- | --- |
| `GET` | `/api/account/me` | 当前账户详情 |
| `GET` | `/api/account/cli-token` | 查看 CLI Token |
| `POST` | `/api/account/cli-token/reset` | 重置 CLI Token |
| `POST` | `/api/account/password` | 修改密码 |
| `POST` | `/api/account/redeem-code` | 使用兑换码 |

## CLI 设备授权

| Method | Path | 说明 |
| --- | --- | --- |
| `POST` | `/api/cli/device-authorizations` | 创建设备授权，返回 device code 和 user code |
| `POST` | `/api/cli/device-authorizations/token` | CLI 轮询换取 token |
| `GET` | `/api/cli/device-authorizations/:user_code` | Web 端查看待授权信息 |
| `POST` | `/api/cli/device-authorizations/:user_code/approve` | Web 端批准授权 |

## 项目

需要用户认证。

| Method | Path | 说明 |
| --- | --- | --- |
| `POST` | `/api/projects` | 创建项目 |
| `GET` | `/api/projects` | 项目列表 |
| `GET` | `/api/projects/:project_id` | 项目详情 |
| `PATCH` | `/api/projects/:project_id` | 修改项目名称 |
| `POST` | `/api/projects/:project_id/offline` | 下线项目 |
| `POST` | `/api/projects/:project_id/online` | 上线项目 |
| `PUT` | `/api/projects/:project_id/custom-subdomain` | 设置或清除自定义子域名 |
| `DELETE` | `/api/projects/:project_id` | 删除项目 |
| `GET` | `/api/projects/:project_id/domains` | 自定义域名列表 |
| `POST` | `/api/projects/:project_id/domains` | 添加自定义域名 |
| `DELETE` | `/api/projects/:project_id/domains/:domain` | 删除自定义域名 |
| `POST` | `/api/projects/:project_id/domains/:domain/verify` | 验证自定义域名状态 |

## 部署

需要用户认证。

| Method | Path | 说明 |
| --- | --- | --- |
| `POST` | `/api/projects/:project_id/deployments` | 创建部署并返回 R2 上传 URL |
| `POST` | `/api/deployments/:deployment_id/complete-upload` | 确认上传完成并入队 |
| `GET` | `/api/deployments/:deployment_id` | 部署详情 |
| `GET` | `/api/projects/:project_id/deployments` | 项目部署历史 |
| `POST` | `/api/projects/:project_id/rollback` | 回滚到指定成功部署 |

创建部署请求由 `createDeploymentSchema` 约束：

```json
{
  "source": "cli",
  "artifact_type": "zip",
  "filename": "dist.zip",
  "file_size": 1024,
  "sha256": "64位hex"
}
```

## 账单

| Method | Path | 说明 |
| --- | --- | --- |
| `POST` | `/api/billing/checkout` | 创建支付订单 |
| `GET` | `/api/billing/orders/:orderId` | 查询订单 |
| `GET` | `/api/billing/zpay/notify` | ZPay 通知回调 |

## 消息、公告、统计

| Method | Path | 说明 |
| --- | --- | --- |
| `GET` | `/api/announcements/active` | 当前有效公告，匿名可访问，返回 `announcement` 以及用于前端本地过滤的 `announcements` 候选列表 |
| `POST` | `/api/announcements/:announcementId/read` | 标记公告已读，仍要求登录；Web 弹窗展示改用浏览器本地已读状态 |
| `GET` | `/api/messages` | 站内信列表 |
| `GET` | `/api/messages/unread-count` | 未读数量 |
| `POST` | `/api/messages/:messageId/read` | 标记单条已读 |
| `POST` | `/api/messages/read-all` | 全部已读 |
| `DELETE` | `/api/messages/:messageId` | 删除收件箱内消息 |
| `GET` | `/api/projects/:project_id/stats` | 项目统计 |
| `GET` | `/api/projects/:project_id/logs` | 项目日志聚合 |
| `POST` | `/api/site/traffic` | 网关或客户端流量上报 |

## 管理后台 API

管理路由挂载在 `/api/admin`。

| Method | Path | 说明 |
| --- | --- | --- |
| `POST` | `/api/admin/setup` | 初始化管理员 |
| `POST` | `/api/admin/login` | 管理员登录 |
| `POST` | `/api/admin/logout` | 管理员登出 |
| `GET` | `/api/admin/me` | 当前管理员 |
| `GET` | `/api/admin/dashboard/stats` | 管理首页统计 |
| `GET` | `/api/admin/console/stats` | 控制台统计 |
| `GET` | `/api/admin/users` | 用户列表 |
| `GET` | `/api/admin/users/:user_id` | 用户详情 |
| `PATCH` | `/api/admin/users/:user_id/plan` | 调整用户套餐 |
| `PATCH` | `/api/admin/users/:user_id/status` | 调整用户状态 |
| `GET` | `/api/admin/plans` | 套餐配置 |
| `PATCH` | `/api/admin/plans/:plan_id` | 修改套餐配置 |
| `GET` | `/api/admin/projects` | 项目列表 |
| `GET` | `/api/admin/projects/:project_id` | 项目详情 |
| `POST` | `/api/admin/projects/:project_id/ban` | 封禁项目 |
| `POST` | `/api/admin/projects/:project_id/unban` | 解封项目 |
| `DELETE` | `/api/admin/projects/:project_id` | 删除项目 |
| `GET` | `/api/admin/deployments` | 部署列表 |
| `GET/POST/PATCH/DELETE` | `/api/admin/redeem-codes*` | 兑换码管理 |
| `GET` | `/api/admin/redeem-code-uses` | 兑换码使用记录 |
| `GET` | `/api/admin/orders` | 订单列表 |
| `GET` | `/api/admin/payment-events` | 支付事件 |
| `GET` | `/api/admin/plan-entitlement-events` | 套餐权益事件 |
| `GET/POST/DELETE` | `/api/admin/messages*` | 站内信管理 |
| `GET/POST/PATCH` | `/api/admin/message-templates*` | 站内信模板管理 |
| `GET/POST/PATCH/DELETE` | `/api/admin/announcements*` | 公告管理 |
| `GET` | `/api/admin/audit-logs` | 审计日志 |
| `GET/PUT` | `/api/admin/settings/maintenance` | 维护模式 |
| `GET/PUT` | `/api/admin/settings/rate-limits` | 限流配置 |
| `GET/PUT` | `/api/admin/settings/deploy-limits` | 部署限制 |
| `GET/PUT` | `/api/admin/settings/registration` | 注册开关 |
| `GET/PUT` | `/api/admin/settings/community-entry` | 社群入口，配置简体中文 QQ 群和其他语言 Discord 邀请 |
