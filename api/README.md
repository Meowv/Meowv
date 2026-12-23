# Meowv API

基于 .NET 10、ASP.NET Core Minimal API 和 SQLite 的模块化后端，为 MeowvOS、音乐客户端及其他联网能力提供服务。

## 结构

| 项目 | 职责 |
| --- | --- |
| `Meowv.Api.Host` | 宿主、系统入口、模块装配及 HTTP 管线 |
| `Meowv.Api.Infrastructure` | 公共认证、身份契约、存储及基础设施 |
| `Meowv.Api.Identity` | 平台账户、邮箱验证码会话、资料与头像 |
| `Meowv.Api.MeowvOS` | 桌面布局与偏好、收藏夹、天气、壁纸及趋势 |
| `Meowv.Api.Music` | 音乐目录、推荐、歌词与取流；VIP 按用户授权 |
| `Meowv.Api.Chat` | 平台用户公共聊天室、SignalR、消息及管理 |
| `Meowv.Api.Camera` | 小米摄像头设备、预览、媒体流及云台控制；默认拒绝 |

解决方案为 `Meowv.Api.slnx`；宿主入口见 [`Program.cs`](src/Meowv.Api.Host/Program.cs)，模块位于 `src/Modules/`。各业务模块保持独立，宿主负责装配。

## 运行

安装 [`api/global.json`](global.json) 要求的 .NET SDK，按 [运维指南](OPERATIONS.md) 准备本地配置。在仓库根目录执行：

```bash
(cd api && dotnet build Meowv.Api.slnx)
./run.sh api
```

- 服务：`http://localhost:5000`
- `/setup`：系统与模块初始化、管理（浏览器页面）
- `/docs`：接口目录页面；机器可读清单为 `/api/v1/system/docs`（JSON，含路径、方法与认证要求）
- `/api/v1/system/modules`：已加载模块与接口清单（JSON）
- `/api/v1/system/health/live`：宿主存活
- `/api/v1/system/health/ready`：就绪及模块状态

配置基准为 [appsettings.json](src/Meowv.Api.Host/appsettings.json)，认证和数据契约以源码及运行时 `/api/v1/system/docs` 为准。不要使用真实凭据作为示例。

## 发布

```bash
./build.sh api                    # win-x64
./build.sh api --rid linux-x64
```

产物汇总至 `build/meowv.com/api/<RID>/`。配置、数据库、外部工具（如 FFmpeg）、Windows 服务及模块运维见 [OPERATIONS.md](OPERATIONS.md)；架构规则见 [AGENTS.md](AGENTS.md)。
