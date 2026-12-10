# API AGENTS

继承 [根 AGENTS.md](../AGENTS.md)。项目入口与命令见 [README.md](README.md)，运维见 [OPERATIONS.md](OPERATIONS.md)。

## 架构

- 保持 Host、Infrastructure 与业务模块的物理边界；宿主显式调用 `Add…Module`、`Map…Module`。业务模块之间零项目引用，Infrastructure 不引用业务模块；模块实现默认 `internal`。
- 平台身份唯一由 Identity 模块拥有。其他模块只依赖 Infrastructure 的 `UserAuthorization`、`IUserSessionAccessor`、`IUserDirectory`、`IUserSessionValidator` 与会话失效通知，不复制账户表、不自行解析 Cookie。匿名、可选身份与会话不可用必须区分处理，存储故障一律降级为匿名或拒绝。
- 按业务功能组织代码，命名空间与物理目录一致，每个 C# 文件最多一个顶层类型；只有无业务归属的公共能力进入 Infrastructure。
- HTTP 数据接口使用 Minimal API，路径以 `/api/v1` 开始；以当前接口、配置和响应契约为准。端点显式声明认证、摘要、限流，模块自校验凭据用 `EndpointAccessMetadata` 表达，接口目录由运行时元数据生成。
- JSON 使用源生成，每模块登记上下文；不恢复反射序列化。认证在绑定 body 和业务服务前完成；保持浏览器写接口和实时连接的来源校验。
- 保持模块六态生命周期；宿主存活探针独立于业务初始化，业务失败只影响相关端点。

## 数据与安全

- 共享 SQLite 文件，模块分别拥有表、DDL、存储实现；Identity、MeowvOS、Music VIP 与 Camera 授权按全新数据库基线设计，表间以外键引用 `identity_users`，不提供旧账户数据迁移。相对路径以内容根目录解析。初始化、发布与升级不得自动删除、覆盖、搬迁数据库、私有文件或云会话。
- `/setup` 是唯一统一初始化页面，模块只提供受相应管理策略保护的初始化 API；凭据只分平台管理密钥、用户浏览器会话、Chat 访客会话与业务票据四类，不设通用授权码，不混用凭据。
- 摄像头默认拒绝：设备目录、播放与云台要求有效用户会话及 `camera_user_grants` 授权；票据绑定用户、会话与授权版本，带空闲和绝对有效期。流按设备共享，回收中流计入并发容量；会话变更、注销与授权撤销都会废止相关旧票据。
- Music 的目录、歌词、推荐与榜单对匿名访问开放；仅 VIP 播放按有效用户会话与该用户的 VIP 授权。授权目标必须是已存在账户，重复授予与撤销保持幂等；缺少授权与上游无播放权使用不同错误码。修改授权时保持密钥保护、逐曲权限检查与下发前的会话复查；不得记录或暴露凭据及完整私有媒体地址。
- 布局、偏好与头像保持身份隔离和版本冲突处理；`/api/v1/os` 不再拥有账户数据。Chat 保持 Origin、访客会话、限流和消息提交/广播顺序，访客身份不得当作平台用户，日志不记录私密凭据或消息正文。
- 发布程序名为 `Meowv.Api`；根脚本只按白名单汇总发布文件。

## 验证

日常用 `dotnet build api/Meowv.Api.slnx`（仓库根目录）确认编译通过，`dotnet test api/Meowv.Api.slnx` 运行单元与集成测试。测试位于 `tests/Meowv.Api.UnitTests`（迁移、存储、身份会话等纯逻辑）与 `tests/Meowv.Api.IntegrationTests`（真实宿主的认证、模块禁用与接口契约，使用临时 SQLite 目录）。集成测试不得连接生产数据库、真实摄像头或真实 SMTP。路由、认证与响应契约以源码和运行时 `GET /api/v1/system/docs` 为准（匿名，返回实际注册的端点、方法与认证要求）。按改动补充定向验证；认证、并发、迁移或流媒体修改不能只靠静态检查证明正确。完整构建、部署遵循根规则。
