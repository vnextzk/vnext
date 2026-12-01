# vnext CLI 与部署流程

CLI 入口为 `apps/cli/src/index.ts`，包名 `@vnxt/cli`，bin 为 `vnext`。

## 命令

当前命令：

```text
vnext login
vnext logout
vnext whoami
vnext deploy [path]
vnext link [project-id]
vnext projects [--json]
vnext status [--json]
vnext open [--dashboard]
vnext help
vnext --version
```

根目录开发入口：

```bash
pnpm cli -- login
pnpm cli -- deploy dist
pnpm cli -- projects --json
```

## 配置文件

全局配置：

```text
~/.vnext/config.json
```

保存：

- `token`
- `api_base_url`
- `web_origin`
- `user`

项目配置：

```text
.vnext/config.json
```

保存：

- `project_id`
- `project_name`
- `output_dir`
- `build_command`
- `url`

CLI Token 优先级：

1. `VNEXT_TOKEN`
2. `~/.vnext/config.json`

API 地址默认值：

```text
https://api.vnext.cc
```

Web 地址默认值：

```text
https://vnext.cc
```

## 登录流程

```text
vnext login
-> POST /api/cli/device-authorizations
-> 打开 https://vnext.cc/cli/authorize?code=XXXX
-> 用户在 Web 端登录并批准
-> CLI 轮询 POST /api/cli/device-authorizations/token
-> 写入 ~/.vnext/config.json
```

## 部署流程

```text
vnext deploy
-> 读取 token
-> 解析 artifact path
-> 必要时运行本地 build
-> 创建或读取项目 .vnext/config.json
-> POST /api/projects/:project_id/deployments
-> PUT 上传到 R2 预签名 URL
-> POST /api/deployments/:deployment_id/complete-upload
-> 轮询 GET /api/deployments/:deployment_id
-> 成功后写入项目 URL
```

## Artifact 解析规则

- 显式 path 优先：`vnext deploy ./dist`。
- 未传 path 时，优先使用项目配置中的 `output_dir`。
- 否则自动识别 `dist`、`build`、`out`、`.output/public`。
- 如果未发现静态输出目录且没有 `--no-build`，CLI 会根据 lockfile 推断包管理器并运行 build。
- 文件部署支持 `.html` 和 `.zip`。
- 目录部署必须包含 `index.html`，CLI 会打包为 ZIP。

## 部署状态流

API 创建部署后状态为 `uploading`。上传完成后：

```text
uploading
-> pending
-> validating
-> deploying
-> success
```

失败可能落到：

```text
failed
validation_failed
deploy_failed
route_check_failed
```

路由探测暂时失败时，deploy consumer 会保持 `deploying` 并交给 route maintenance 重试。

## Deploy consumer 校验

代码中的主要校验：

- 上传对象必须存在。
- 上传大小必须和创建部署时一致。
- SHA-256 必须匹配。
- ZIP 路径不能穿越。
- 必须存在 `index.html`。
- 文件数量、未压缩总大小、单文件大小受套餐和 `deploy.limits` 限制。
- 可配置 `BLOCKED_CONTENT_TERMS` 扫描 HTML/JS/JSON。

## 队列选择

API 根据用户套餐和文件大小选择部署队列：

- `vnext-deploy`
- `vnext-deploy-pro`
- `vnext-deploy-large`

大文件阈值由 `LARGE_DEPLOY_THRESHOLD_BYTES` 控制，当前配置为 `20971520`。
