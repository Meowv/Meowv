# 部署产物

发布项目为 `src/Meowv.Api.Host/Meowv.Api.Host.csproj`，可执行文件沿用 `Meowv.Api`（Windows 为 `Meowv.Api.exe`）。只有一个宿主进程，四个模块随同一个发布包交付。

发布包使用 .NET 10 框架依赖单文件。公共配置 `appsettings.json` 与程序并列，包含 FFmpeg 时同时附带 `SOURCE.txt`。本机开发配置、SQLite 和私有运行数据由内容根目录维护，排除在发布包之外。生产管理密钥通过环境变量提供。

发布命令、FFmpeg 查找规则、目标 RID 和 Windows 服务设置见 [README](../README.md#发布)。

## Studio 反向代理

将 `/setup`、`/docs` 和 `/api/` 下的请求交给 API 宿主，并保留原始路径、`Host` 和可信代理转发头。`/docs` 需要在 Studio 的 SPA 路由回退之前命中代理配置。

Chat 的 `/api/v1/chat/` 需要 WebSocket 转发。在 `location ^~ /api/` 内配置 `location ~ ^/api/v1/chat/`，设置 HTTP/1.1、`Upgrade` 和 `Connection` 请求头，并保留原始路径。
