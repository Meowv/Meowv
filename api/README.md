# Meowv.Api

基于 .NET 10 / ASP.NET Core 的统一后端，提供公共授权、健康检查、接口目录、小米摄像头模块、匿名公共聊天室和 Studio 账号/桌面布局。Studio 通过 API 访问账号、布局、设备目录、实时预览和云台控制。

| 目录 | 职责 |
| --- | --- |
| `src/Meowv.Api/` | 唯一 HTTP 宿主与组合根，保留程序集名 `Meowv.Api` |
| `src/Meowv.Api.SharedKernel/` | 跨模块契约、模块元数据、授权码契约与 `CallerContext` |
| `src/Meowv.Api.Platform/` | SQLite、配置、认证、模块宿主约定与 MVC/JSON 同步 |
| `src/Meowv.Api.Modules.*/` | 七个限界上下文，模块内分 `Api/Application/Domain/Infrastructure` |
| `scripts/` | 发布、FFmpeg 准备与运行时定向检查 |
| `tests/` | 定向检查、契约测试与架构约束测试 |

模块开发与修改边界见[协作指南](AGENTS.md)。

## 根目录与配置

开发根目录为 `src/Meowv.Api/`；发布后默认使用可执行文件所在目录。根目录直接存放 `appsettings.json`、本机 `appsettings.Development.json` 和 `api.db`。可用 `--contentRoot <绝对目录>` 或标准宿主环境变量指定其他根目录。数据库和 FFmpeg 的相对路径都以该根目录为基准，不受进程工作目录影响。

配置按下列顺序覆盖，修改后重启生效：

1. `appsettings.json`：可提交、可发布的普通配置，密钥字段留空。
2. `appsettings.{Environment}.json`：可选环境配置；开发环境使用 `appsettings.Development.json`，保存本机配置和开发密钥，不提交、不复制到构建输出或发布包。
3. 环境变量，分区用 `__` 表示。
4. 命令行参数。

按标准环境名加载配置，不额外加载 User Secrets。生产不加载 `appsettings.Development.json`，密钥通过环境变量提供。公共管理密钥需预先配置；缺少时启动校验失败，只提示配置项名称。应用授权码在初始化向导中生成，两者用途不同。

| 配置项 | 默认值 / 含义 |
| --- | --- |
| `ConnectionStrings:DefaultConnection` | `Data Source=api.db`；支持配置 SQLite 文件路径，统一连接工厂解析为绝对路径 |
| `Security:BootstrapToken` | 公共管理密钥，至少 32 字符；用于生成、轮换应用授权码，以及模块初始化与重绑 |
| `Cors:AllowedOrigins` | 精确 Origin 数组；默认空，按部署需要配置，不从其他环境继承本机 Origin |
| `Tools:FFmpeg:Path` | 可选 FFmpeg 路径；显式配置无效时不回退 |
| `Modules:XiaomiCamera:Enabled` | 默认 `true`；禁用时不初始化摄像头服务、创建摄像头表或检查 FFmpeg |
| `Modules:XiaomiCamera:MaxConcurrentStreams` | 默认 `2`，包括回收中的设备媒体流；同一设备共享容量 |
| `Modules:XiaomiCamera:Media:Profile` | 默认 `server`：最高 720p / 15 fps；`development`：最高 1080p / 25 fps；不会放大低分辨率视频 |

新安装可手动创建本机 `appsettings.Development.json`。下面均为占位符，须替换成独立生成的随机值；也可先禁用摄像头，仅使用公共功能：

```json
{
  "Security": { "BootstrapToken": "YOUR_RANDOM_MANAGEMENT_TOKEN_AT_LEAST_32_CHARACTERS" },
  "Cors": { "AllowedOrigins": ["http://127.0.0.1:4001", "http://localhost:4001"] },
  "Modules": { "XiaomiCamera": { "Enabled": false } }
}
```

需要摄像头时将 `Enabled` 改为 `true`，并准备包含 `libx264` 的 FFmpeg；查找顺序见[发布说明](#发布)。`Cors:AllowedOrigins` 只填写实际使用的前端 Origin，同域访问不需要跨域配置。

生产示例配置项名：`Security__BootstrapToken`、`ConnectionStrings__DefaultConnection`、`Tools__FFmpeg__Path`。Origin 数组使用 `Cors__AllowedOrigins__0` 等索引。不要通过命令行传递真实密钥，也不要打印配置转储。

## 启动与授权

仓库根目录执行 `./run.sh api`。本地启动配置使用 `Development`；根脚本显式指定项目内容根目录。直接启动可使用：

```bash
dotnet run --project api/src/Meowv.Api -- --contentRoot /YOUR_CHECKOUT/api/src/Meowv.Api
```

默认地址为 `http://localhost:5000`，启动参数可通过标准 `--urls` 覆盖。

打开 `http://localhost:5000/setup`，在统一初始化向导中输入一次公共管理密钥：首次使用自动生成服务级授权码，然后检查摄像头模块并引导账号登录或验证码验证；已有授权码和保存的云会话自动保留。浏览器会记住管理密钥，刷新页面自动恢复；点击「退出管理」后清除。音乐设备和 QQ 会员授权列表随页面加载。App 自动登记，管理员在音乐分区核对设备码和公钥指纹后激活；音乐分区还可手动强制刷新每日榜单快照。摄像头未启用或初始化失败时，系统授权仍可使用，页面显示模块状态并提供重新检查。

一个授权码通用于所有声明公共授权的模块，客户端使用 `Authorization: Bearer YOUR_ACCESS_CODE`。只读方法（`GET`、`HEAD`、`OPTIONS`）也接受 `?access_token=YOUR_ACCESS_CODE`，供播放器、`<video>`、图片标签等无法自定义请求头的场景使用；写操作必须走请求头。URL 中的凭据会进入访问日志、浏览器历史和 Referer，服务对这类响应附加 `Cache-Control: no-store` 与 `Referrer-Policy: no-referrer`，但仍不要把它放进可分享链接。服务只保存盐和 PBKDF2 哈希；已有授权码不会再次返回明文，遗失后只能在向导中手动轮换。轮换立即废止旧授权码，并使旧摄像头播放票据失效。切换小米账号单独确认，不轮换公共授权码。授权状态保存在共享数据库的 `auth_state` 中，不依赖摄像头开关或小米登录状态。管理密钥保存在当前浏览器的本地存储中，刷新页面后自动恢复；点击「退出管理」或密钥被服务拒绝时立即清除。

| 接口 | 授权与行为 |
| --- | --- |
| `GET /api/health` | 宿主匿名存活探针，不检查模块依赖 |
| `GET /api/modules` | 已装配模块及接口清单，不表示业务就绪 |
| `GET /api/docs` | 按模块查看接口路径、描述、请求方式和认证要求，支持搜索与筛选 |
| `GET /setup` | 统一初始化向导：系统授权码和摄像头登录，密钥保存在浏览器本地，退出管理时清除 |
| `GET /api/studio/setup/admin` | 管理密钥；查询是否已有可登录 Studio 管理员，初始化向导据此隐藏或显示创建表单 |
| `POST /api/auth/access-code` | `X-Api-Bootstrap-Token`；首次返回授权码，已存在时返回 `accessCode: null` |
| `POST /api/auth/access-code/rotate` | 同上；轮换所有模块共用的授权码 |
| `/api/xiaomi-camera/setup/...` | 同样使用 `X-Api-Bootstrap-Token`；小米账号登录、验证码验证和会话重置 |
| `GET /api/xiaomi-camera/health` | 摄像头就绪状态；未就绪 `503`，禁用时不注册 |
| `POST /api/music/devices/register` | 匿名设备登记，提交安装 ID、公钥、设备型号和 Android 版本。已激活设备按原安装 ID 自动换钥 |
| `GET /api/music/devices/status/{installationId}` | 匿名查询登记，已激活时返回仅本机可解的密文 |
| `GET /api/music/setup/devices` | 管理密钥，列出设备及审批状态 |
| `POST /api/music/setup/devices/{deviceId}/activate` | 管理密钥，激活设备。重新激活已撤销设备时签发新令牌，重复激活时沿用当前令牌 |
| `DELETE /api/music/setup/devices/{deviceId}` | 管理密钥，撤销设备，随后发起的音乐 API 鉴权返回 `401` |
| `DELETE /api/music/setup/devices/{deviceId}/record` | 管理密钥，删除已撤销设备记录。仍处于待激活或已激活的设备返回 `409` |
| `POST /api/music/admin/charts/refresh` | 管理密钥；强制刷新每日榜单快照，`/setup` 音乐分区可触发 |

公共管理接口有限流，超过额度统一返回 `429`，授权码响应及初始化页面禁止缓存。`/setup` 自动加载使用的读取接口（读取授权码、设备列表、小米登录状态）使用独立的 `setup-ui` 配额：每客户端 IP 每分钟 60 次；轮换授权码、激活、撤销及删除设备、摄像头登录与 QQ 扫码等写操作仍走原有 10 次/分钟的严格配额。宿主在限流前处理转发头，只信任本机 IPv4 / IPv6 回环代理的一跳 `X-Forwarded-For` 和 `X-Forwarded-Proto`；适用于仓库 Nginx 转发到 `127.0.0.1:5000` 的布局，其他来源的转发头不生效。普通业务通过标准认证 Scheme 校验 Bearer 授权码，缺失或错误返回 `401 access_code_unauthorized`，在业务参数绑定前拦截；管理密钥不代替应用授权码。通用授权码和公共管理密钥支持请求头与 `?access_token=` 两种载体，同一请求同时使用两种载体、URL 凭据用于写操作或参数重复出现时按无效凭据处理。摄像头管理接口位于 `/api/xiaomi-camera/setup/...`，公共授权码由 `/api/auth/...` 管理。

设备登记和状态查询是公共端点，按 IP 分别限制 5 次/分钟和 30 次/分钟。登记需要 32 位十六进制安装 ID、Base64url 编码的 RSA-2048 SPKI 公钥，待激活记录 24 小时过期，最多 1000 条待激活和 256 台已激活设备。重复登记相同公钥会返回当前状态。已激活设备凭原安装 ID 自动换钥，待激活设备换钥返回 `409 device_reapproval_required`，已撤销设备保留撤销状态。管理员激活前，在 `/setup` 对照 App 设置中的设备码和公钥指纹。服务端分配的 `deviceId` 用于管理操作和 QQ 会员授权，待激活记录过期后重新登记会分配新 `deviceId`。

音乐业务接口只接受 `Authorization: Bearer` 设备令牌。激活时保存令牌的 SHA-256 摘要与 RSA-OAEP 密文。为适配 Android 9 Keystore，OAEP 摘要与 MGF1 均用 SHA-1。生产 App 通过 HTTPS 领取密文。撤销会清空令牌摘要与密文。管理员可在 `/setup` 重新激活或删除已撤销的记录。重新激活时保留设备及设备码、签发新令牌，并需要重新授予 QQ 会员权限。删除时清除设备和对应的 QQ 授权记录，不保留永久拉黑记录；设备再次上线会以同一设备码重新登记为待激活。同一已激活设备重装或清数据后，若原安装 ID 一致，App 会自动换钥并领取新令牌，旧令牌立即失效，设备码、`device_id` 和现有 QQ 授权保留。服务端记录自动换钥事件，按 `deviceId` 可对照管理页排查。完整安装 ID 可用于恢复授权，应限制包含它的访问日志与管理数据的访问范围。v2 设备表会重建设备 schema，升级前需备份 `api.db`。撤销作用于后续 API 鉴权，已下发的第三方媒体地址和已缓冲音频仍遵循各自的有效期。旧 `music_device_tokens` 表保留为历史数据，旧令牌停止使用。

## 接口目录

打开 `http://localhost:5000/api/docs`，按模块查看当前注册的接口；可搜索模块名、路径、接口描述、请求方式和认证要求。目录只展示清单，不提供接口调用或调试功能。需要程序读取时，使用 `GET /api/modules`：每个模块包含 `name`、`description`、`endpoints`，接口包含 `path`、`description`、`methods`、`authorization`。`description` 取自端点注册时的 `.WithSummary(...)`，缺失时为空字符串，页面显示为 `—`；接口目录测试会拒绝未声明摘要的 `/api/` 端点。

目录与模块清单允许匿名访问，只返回路由元数据。内容从运行时路由自动收集，包含已注册但暂不可用的模块，已禁用的摄像头模块不进入目录，Chat 禁用时只保留健康探针；接口是否可用仍以模块健康接口和实际响应为准。认证要求区分匿名、通用授权码、管理密钥及模块自行校验的播放票据。

### QQ 音乐个人推荐

通过后端环境变量 `Modules__Music__QQMusicSkillApiKey` 配置 QQ 音乐 Skill 的账号密钥。推荐接口在北京时间当日首次成功读取「每日 30 首」时，将曲目元数据按顺序写入 `music_chart_snapshots`，快照类型为 `qq-skill-daily-mix`。同日重用已保存结果，次日首次读取时更新，每个凭据分区保留最近一期。

普通队列剩余 1–2 首或已经耗尽时，Tune 通过 `GET /api/music/recommendations/radio` 取「猜你喜欢」，同时用 `GET /api/music/search` 小批量补充候选。补歌不写表。限流响应带冷却信息，同一曲目的失败由既有解析链路处理。

公开曲目内置七项来源。网易云飙升榜 19723756、热歌榜 3778678、公开新歌，QQ 飙升榜 62、热歌榜 26、新歌榜 27、公开新歌，每项最多 30 首。`GET /api/music/charts/daily` 提供设备鉴权的公开快照查询，与推荐和管理刷新共用来源。旧 `RecommendationFallbackQuery` 已由双端内置的八词小时轮换接替。

Tune 音乐端直连 `GET /api/music/recommendations`、`GET /api/music/search`、`GET /api/music/recommendations/radio`、`POST /api/music/resolve` 和 `GET /api/music/lyrics`。

### 滚动推荐候选

使用 `Modules__Music__RollingRecommendationsEnabled=true` 启用。新版喵听听通过 `GET /api/music/recommendations/candidates` 拉取候选，使用设备鉴权和 `limit`、`cursor` 分页。旧推荐接口保留。首次请求会触发后台补充，候选池预热期间回退到原推荐。后台使用现有榜单、新歌和风格搜索，公共候选在 SQLite 中保留最近 7 天，最多 150 首。已授权设备首批候选还可包含账号的 QQ 每日推荐和猜你喜欢。

设备端独立保存收听记录并排序。后端继续按设备校验会员播放权限，播放时使用原取流接口。

### QQ 音乐会员播放

会员播放默认关闭。个人实例先启用音乐模块，再配置 `Modules__Music__QQMusicMemberEnabled=true` 和 `Modules__Music__QQMusicSessionKey`。后者是 32 字节随机密钥的 Base64 值，使用部署环境的密钥存储注入，重启时沿用同一密钥。QQ 会话以 AES-GCM 加密存入 API 的 SQLite，密钥不随数据库或发布产物分发。丢失密钥或 QQ 登录失效时，在 `/setup` 重新绑定。

本机 Development 也可以在 Git 忽略的 `appsettings.Development.json` 中配置 `Modules:Music:QQMusicSessionKey`。配置后重启 API，并在 `/setup` 刷新 QQ 音乐状态。

用 QQ 音乐 App 扫描 `/setup` 中的二维码，再选择允许使用会员的已激活设备。该功能会加入对应账号可取流的会员候选，播放时仍检查逐曲授权、标准 MP3 和整曲长度。同一账号的 QQ Music Skill 密钥继续独立配置，用于「每日 30 首」和「猜你喜欢」。QQ 登录凭证与播放地址不写进推荐快照。部署主机需能访问 QQ 音乐 HTTPS、扫码 WebSocket 和 CDN。

关闭会员开关会使新请求退回公开曲库并保留加密会话。需要清除会话时，在 `/setup` 选择「退出 QQ 音乐」。已发给设备的 CDN 地址仍按上游有效期失效。

## 发布

仓库根目录执行 `build.sh` 时，应用先发布到 `api/build/<RID>/`，再汇总到 `build/studio.meowv.com/api/<RID>/`。单独运行 `publish.sh` 只生成项目发布目录，也可用 `--output <目录>` 指定发布根目录。

```bash
./build.sh api                       # 默认 win-x64
./build.sh api --rid linux-x64
cd api
bash scripts/publish.sh --rid osx-arm64
bash scripts/publish.sh --rid linux-x64 --without-ffmpeg
```

每个 `<RID>/` 是独立发布目录，主程序为框架依赖的压缩单文件（目标机需安装 .NET 10 运行时，不裁剪）；无密钥的 `appsettings.json`、FFmpeg 和来源校验记录 `SOURCE.txt` 均放在主程序旁。例如 Windows x64：

```text
win-x64/
├── Meowv.Api.exe
├── appsettings.json
├── ffmpeg.exe
└── SOURCE.txt
```

其他平台使用对应 RID；Linux 和 macOS 的主程序和 FFmpeg 不带 `.exe` 后缀。FFmpeg 显式路径优先，否则查找内容根目录旁置文件；开发环境还会查找 `api/build/<当前 RID>/`，最后回退到系统 `PATH`。重复发布仍校验并复用相同版本的 FFmpeg。`appsettings.Development.json`、数据库及其附属文件不进入应用发布或根脚本暂存包。`--without-ffmpeg` 只跳过工具准备，不清理已有 FFmpeg，也不自动禁用摄像头。

首次部署先配置公共管理密钥，启动后通过 `/setup` 生成授权码并登录小米账号。后续升级保留数据库与生产配置；可用 `ConnectionStrings__DefaultConnection` 将数据库放到静态站点和发布目录之外。上传流程见[根 README](../README.md#上传到-windows-nginx)，发布和上传脚本均不注册或重启服务。

宿主存活检查为 `/api/health`，摄像头就绪检查为 `/api/xiaomi-camera/health`。模块初始化失败时查看模块健康响应和服务日志中的失败阶段，核对配置、数据库及 FFmpeg；宿主存活不表示摄像头已就绪。

## Windows NSSM 服务

将独立的 Windows 平台目录上传到服务器，在管理员终端执行以下命令；路径按实际发布位置调整，NSSM 需已加入 `PATH`：

```powershell
nssm install Meowv.Api "C:\_qix\studio.meowv.com\api\win-x64\Meowv.Api.exe"
nssm set Meowv.Api AppDirectory "C:\_qix\studio.meowv.com\api\win-x64"
nssm set Meowv.Api AppEnvironmentExtra "DOTNET_ENVIRONMENT=Production" "ASPNETCORE_ENVIRONMENT=Production" "ASPNETCORE_URLS=http://localhost:5000"
nssm set Meowv.Api Start SERVICE_AUTO_START
nssm edit Meowv.Api
```

在 Environment 中保留已有行，添加 `Security__BootstrapToken=YOUR_RANDOM_MANAGEMENT_TOKEN_AT_LEAST_32_CHARACTERS`，按需配置数据库路径和跨域 Origin。不要勾选 Replace default environment；真实密钥只填入服务器配置，不写入脚本或命令行。保存后执行 `nssm start Meowv.Api`。升级前停止服务，完成程序替换后再启动；创建服务后保持 NSSM 程序路径不变。

## 脚本与验证

| 脚本 | 作用 |
| --- | --- |
| `scripts/publish.sh` | 框架依赖单文件发布（目标机需 .NET 10 运行时）；准备或复用校验通过的 FFmpeg |
| `scripts/fetch-ffmpeg.sh` | 下载固定版本的校验清单与 FFmpeg 压缩包，校验后提取并记录来源 |
| `scripts/check-runtime.sh` | 使用本机包缓存建立临时测试宿主，执行运行时定向检查 |

以下命令从仓库根目录执行：

```bash
bash api/scripts/check-runtime.sh
node --test api/tests/setup-page.test.mjs
node --test api/tests/publish-layout.test.mjs
```

`MusicChecks.cs` 检查音乐设备登记、激活、加密领取与撤销、QQ 设备权限及业务契约。

`RuntimeChecks.cs` 检查配置优先级、接口目录、公共授权、持久化、可信代理、限流及票据撤销；`ModuleInitializationChecks.cs` 检查模块故障隔离，登录和媒体依赖使用占位类型；`FfmpegPathChecks.cs` 在 Unix 上用合成可执行文件检查 FFmpeg 路径解析。它们由 `check-runtime.sh` 统一运行。

`setup-page.test.mjs` 使用内存 DOM 和合成响应检查初始化、验证码、模块故障、授权码轮换、密钥记忆与清除、设备激活与撤销、QQ 设备列表及退出清理；`publish-layout.test.mjs` 使用发布和下载替身检查各 RID 的目录布局、缓存校验和打包白名单。

`bash api/scripts/check-studio.sh --no-build --account-only` 使用现有 Release 产物和临时 SQLite 验证 Studio 资料、头像、会话、密码、角色权限与注销。验收头像移除需要包含 `DELETE /api/studio/user/avatar` 的产物。

`bash api/scripts/check-studio.sh --no-build --mail-only` 启动临时的本机 SMTP 收件箱和隔离 API。检查注册关闭、验证邮件、重置邮件、链接目的地、令牌顺序重复提交和会话撤销。使用合成账号与收件地址，链接令牌只保留在检查进程内。

这些检查不构建完整 API，不连接真实账号或摄像头，也不执行真实发布。完整构建、目标平台启动、真实设备预览及生产验证需分别确认。

## Studio 账号与桌面布局

Studio 模块挂载在 `/api/studio`，使用模块内 per-user JWT（`Authorization: Bearer`），与公共授权码相互独立；共享同一 SQLite 数据库，但只读写 `studio_*` 表。模块默认启用，表由 `studio` schema（version 1）在启动时创建。

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `Modules:Studio:Enabled` | `true` | 启用模块与后台邮件发送 |
| `Modules:Studio:RegistrationEnabled` | `false` | 开放公开注册 |
| `Modules:Studio:RequireEmailVerification` | `true` | 未验证邮箱禁止登录 |
| `Modules:Studio:TokenDays` | `30` | 用户 JWT 有效期 |
| `Modules:Studio:PublicBaseUrl` | 空 | 邮件链接使用的前端站点地址。空时使用 StudioNew 开发地址 `http://localhost:4002`，部署时配置实际提供 `/verify-email` 和 `/reset-password` 的前端地址 |
| `Modules:Studio:AvatarDirectory` | `studio/user-assets` | 头像私有目录，相对内容根 |
| `Modules:Studio:Jwt:SigningKey` | 空 | 可选；空时用 HKDF 从 `Security:BootstrapToken` 派生 |
| `Modules:Studio:Smtp:*` | 空 | 验证/重置邮件 SMTP；未配置时相关流程返回 503 |

首个管理员通过 `POST /api/studio/setup/admin` 创建，请求头为 `X-Api-Bootstrap-Token`，请求体 `{username,email,password}`，密码至少 12 字符；已存在可登录管理员时返回 `409`。之后使用 `POST /api/studio/auth/login` 获取 Bearer 令牌。

| 路径 | 用途 |
| --- | --- |
| `/api/studio/auth/*` | 注册、登录、登出、邮箱验证、重发验证、找回/重置密码 |
| `/api/studio/user/*` | 资料、偏好、改密、头像、会话、注销 |
| `/api/studio/layout` | 布局读写；`PUT` 必须带 `If-Match: "layout-N"`，冲突返回 `409` |
| `/api/studio/admin/*` | 用户、角色、会话、统计；要求管理员角色 |

头像读取使用 `GET /api/studio/user/avatar`，仅允许本人或管理员。前端带 Bearer 下载后以 `blob:` URL 显示。本人可以通过 `DELETE /api/studio/user/avatar` 移除头像，成功返回 204。头像更新、移除和账号删除会尝试清理旧文件。默认头像目录 `studio/user-assets` 已由仓库 `.gitignore` 忽略。

注册、验证和重置邮件由数据库 outbox 异步发送，并按指数退避重试。达到 `Modules:Studio:DispatcherMaxAttempts` 后删除待发送记录。`Modules:Studio:Enabled=false` 会取消注册全部 `/api/studio` 端点。

### Studio 登录方式

`GET /api/studio/user/login-methods` 读取当前账号是否可以用密码登录，以及已绑定渠道和绑定时间。第三方身份 ID 留在后端。`DELETE /api/studio/user/login-methods/{provider}` 使用当前 Bearer 账号，未绑定的渠道重复删除返回 204。已有绑定且密码登录当前不可用时返回 `409 last_login_method`。

Studio 支持 GitHub OAuth App 和 Google Web OAuth 客户端。每个渠道在配置有效的 `Modules:Studio:PublicBaseUrl` 和该渠道客户端凭据后显示入口。服务器以授权码和 PKCE 取得已验证身份。已登记的邮箱需要由原账号发起绑定，首次创建账号受注册开关限制。发起绑定和完成绑定使用同一 Studio 会话。新账号可在资料的安全页设置首次密码，当前密码留空即可。

| 渠道 | 本地开发回调 |
| --- | --- |
| GitHub | `http://localhost:4002/api/studio/auth/external/github/callback` |
| Google | `http://localhost:4002/api/studio/auth/external/google/callback` |

使用上述回调时，设置 `Modules__Studio__PublicBaseUrl=http://localhost:4002`，经 Vite 把 API 请求转发给本机 API。分别通过 `Modules__Studio__OAuth__GitHub__ClientId`、`Modules__Studio__OAuth__GitHub__ClientSecret`、`Modules__Studio__OAuth__Google__ClientId`、`Modules__Studio__OAuth__Google__ClientSecret` 注入测试应用配置。正式环境使用已配置的 HTTPS origin 和对应回调。授权状态保留十分钟，回调和完成请求由同一个 API 进程处理。

`bash api/scripts/check-studio-oauth.sh` 使用临时 API 宿主和受控上游验证 GitHub 与 Google。真实应用配置见 [GitHub OAuth 文档](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) 和 [Google Web Server OAuth 文档](https://developers.google.com/identity/protocols/oauth2/web-server)。

绑定存储由独立的 `studio-external-identities` schema 初始化。同一渠道的已验证身份只能属于一个 Studio 账号，同账号同渠道只有一条记录，删除账号会级联清理绑定数据。`node --test api/tests/studio-login-methods.test.mjs` 检查绑定唯一性和解绑约束。

### Studio 云壁纸

登录用户通过 `POST /api/studio/user/background` 主动上传图片，使用 multipart 字段 `file`。上限为 5 MiB，服务端按文件内容识别 PNG、JPEG、WebP 或 GIF。成功返回 `{reference,fileSize,contentType,updatedAt}`，其中 `reference` 为 `cloud-wallpaper:<SHA256>`。

每个账号保留一张云壁纸。图片二进制和 `backgroundImage` 偏好在同一 SQLite 事务内保存，其他偏好字段保留。相同图片重复上传使用相同内容版本。`GET /api/studio/user/background?revision=<SHA256>` 使用 Bearer 读取本人图片，版本不匹配返回 404，响应使用 `private, no-store`。Studio 删除时发送 `DELETE /api/studio/user/background?revision=<SHA256>`，图片已被替换时返回 409，否则删除图片及其仍在使用的偏好。省略版本时继续支持删除当前图片。删除账号时图片随外键级联清理。

`PATCH /api/studio/user/preferences` 使用 `{ "preferences": { "language": "zh" } }` 之类的请求体，只合并已知且实际提供的字段。显式 `null` 作为字段值保留。原 `PUT` 仍支持整份替换。新版桌面按字段提交偏好，云壁纸上传和删除继续由专用接口、在同次数据库事务中更新图片与偏好。

表 `studio_backgrounds` 由模块启动时的独立 `studio-backgrounds` schema（version 1）创建，已有账号 schema 继续使用 version 1。原数据库升级时追加这张表，保留已有账号、布局和偏好。该能力复用当前 SQLite 和账号授权。

`node --test api/tests/studio-background.test.mjs` 使用 SQLite 执行源码中的 SQL，检查原数据保留、事务回滚、重复上传、账号隔离与级联删除。控制器编译和 HTTP 运行验收单独记录。

`bash api/scripts/check-studio.sh --no-build --wallpaper-only` 使用临时 SQLite 和同账号的两个独立登录会话。检查图片原样下载、账号隔离、旧版本删除冲突、新版本删除以及其他偏好保留。

### Studio 探索目录

探索目录通过匿名接口读取。分类及站点保持原版的 `sort_order`、`site_count` 等字段，前端通过统一的 `studioApi.catalog` 调用。

| 请求 | 返回内容 |
| --- | --- |
| `GET /api/studio/preset-categories` | `{ categories: [{ id, name, icon, sort_order, site_count }] }` |
| `GET /api/studio/preset-categories/{id}/sites` | `{ sites: [{ id, title, url, icon, description, sort_order }] }`，返回整类站点，前端分批展示并支持整类添加 |
| `GET /api/studio/preset-sites/search?q=DeepSeek&limit=50` | `{ results: [...] }`，每个站点增加 `category_id`、`category_name`、`category_icon`，保留服务端相关性顺序 |
| `GET /api/studio/favicon?url=https%3A%2F%2Fgithub.com&size=64` | 图片响应，失败返回 `404`，前端显示字母图标 |

**站点日常更新**

运行目录为内容根目录下的 `data/studio/preset-catalog.json`。内容根目录遵循本 README 的[根目录与配置](#根目录与配置)约定。首次访问探索接口时，服务从内置种子创建文件，已有文件会被保留。这个运行文件应和数据库一起备份，升级时保留。

维护站点时按以下步骤操作。

1. 备份当前运行目录文件，在同一目录的临时文件中编辑。文件根节点直接使用分类数组 `[...]`，每类含 `id`、`name`、`icon`、`sort_order`、`sites`，站点字段见上表。后端兼容旧版 `{ "categories": [...] }` 运行文件。
2. 保持分类 ID 为唯一 UUID，站点 ID 为全目录唯一字符串，站点网址使用 HTTP 或 HTTPS。修改标题、排序或描述时保留已有 ID。
3. 校验 JSON 后，在同一文件系统中用重命名替换运行文件。服务收到目录请求时会按源码设定的间隔检查内容哈希，校验完整文件后切换快照。日常站点更新可单独完成，API 进程持续运行。
4. 重新打开探索窗口或刷新页面，核对分类数量、代表性搜索和添加操作。已打开窗口的分类缓存保留到窗口关闭。
5. 遇到无效 JSON、重复 ID、无效网址或文件暂时不可读，运行中的服务保留上一份可用快照并记录告警。修正文件后，后续请求可再次加载。首次启动遇到无效文件时使用内置目录。需要恢复时将备份原子替换回运行文件。

运行文件位于已忽略的 `data/`，宿主的发布内容规则会排除该目录。内置种子位于 [`Infrastructure/Catalog/preset-catalog.json`](src/Meowv.Api.Modules.Studio/Infrastructure/Catalog/preset-catalog.json)，根节点直接使用分类数组。默认目录直接维护该 JSON 文件。

查询规则由 [`StudioCatalogService.cs`](src/Meowv.Api.Modules.Studio/Application/StudioCatalogService.cs) 管理，文件初始化、校验和重载由 [`StudioCatalogSource.cs`](src/Meowv.Api.Modules.Studio/Infrastructure/StudioCatalogSource.cs) 管理。分类接口返回整类数据，窗口按原版批次展示，整类添加包含未渲染行。搜索最多返回 100 项，空搜索返回空数组。

图标代理依次查询 Google S2、DuckDuckGo、Favicone，再尝试站点的 `/favicon.ico`、页面图标链接和 web app manifest。图标需通过格式与尺寸检查。仅找到小图标时会短期缓存，以便后续再次查找。站点发现使用 HTTPS，每次连接只尝试 DNS 解析中通过公网地址检查的 IP，并限制重定向次数、读取大小及耗时。图标代理与目录文件分别维护。

仓库根目录下可运行 `bash api/scripts/check-studio.sh --no-build`，使用已有 Release 产物在临时内容目录复验。目录用例覆盖首次生成、匿名读取、搜索排序、运行文件替换、无效更新保留快照和修复恢复。省略 `--no-build` 会先编译 Release。

`bash api/scripts/check-studio.sh --no-build --catalog-only` 独立检查 C2。它验证图标二进制与响应头、目录限流 429、关闭 Studio 后目录和图标不可用，以及重启恢复自定义文件。图标正向用例需要可访问的图标来源。

### Studio 天气

`GET /api/studio/weather?city=武汉&lang=zh&unit=C` 允许匿名读取。`lang` 支持 `zh` 和 `en`，`unit` 支持 `C` 和 `F`。找不到手动指定的城市时返回 `404`，上游不可用且没有缓存时返回 `502`。响应提供当前温度、体感温度、当天最高及最低温、湿度、风速和天气数据时间。风速为 m/s，`updatedAt` 为 Unix 毫秒时间。

城市留空时，服务器可从内容目录的 `data/studio/ip2region.xdb` 查询公网 IPv4 的城市和国家。使用宿主可信代理处理后的连接地址，随后只向既有天气服务查询城市。IPv6、回环和私网、文件缺失或无法识别、定位或天气查询失败时回退武汉。可选的 IPv4 XDB 由环境自行提供，替换后重启，文件来源见 [ip2region](https://github.com/lionsoul2014/ip2region)。

API 使用 Open-Meteo，按城市和语言缓存摄氏读数，华氏结果从同一读数换算。正常缓存 30 分钟。上游故障时可以返回最长保留 6 小时的历史读数，响应标记 `stale: true`。天气组件显示来源并链接至 [Open-Meteo 数据许可证](https://open-meteo.com/en/license)。免费 API 的使用范围见 [Open-Meteo 服务条款](https://open-meteo.com/en/terms)。

`bash api/scripts/check-studio.sh --no-build --providers-only` 使用已有 Release 产物和合成 IPv4 数据库，检查本机天气、武汉回退、自动城市、手动覆盖、温标换算、输入校验及保留的四个榜单。正向用例需要能访问原有外部数据源。

### Studio 趋势榜

`GET /api/studio/trending/github?language=python&since=weekly` 和 `GET /api/studio/trending/weibo` 均可匿名读取。GitHub 的 `since` 支持 `daily`、`weekly`、`monthly`。留空时先查日榜，条目少于 15 时再查周榜，响应的 `period` 表示实际返回的周期。GitHub 条目包含仓库链接、描述、编程语言、总星标和周期新增星标。微博条目包含排名、搜索链接、热度和标签。

另外两个匿名接口沿用同一响应结构。

| 路径 | 内容与来源 |
| --- | --- |
| `GET /api/studio/trending/bilibili` | B 站热门视频，包含封面、作者、播放数、弹幕数、时长及视频链接。 |
| `GET /api/studio/trending/bbc` | [BBC News 官方 RSS](https://feeds.bbci.co.uk/news/rss.xml) 的原序标题、摘要及新闻链接。`feedImageUrl` 供组件展示 RSS 自带标志，组件也提供 [BBC News](https://www.bbc.com/news) 来源链接。 |

结果按榜单和筛选参数缓存一小时。`updatedAt` 为获取榜单的 Unix 毫秒时间。上游故障时可以返回最近三小时内保存的榜单，并标记 `stale: true`。没有可用快照的上游故障返回 `502`。

## Chat 公共聊天室

Chat 挂载在 `/api/chat`，复用当前 SQLite、宿主和管理认证。默认 `Modules:Chat:Enabled=false`，不注册聊天 Hub 和写接口，也不创建 Chat 表。前端入口为 Studio 菜单 `/chat`，首页正文不展示 Chat。

启用前通过环境变量设置 `Modules__Chat__Enabled=true`，并在**现有** `Cors:AllowedOrigins` 中列出 Studio 的精确 Origin，例如生产的 `https://studio.meowv.com` 或开发的 `http://localhost:4001`。Chat 不维护第二份来源白名单；写接口与所有 Hub 传输均用这份配置校验 Origin，来源未配置时模块保持不可用。Chat 管理使用 `/setup` 生成的通用授权码，不使用 `Security:BootstrapToken`。模块状态为 `GET /api/chat/health`，初始化或 SQLite 故障只影响 Chat。

完整 Chat 配置列在 [`appsettings.json`](src/Meowv.Api/appsettings.json) 中，默认值定义在 [`ChatOptions.cs`](src/Meowv.Api/Modules/Chat/ChatOptions.cs)，可用 `Modules:Chat:<名称>` 覆盖：

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `Enabled` | `false` | 启用 Chat 模块 |
| `MessageCleanupEnabled` | `false` | 启用历史消息过期过滤和自动清理；关闭时不按时间过滤或删除消息 |
| `RetentionDays` | `7` | 开启消息清理后保留最近多少天的消息（1–365） |
| `SessionDays` | `7` | 固定匿名会话有效期 |
| `AuditRetentionDays` | `30` | 管理操作审计保留期 |
| `HistoryPageSize` / `MaxHistoryPageSize` | `30` / `100` | 历史分页默认值与单次最大数量（最多 100） |
| `MaxMessageChars` / `MaxMessageBytes` | `500` / `2048` | NFC 规范化后的用户可见字符和 UTF-8 字节上限 |
| `SendCooldownMs` / `MessagesPerMinute` | `2000` / `20` | 单访客发送间隔和每分钟配额 |
| `IpMessagesPerMinute` | `100` | 单 IP 每分钟消息配额 |
| `SessionsPerWindow` / `SessionWindowMinutes` | `5` / `10` | 单 IP 会话创建配额与窗口 |
| `MaxConnectionsPerGuest` / `MaxConnections` | `5` / `100` | 单访客、单实例连接上限；非压测容量承诺 |
| `CleanupMinutes` / `CleanupBatchSize` | `60` / `500` | 每轮分表分批清理；积压时缩短间隔继续处理 |
| `BlockedNicknameTerms` | `[]` | 禁用昵称包含词，大小写不敏感 |

消息清理默认关闭。设定 `Modules:Chat:MessageCleanupEnabled=true` 后，历史接口立即排除超过 `RetentionDays` 的消息，后台按 `CleanupMinutes` 分批物理删除。关闭消息清理不影响过期会话和管理审计的清理。页面从状态接口读取开关，仅在开启时显示消息保留天数。配置修改后重启 API 生效。

会话 Cookie 为 `meowv_chat_session`，`HttpOnly`、`SameSite=Strict`、路径 `/api/chat`；生产必须 HTTPS，并设置 `Secure`。令牌只以 SHA-256 哈希保存在 `chat_guest_sessions`。消息和管理审计使用 `chat_messages`、`chat_moderation_logs`，均在共享数据库内，升级时保留数据库。匿名访客可主动发送的公开聊天文本属于联网数据，不涉及本地文件上传。

| 路径 | 用途 |
| --- | --- |
| `POST /api/chat/session` | `{ "nickname": "访客" }` 创建或复用匿名会话 |
| `GET` / `DELETE /api/chat/session` | 查询、撤销会话；退出立即断开该访客所有连接 |
| `GET /api/chat/messages` | `beforeId` 或 `afterId` 分页，默认 30，最多 100；ID 为十进制字符串 |
| `GET /api/chat/messages/{id}/context` | 按消息 ID 加载原消息及附近消息，提供向前/向后分页状态 |
| `GET /api/chat/participants` | 提及候选名单：在线访客和最近 200 条可见消息的作者，按访客 ID 去重，最多 200 人 |
| `GET /api/chat/status` | 去重在线人数、服务时间、当前消息限制及保留天数 |
| `/api/chat/hub` | SignalR：`SendMessage(clientMessageId, content, replyToId, mentions)`；推送 `message.created`、`message.deleted`、`message.restored`、`presence.changed` |
| `POST /api/chat/admin/messages/{id}/restore` | 恢复已标记删除的消息及原文，广播恢复事件；物理删除的消息无法恢复 |
| `GET /api/chat/admin/session` | 验证通用授权码，成功返回 204；独立限制验证频率 |
| `DELETE /api/chat/admin/messages/{id}?permanent=false` | 标记删除，保留数据库原文但不返回正文；`permanent=true` 物理删除；广播事件并记录审计 |

`content` 为 Markdown 原文，数据库不保存渲染 HTML；前端按受限格式解析，历史消息使用同一规则。`MaxMessageChars` 和 `MaxMessageBytes` 仍计算包含格式标记与链接地址的原文。`mentions.start/length` 为规范化原文的 UTF-16 位置，输入区编辑时同步维护；引用的 `content` 为去除格式后再按 120 个字素截断的纯文本摘要。接口和表结构无需调整。

除会话创建、退出外，业务接口要求匿名 Cookie；Chat 管理接口使用现有通用授权码 `Authorization: Bearer YOUR_ACCESS_CODE`。浏览器写接口要求白名单 `Origin` 和 `X-Chat-Request: 1`，Hub 使用 Origin 校验。命令行管理工具也需提供同样的 Origin 和写请求头。默认标记删除并保留数据库正文，接口隐藏原文；传入 `permanent=true` 则物理删除整条消息。删除和恢复均记录审计并实时通知访客，已标记消息可恢复或永久删除；管理入口位于 Chat 页右上角，输入通用授权码验证后可在消息旁选择标记删除、恢复或永久删除；授权码仅保留在当前页面内存，退出管理模式或刷新后清除，不写入浏览器持久化存储。没有独立管理页面。

消息引用仅保存原消息 ID（`chat_message_replies`），昵称和最多 120 个可见字符的摘要由后端关联原消息生成，不保存正文副本。标记删除时隐藏摘要，恢复后重现；物理删除或过期后显示原消息不可用，回复本身保留。鼠标移入他人消息正文显示回复，自己消息不显示回复；授权后的管理操作仍可使用，键盘聚焦同样可用，触屏直接显示操作入口；点击引用定位原消息，尚未加载时展示附近消息，可继续加载更早/较新消息或回到最新。

提及通过访客 ID 与正文中的 UTF-16 起始位置、长度关联，每条消息最多 10 次；后端核对访客身份和 `@昵称` 文本，不按昵称猜测身份。正文与提及元数据在同一事务保存（`chat_message_mentions`），幂等重试保留原目标；标记删除时接口隐藏正文及提及，恢复后重现，物理删除同时移除关系。候选名单需要匿名会话，只有公开昵称、头像种子、访客 ID 和在线状态，不返回会话凭据或 IP。只有从候选列表选择或点击昵称插入的提及会产生提醒，普通 `@文字` 不会。

仓库 `nginx.conf` 已准备 `/api/chat/` 的 WebSocket Upgrade 代理和同域 WSS CSP；它们需要部署后才生效。本地开发可通过 `STUDIO_CHAT_API_TARGET=http://127.0.0.1:15000 pnpm dev` 指定开发代理目标（默认 `http://127.0.0.1:5000`），避免占用已有服务端口。

发送与管理事件在落库前预留有界广播容量，落库后按提交顺序异步广播，网络等待不占用业务锁；队列满载时在落库前返回 503。广播失败或超时会断开当前连接，客户端通过重连补拉消息和删除/恢复快照。异常诊断仅记录类型、堆栈和关联标识，不记录消息正文或凭据。

定向检查：`bash scripts/check-chat.sh`，只使用本机已有 NuGet 缓存、临时项目、合成凭据和临时数据库，验证 REST、真实 WebSocket 协议、源生成 JSON、幂等、限流、管理、清理、广播故障及故障隔离；临时产物保留在系统临时目录便于诊断。它不构建完整 API，也不等同于完整裁剪的发布检查、Windows/Nginx 验证、移动端实机验证或并发压测。
