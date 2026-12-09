# API 协作指南

适用于 `api/` 及子目录。继承[根协作指南](../AGENTS.md)，用途、命令和模块约定见 [README](README.md)。

- 解决方案为 1 个 HTTP 宿主（`src/Meowv.Api`，程序集名 `Meowv.Api`）、1 个 `Meowv.Api.SharedKernel`、1 个 `Meowv.Api.Platform`、1 个 `Meowv.Api.ControlPlane` 和多个 `Meowv.Api.Modules.*` 项目；模块项目之间零引用，REST 端点统一在模块 `Api/Controllers/`。
- `Meowv.Api.Modules.OS` 在各层内按 `Identity`、`Desktop`、`Catalog`、`Widgets`、`Shared` 切片；`/api/os` 为路由前缀，`Modules:MeowvOS`、`meowvos_*` 表和 MeowvOS 会话 Cookie 是兼容契约。
- 命名空间必须与物理目录一致，例如 `Meowv.Api.Platform.Hosting`、`Meowv.Api.Modules.Music.Api.JsonContexts`；`csproj` 的 `RootNamespace` 保持项目根。每个 `.cs` 文件最多一个顶层类型，多类型文件必须拆分。
- 使用显式、泛型的 DI 注册；模块入口保持无业务状态，不在构造函数中注入 scoped 业务服务或模块清单。
- 宿主统一附加模块路由归属元数据；接口目录从实际注册端点读取，不维护独立路由清单。模块自行校验的访问凭据必须用 `EndpointAccessMetadata` 标明。
- 模块自行登记配置、依赖与 JSON 源生成上下文。Web 项目关闭裁剪分析（控制器与 MVC 不支持裁剪），全仓保持反射式 JSON 禁用，不为方便改成反射扫描。
- 新路由使用 `/api/<module>/...`。公共健康接口只表示宿主存活，模块就绪单独表达；可选模块故障不得阻止其他模块提供服务。
- 中间件顺序为可信代理转发处理、路由、CORS、限流、模块不可用拦截、认证、授权、端点。只信任本机回环代理的一跳转发头；认证必须在请求体和业务依赖绑定前执行；模块初始化、重绑统一使用公共管理策略与密钥，不单独实现模块管理认证。
- 公共配置和 SQLite 由宿主管理，根目录直接使用 appsettings.json / api.db；appsettings.Development.json 仅 Development 加载，不提交、不发布，生产密钥通过环境变量提供。模块只读取自己的配置与表，不改写其他模块数据。
- 所有相对文件路径以内容根目录解析，不依赖工作目录。运行数据库和云会话属于用户数据，不自动删除、不发布；升级须保留。
- API 的脚本和依赖由 `api/` 自行维护。每个 RID 发布目录独立包含主程序、公共配置、FFmpeg 及来源校验记录；根打包按白名单复制，不带入密钥、数据库或构建依赖。
- 摄像头媒体流按设备共享，并发容量包含回收中的流；云会话变更撤销旧播放票据并停止旧媒体流，公共授权码轮换也必须使旧票据失效。
- 初始化页面统一为 `/setup`，模块只提供受公共管理策略保护的初始化 API，不增加独立初始化页面。
- C# 改动优先相关静态检查与定向验证；完整构建、全量测试和部署遵循根目录确认要求。Shell 至少执行 `bash -n` 和非 `C` locale 的帮助或 dry-run；不要为检查而下载工具。
