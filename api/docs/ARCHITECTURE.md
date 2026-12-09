# API 架构

API 以一个 ASP.NET Core 进程运行。宿主负责装配，四个产品模块各自处理自己的业务和数据。方案采用功能切片，改一个功能时可以从同一个目录找到端点、服务和模型。

| 项目 | 职责 |
| --- | --- |
| `Meowv.Api.Host` | 启动与请求管道，公共授权码、健康、模块目录、初始化和文档 |
| `Meowv.Api.Infrastructure` | 公共认证、SQLite 连接与迁移、请求追踪、异常响应、模块状态 |
| `Meowv.Api.MeowvOS` | Identity、Workspace、Catalog、Weather、Trending、Wallpapers 和管理统计 |
| `Meowv.Api.Music` | Catalog、Playback、Lyrics、Recommendations、Charts、Devices 及音乐提供商 |
| `Meowv.Api.Chat` | Guests、Messages、Presence、Moderation 和 SignalR |
| `Meowv.Api.Camera` | Devices、Playback、Streaming、PTZ、小米云及协议实现 |

业务模块位于 `src/Modules/`。依赖方向是 Host → 模块和 Infrastructure，模块 → Infrastructure。基础设施只认识模块注册信息，通过端点元数据决定是否检查就绪状态。宿主在路由、CORS 和限流之后检查模块状态，再执行模块管道、认证、授权与端点绑定。业务模块公开一个静态注册类，内部类型对生产程序集不可见。项目各自维护框架全局导入，NuGet 版本集中在 `Directory.Packages.props`。

每个模块通过 `Add…Module` 登记配置、服务、源生成 JSON 和运行状态，通过 `Map…Module` 注册路由。业务端点使用 Minimal API，聊天室保留 SignalR。普通 HTTP 端点统一加入 v1 路由组。管理 API 共用系统管理策略，服务间直接调用本模块的业务服务。

## 生命周期与错误

模块报告 `disabled`、`initializing`、`ready`、`degraded`、`faulted`、`stopping`。请求按端点需要的能力检查状态。公开内容与模块诊断可以在其他能力故障时继续响应。宿主存活由 `/api/v1/system/health/live` 表达，就绪由 `/api/v1/system/health/ready` 表达。就绪响应附带各业务模块状态，部署可以单独监控可选模块。

公共授权码、管理密钥和四类业务访问凭据各有独立策略。HTTP 错误通过公共 Problem Details 输出稳定错误码和追踪 ID。

聊天室由访客和消息 Store、初始化器、维护 Worker 与 SignalR 广播 Worker 组成。音乐推荐由候选池维护状态，刷新 Worker 根据近期请求触发。摄像头运行时负责本模块资源的启动和释放。后台任务由 .NET 托管，并按需要启用。

验证入口检查项目引用、命名空间、唯一的 v1 路由、JSON 源生成、配置清单和当前 SQLite 表结构。执行方式见 [README](../README.md#脚本与验证)。

外部契约见 [API](API.md)，数据归属见 [数据库](DATABASE.md)，产物说明见 [部署](DEPLOYMENT.md)。
