# API 配置清单

[公共 appsettings.json](../src/Meowv.Api.Host/appsettings.json) 列出了 API 自己配置的所有字段。下表的默认值与该文件一致。

## 本地开发

在 `api/src/Meowv.Api.Host/` 自行创建 `appsettings.Development.json`，只填写需要覆盖的项。该文件已被 Git 忽略，也被排除在构建输出和发布包之外。`./run.sh api` 使用的本地启动配置为 `Development`。

```json
{
  "Security": {
    "BootstrapToken": "YOUR_RANDOM_MANAGEMENT_TOKEN_AT_LEAST_32_CHARACTERS"
  },
  "Cors": {
    "AllowedOrigins": ["http://localhost:4001"]
  }
}
```

启动前把示例管理密钥换成自己生成的随机值。打开某个模块时再覆盖该模块的 `Enabled`。Origin 要与浏览器地址一致，例如 `localhost` 和 `127.0.0.1` 需要分别填写。

同一个键按公共配置、环境配置、环境变量、命令行参数的顺序覆盖。修改后重启 API 生效。环境变量用双下划线连接层级，例如 `Security__BootstrapToken`、`Modules__MeowvOS__Identity__Smtp__Password`、`Cors__AllowedOrigins__0`。生产密钥由部署环境注入。

## 宿主、安全与日志

| 配置键 | 公共默认值 | 说明 |
| --- | --- | --- |
| `Server:Urls` | `"http://localhost:5000"` | Kestrel 默认监听地址。标准宿主设置 `ASPNETCORE_URLS` 或命令行 `--urls` 优先。 |
| `Storage:RootPath` | `"."` | 共享 SQLite 的默认父目录，相对路径以宿主内容根解析。 |
| `ConnectionStrings:DefaultConnection` | `""` | 可选的 SQLite 连接字符串，例如 `Data Source=api.db`。留空时使用 `Storage:RootPath` 下的 `api.db`。显式指定文件后，该路径以宿主内容根解析。 |
| `Security:BootstrapToken` | `""` | 启动必填，32–1024 字符。用于 `/setup` 和管理接口，通过 `X-Api-Bootstrap-Token` 发送。 |
| `Cors:AllowedOrigins` | `[]` | 精确的 HTTP 或 HTTPS Origin 列表，只填写协议、主机和端口。启用 Chat 时至少填写一个实际使用的 Origin。 |
| `Logging:LogLevel:Default` | `"Information"` | 业务日志默认最低级别。 |
| `Logging:LogLevel:Microsoft.AspNetCore` | `"Warning"` | ASP.NET Core 分类的最低日志级别。 |

## Music

| 配置键 | 公共默认值 | 说明 |
| --- | --- | --- |
| `Modules:Music:Enabled` | `false` | 启用音乐 API 和设备授权。 |
| `Modules:Music:RollingRecommendationsEnabled` | `false` | 启用滚动候选池和按近期请求触发的后台刷新。 |
| `Modules:Music:RequestsPerMinute` | `60` | 音乐受保护请求的每分钟配额，范围 1–1000。 |
| `Modules:Music:MaxConcurrentRequests` | `4` | 音乐受保护请求的并发上限，范围 1–16。 |
| `Modules:Music:Providers:QQMusicSkillApiKey` | `""` | QQ 音乐 Skill 接入密钥，供相关个性化来源使用。 |
| `Modules:Music:Providers:QQMusicMemberEnabled` | `false` | 启用 QQ 音乐会员会话和设备授权。 |
| `Modules:Music:Providers:QQMusicSessionKey` | `""` | QQ 会员会话的本地加密密钥，启用会员功能时填入独立 32 字节随机值的 Base64 编码。服务重启时沿用同一值。 |

## Chat

| 配置键 | 公共默认值 | 说明 |
| --- | --- | --- |
| `Modules:Chat:Enabled` | `false` | 启用聊天室 HTTP 和 SignalR。 |
| `Modules:Chat:MessageCleanupEnabled` | `false` | 启用消息保留期限及过期清理。访客会话和管理日志另有保留期限。 |
| `Modules:Chat:RetentionDays` | `7` | 消息保留天数，开启消息清理时范围 1–365。 |
| `Modules:Chat:SessionDays` | `7` | 访客会话有效期，范围 1–365 天。 |
| `Modules:Chat:AuditRetentionDays` | `30` | 管理操作记录保留天数，范围 1–365。 |
| `Modules:Chat:HistoryPageSize` | `30` | 历史消息默认每页条数，至少 1，且不得超过 `MaxHistoryPageSize`。 |
| `Modules:Chat:MaxHistoryPageSize` | `100` | 历史消息单页上限，范围 1–100。 |
| `Modules:Chat:MaxMessageChars` | `500` | 单条消息字符数上限，按用户可见字符计数，范围 1–500。 |
| `Modules:Chat:MaxMessageBytes` | `2048` | 单条消息 UTF-8 字节数上限，范围 1–2048。 |
| `Modules:Chat:SendCooldownMs` | `2000` | 同一访客连续发送消息的最短间隔，范围 1–60000 毫秒。 |
| `Modules:Chat:MessagesPerMinute` | `20` | 每个访客每分钟的消息数上限，范围 1–1000。 |
| `Modules:Chat:IpMessagesPerMinute` | `100` | 同一 IP 每分钟的消息数上限，范围 1–10000。 |
| `Modules:Chat:SessionsPerWindow` | `5` | 同一 IP 在一个限流窗口内的会话创建请求上限，范围 1–1000。 |
| `Modules:Chat:SessionWindowMinutes` | `10` | 会话创建限流的窗口长度，范围 1–1440 分钟。 |
| `Modules:Chat:MaxConnectionsPerGuest` | `5` | 单个访客的实时连接上限，范围 1–20。 |
| `Modules:Chat:MaxConnections` | `100` | 聊天室实时连接总上限，范围 1–10000。 |
| `Modules:Chat:CleanupMinutes` | `60` | 正常清理周期，范围 1–1440 分钟。 |
| `Modules:Chat:CleanupBatchSize` | `500` | 每类过期或孤儿记录每批清理的条数上限，范围 1–5000。 |
| `Modules:Chat:BlockedNicknameTerms` | `[]` | 昵称禁用词，按不区分大小写的子串匹配。 |

## MeowvOS

| 配置键 | 公共默认值 | 说明 |
| --- | --- | --- |
| `Modules:MeowvOS:Enabled` | `false` | 启用 MeowvOS API。 |
| `Modules:MeowvOS:Identity:AvatarDirectory` | `"meowvos/user-assets"` | 用户私有头像目录，相对路径以宿主内容根解析。 |
| `Modules:MeowvOS:Identity:AvatarMaxBytes` | `2097152` | 自定义头像文件的输入上限，单位为字节，受 2 MiB 服务端上限约束。 |
| `Modules:MeowvOS:Identity:FFmpeg:Path` | `""` | 可选的头像重编码工具路径。留空时依次查找随宿主分发的 FFmpeg 和系统 PATH。 |
| `Modules:MeowvOS:Identity:Smtp:Host` | `""` | 邮箱验证码使用的 SMTP 服务器。配置发码时与 `From` 一起填写。 |
| `Modules:MeowvOS:Identity:Smtp:Port` | `587` | SMTP 端口。 |
| `Modules:MeowvOS:Identity:Smtp:Security` | `"StartTls"` | 传输模式，支持 `StartTls` 或 `None`。 |
| `Modules:MeowvOS:Identity:Smtp:From` | `""` | 发件人邮箱。配置发码时与 `Host` 一起填写。 |
| `Modules:MeowvOS:Identity:Smtp:FromName` | `""` | 发件人显示名称，留空时只使用邮箱地址。 |
| `Modules:MeowvOS:Identity:Smtp:Username` | `""` | SMTP 用户名，服务要求登录时填写。 |
| `Modules:MeowvOS:Identity:Smtp:Password` | `""` | SMTP 密码或邮件服务授权码。 |
| `Modules:MeowvOS:Weather:RequestTimeoutSeconds` | `8` | 城市搜索或单次预报流程的上游请求超时，范围 1–60 秒。 |
| `Modules:MeowvOS:Weather:AirQualityTimeoutSeconds` | `3` | 空气质量上游请求超时，范围 1–60 秒。 |

## Camera

| 配置键 | 公共默认值 | 说明 |
| --- | --- | --- |
| `Modules:Camera:Enabled` | `false` | 启用小米摄像头功能。开启后需要可用的 FFmpeg，并在 `/setup` 绑定小米账号。 |
| `Modules:Camera:MaxConcurrentStreams` | `2` | 可并行处理的设备媒体流数量，必须大于零。一个设备的观看者共用媒体流，回收中的流仍占容量。 |
| `Modules:Camera:Media:Profile` | `"server"` | `server` 最高 720p / 15 fps，`development` 最高 1080p / 25 fps。 |
| `Modules:Camera:FFmpeg:Path` | `""` | 可选的摄像头 FFmpeg 路径，相对路径以宿主内容根解析。留空时沿用内置查找顺序，显式路径无效时报告摄像头未就绪。 |
