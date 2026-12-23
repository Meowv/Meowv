# API 运维指南

适用于本地运行和生产部署。接口详情以运行时 `/api/v1/system/docs`（JSON，含路径、方法与认证要求）、`/docs` 页面及源码为准，配置以 [appsettings.json](src/Meowv.Api.Host/appsettings.json) 为准。

## 配置与初始化

仓库根目录执行 `./run.sh api`，默认内容根为 `api/src/Meowv.Api.Host/`，可以通过 `MEOWV_API_CONTENT_ROOT` 指定其他根目录。直接运行时明确指定绝对内容根：

```bash
dotnet run --project api/src/Meowv.Api.Host -- --contentRoot /YOUR_CHECKOUT/api/src/Meowv.Api.Host
```

发布后默认以可执行文件所在目录为内容根。公共配置、环境配置及环境变量按宿主的 `Hosting/ApiConfiguration.cs` 加载；数据库和 FFmpeg 相对路径以内容根解析。

本地将私有配置写入被忽略的 `appsettings.Development.json`，生产使用环境变量或服务器受保护的配置。至少准备 `Security__BootstrapToken`（随机管理密钥，至少 32 字符）；按实际需求配置以下选项：

| 配置 | 用途 |
| --- | --- |
| `Server__Urls` | 监听地址 |
| `Storage__RootPath`、`ConnectionStrings__DefaultConnection` | 本地运行数据、SQLite |
| `Security__BootstrapToken` | 平台管理认证 |
| `Cors__AllowedOrigins__0` 等 | 精确来源白名单 |
| `Modules__Identity__Enabled` | 平台账户模块开关 |
| `Modules__Identity__Smtp__*` | 邮箱验证码 SMTP |
| `Modules__Identity__AvatarDirectory` | 头像文件目录，相对内容根 |
| `Modules__Identity__FFmpeg__Path` | 头像编码；留空时用程序目录或 PATH 中的 ffmpeg |
| `Modules__MeowvOS__Enabled` | OS 模块开关 |
| `Modules__Chat__Enabled` | Chat 模块开关 |
| `Modules__Camera__Enabled`、`Modules__Camera__FFmpeg__Path` | 摄像头与 FFmpeg |
| `Modules__Camera__SessionKey` | 启用摄像头时必填；独立的 32 字节随机密钥（Base64） |
| `Modules__Music__Enabled` | 音乐模块开关 |
| `Modules__Music__Providers__*` | QQ 音乐相关能力 |
| `Logging__File__Enabled` | 按天文件日志开关，默认开启 |
| `Logging__File__Directory` | 日志目录，相对内容根，默认 `logs`（程序根目录下） |
| `Logging__File__RetentionDays` | 日志保留天数，默认 14；`0` 不清理 |

文件日志由 Serilog 写入 `logs/meowv-api-yyyyMMdd.log`（本地日期，跨天自动切换），`Logging__LogLevel__*` 同时约束控制台与文件；目录不可写时退回仅控制台输出，不影响服务启动。

不要将实际凭据放入命令行、README、Git 或日志。启用所需模块后打开 `/setup`，输入管理密钥；按模块需要初始化云会话、完成用户授权或检查运行状态。已有用户授权和云会话不应在升级时重置。

- **平台管理**：`X-Api-Bootstrap-Token`，Chat 管理也使用此密钥。
- **平台用户**：Identity 浏览器会话（`__Secure-meowv_session`），聊天复用此会话。没有通用授权码；业务授权一律为用户身份加模块自有白名单。
- **匿名可读**：音乐目录等公开数据；VIP 播放需有效用户会话及该用户的 VIP 授权；摄像头默认拒绝，需登录且在摄像头授权名单内。
- **会话失效**：注销、账户删除与授权撤销经会话失效通知即时清理相关播放票据并断开对应聊天连接。

实际要求以运行时 `/api/v1/system/docs` 为准。

## 模块维护

### Identity

平台统一身份，拥有 `identity_users`、`identity_sessions`、`identity_login_challenges`。接口前缀为 `/api/v1/identity`：验证码登录、会话注销、本人资料与头像、账户注销，以及 `/identity/admin/users`、`/identity/admin/stats` 管理查询。登录会话 Cookie 为 `__Secure-meowv_session`，仅服务端保存会话哈希；注销、过期与账户删除都会广播会话失效，下游据此撤销派生的票据。

生产网页与 API 使用同一 HTTPS origin，反向代理保留 Host 和可信 HTTPS 转发头。写请求要求同源 `Origin`，Cookie 不承担 CSRF 校验。头像目录默认 `identity/user-assets`，按用户隔离；账户删除时同步清理。升级保留现有数据库与头像目录，不自动重置。

### MeowvOS

`/api/v1/os` 只承载桌面数据与外部内容：布局、偏好、收藏夹、天气、壁纸与趋势。布局及偏好按平台用户身份隔离，写入使用 `If-Match` 版本，冲突返回 `409 revision_conflict`。账户与会话由 Identity 负责，`/api/v1/os/setup/stats` 只返回桌面数据统计。

收藏夹内置种子为 [`preset-catalog.json`](src/Modules/Meowv.Api.MeowvOS/Catalog/preset-catalog.json)。运行目录为内容根下 `data/meowvos/preset-catalog.json`；首次访问会初始化，已有运行文件保留。日常修改运行目录文件即可，不必重新发包：

1. 备份运行文件，在同一目录编辑临时 JSON。
2. 保持分类 UUID、站点 ID 唯一，站点 URL 使用 HTTP(S)；修改标题和排序时保留 ID。分类图标使用前端内置名称，站点图标为空时按网址取 favicon。
3. 校验 JSON 后原子替换。服务按内容哈希检查并切换快照，错误时保留上一份有效目录；新进程首次读到无效文件时使用内置种子。
4. 刷新窗口，检查分类、搜索及添加；有问题原子恢复备份。

查询及重载规则见 [`CatalogService.cs`](src/Modules/Meowv.Api.MeowvOS/Catalog/CatalogService.cs) 和 [`CatalogSource.cs`](src/Modules/Meowv.Api.MeowvOS/Catalog/CatalogSource.cs)。

天气、Bing 每日壁纸、微博趋势等匿名接口由 OS 模块负责。天气定位可选内容根下的 `data/meowvos/ip2region.xdb`，文件由环境提供；替换后重启。使用可信代理后的连接地址，不依赖用户提供的任意转发头。上游不可用时按当前缓存/回退规则处理，不能将旧数据当作实时数据。天气数据来源及许可参见 [Open-Meteo](https://open-meteo.com/en/license)。

### Music

音乐目录、歌词、推荐、榜单与来源列表匿名可读，未登录也能拿到完整曲目元数据。普通曲目直接返回播放地址；VIP 曲目返回 `403 vip_required`，需登录并在 `/setup` 授权该用户后才可解析。已下发的第三方媒体地址遵循上游有效期。

- `Modules__Music__Providers__QQMusicSkillApiKey`：账号推荐能力的密钥。
- `Modules__Music__RollingRecommendationsEnabled=true`：滚动候选池；预热、缓存和分页以当前实现为准。
- `Modules__Music__Providers__QQMusicMemberEnabled=true`：按需开启会员播放。
- `Modules__Music__Providers__QQMusicSessionKey`：用于加密 QQ 会话的 32 字节随机密钥（Base64），由部署环境保存，重启沿用。

在 `/setup` 通过 QQ 音乐 App 扫码绑定后，在「用户账户」中按邮箱选择账户授予 VIP 播放权限；重复授予与重复撤销均幂等，目标账户不存在时返回 `404`。授权只控制 VIP 曲目，普通曲目不受影响，逐曲权限检查与下发前的会话复查始终保留。账户删除会级联清理该用户的 VIP 授权。不要直接改数据库。丢失会话密钥需要重新绑定。关闭会员播放不等于清除保存的会话；需要清除时使用管理页退出 QQ 音乐。部署主机需能访问相关 HTTPS、扫码 WebSocket 与 CDN。

### Chat

启用 Identity 和 MeowvOS 后，设 `Modules__Chat__Enabled=true`，将网页的精确 Origin 加入 `Cors__AllowedOrigins`。生产使用同源 HTTPS，代理须保留 Host、可信协议头及 WebSocket Upgrade，CSP 需允许同源 WebSocket。聊天写请求与 Hub 必须匹配同源白名单，非 Hub 写请求另带 `X-Chat-Request: 1`。

- 仅健康检查可匿名访问。登录后可读取 `/api/v1/chat` 下的 `/status`、`/participants`、`/messages` 及 `/messages/{id}/context`。消息 ID 与游标是十进制字符串，`beforeId`、`afterId` 二选一。
- SignalR 直接用 WebSocket 连接 `/api/v1/chat/hub?userId={id}`。用户 ID 只校验账号一致性，作者由服务端会话确定。调用 `SendMessage(clientMessageId, content, replyToId, mentions)`，重试沿用同一 UUID。提交后按序广播 `message.created`、`message.deleted`、`message.restored`。在线资料变化触发 `presence.changed`。通过 `MaxConnectionsPerUser` 约束每人连接数，通过 `BlockedContentTerms` 配置正文过滤。
- 名字来自已同步的 `displayName`，缺省取平台公开称呼。登录成员通过 `/participants/{id}/avatar` 读取在线成员或消息作者的自定义 PNG。接口不返回邮箱、私有文件路径或第三方头像地址。账号删除会撤销会话并移除头像，已发送的公共消息和发送时的昵称快照按消息保留策略处理。
- 管理接口要求平台管理密钥。对 `/admin/messages/{id}` 执行 DELETE 标记删除，POST 到其 `/restore` 恢复。DELETE 加 `permanent=true` 会永久清除。操作写入管理审计。消息自动清理默认关闭，启用 `Modules__Chat__MessageCleanupEnabled=true` 后按 `RetentionDays` 及批次设置处理。诊断日志不得记录正文和凭据。

新项目采用共享 SQLite 中 Chat 版本 2 的初始结构，消息作者、提及及发送去重均使用平台用户 ID。旧访客会话接口已移除。若库里已有 Chat 版本 1，模块拒绝初始化并保留原表，不自动转换作者或清库。上线前备份共享库，需回退时先关闭 Chat 并核对应用与数据库版本，避免覆盖其他模块的新数据。

### Camera

摄像头模块需有效云会话与包含所需编码能力的 FFmpeg；FFmpeg 不再自动下载或随发布包分发，需通过 `Modules__Camera__FFmpeg__Path`、程序目录或系统 PATH 提供。通过 `/setup` 初始化、重检或重置；`/api/v1/camera/health` 检查模块就绪。默认拒绝：设备目录、播放会话与云台指令都要求有效用户会话，且该用户在 `camera_user_grants` 中；授权在 `/setup` 的「用户账户」中授予或撤销。

媒体流依赖短期播放票据。票据绑定用户、会话、授权版本与上游会话版本，空闲 10 分钟或签发满 60 分钟失效；注销、撤销授权、切换小米账号都会使旧票据失效，不应复用旧地址。云台指令额外要求当前浏览器会话持有该设备、当前授权版本和当前流实例的有效观看票据。

HLS 快速档：`Modules__Camera__Media__FastHlsEnabled=true`（约 1 秒切片、至少三个完整切片、累计约 3 秒才就绪）；设为 false 即恢复约 2 秒切片、至少 6 秒累计缓冲。继续使用既有 FFmpeg 与 HTTPS API；不需要额外媒体网关或公网媒体端口。

#### 小米云会话加密

仅启用 Camera 时需要 `Modules__Camera__SessionKey`。由部署密钥管理系统生成和保管，重启沿用，不复用管理密钥或 QQ 密钥，不与数据库、数据库备份同存。会话使用 AES-256-GCM，封包版本为 1；缺少密钥或无法解密时 Camera 初始化失败，不清空原会话。仅切换配置不能恢复已丢失的密钥。

更换密钥前先在 `/setup` 退出小米账号清除会话，再替换 `SessionKey` 并重启，然后重新登录；否则旧密文无法解密，模块会初始化失败。停止服务、替换程序和备份/恢复数据库时保持停机，不混跑新旧实例；恢复密文备份需匹配其密钥。共享库整库回退可能丢失其他模块的新写入；若已恢复业务写入，先完成差异核对和恢复计划，勿直接覆盖。不要输出会话内容，按受保护数据的保留策略处置备份与磁盘快照并核查代理及日志脱敏。

## 发布与运行数据

从仓库根目录执行：

```bash
./build.sh api                        # 默认 win-x64
./build.sh api --rid linux-x64
```

独立发布可在 `api/` 下执行：

```bash
bash scripts/publish.sh --rid osx-arm64
```

每个 RID 的产物是独立目录，包含 `Meowv.Api`（Windows 为 `.exe`）和公共 `appsettings.json`。应用为框架依赖的压缩单文件，目标环境需 .NET 10 运行时；FFmpeg 不再自动下载或随产物分发，需在运行环境通过配置或 PATH 提供。

发布脚本不携带私有开发配置、数据库或运行数据。生产建议将 SQLite、私有文件和用户资源放在独立持久化目录，并连同密钥和必要配置安全备份。升级使用根目录 `./deploy.sh api`（服务名由脚本 `DEFAULT_API_SERVICE` 或 `API_SERVICE` 指定），流程见 [DEVELOPMENT.md](../DEVELOPMENT.md)：自动暂存上传、停止服务、备份并替换程序、启动及健康检查，失败时回滚上一版。已有数据库 schema 不兼容时由明确迁移方案处理，不自动覆盖；部署流程不能替代完整备份。

## Windows NSSM 服务示例

在管理员终端执行，路径按实际部署位置调整，NSSM 已加入 PATH：

```powershell
nssm install Meowv.Api "<API部署目录>\Meowv.Api.exe"
nssm set Meowv.Api AppDirectory "<API部署目录>"
nssm set Meowv.Api AppEnvironmentExtra "DOTNET_ENVIRONMENT=Production" "ASPNETCORE_ENVIRONMENT=Production" "ASPNETCORE_URLS=http://localhost:5000"
nssm set Meowv.Api Start SERVICE_AUTO_START
nssm edit Meowv.Api
```

在 NSSM Environment 中保留已有条目，另行配置 `Security__BootstrapToken`、数据库、SMTP 等所需私有值；不要勾选 Replace default environment。保存后 `nssm start Meowv.Api`。首次部署另行准备生产公共配置（根 deploy 不上传 appsettings）。升级建议使用根目录 `./deploy.sh api`；手工升级时使用 `nssm stop Meowv.Api`，备份并替换发布文件后重新启动。部署流程见 [DEVELOPMENT.md](../DEVELOPMENT.md)。

## 检查

- 编译检查：在 `api/` 下执行 `dotnet build Meowv.Api.slnx`，使 SDK 选择遵循此目录下的 [`global.json`](global.json)。
- `/api/v1/system/health/live` 检查宿主存活；`/api/v1/system/health/ready` 和 `/api/v1/system/modules` 检查模块状态。
- `/api/v1/system/docs` 核对实际注册的端点路径、方法与认证要求；`/setup` 核对配置及初始化状态。
- 实际验证当前启用模块的关键操作；检查日志时脱敏，不将宿主存活等同于业务就绪。
