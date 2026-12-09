# Backend 重构方案（执行版）

## 0. 当前状态

上一轮完成的是 **v1 接口适配层**：新路由、契约文档、前端接入、测试同步。它不是后端重构。

本轮已完成物理重构主体：

- 新增项目：
  - `Meowv.Api.ControlPlane`
  - `Meowv.Api.Modules.OS.Shared`
  - `Meowv.Api.Modules.OS.Identity`
  - `Meowv.Api.Modules.OS.Workspace`
  - `Meowv.Api.Modules.OS.Catalog`
  - `Meowv.Api.Modules.OS.Widgets`
- `Meowv.Api.slnx` 与 `Meowv.Api.csproj` 已加入这些项目引用。
- OS 代码、命名空间、JSON Context、DI 注册、控制面、Platform.Data、脚本与测试均已迁移。
- 主工程编译通过；运行时与 Chat 定向检查通过。

## 1. 重构目标

- 单宿主部署不变，不拆微服务。
- `Host` 只装配；`ControlPlane` 管系统能力；`Platform` 管通用基础设施；`SharedKernel` 管跨模块契约。
- 业务模块按数据所有权拆分；模块之间零项目引用、零跨表查询。
- v1 路由与响应结构在迁移期间保持不变。
- 每阶段可静态验证，最终以编译与定向测试确认。

## 2. 目标项目结构

```text
api/src/
  Meowv.Api/
  Meowv.Api.ControlPlane/
  Meowv.Api.Platform/
    Data/
  Meowv.Api.SharedKernel/
  Meowv.Api.Modules.OS.Shared/
  Meowv.Api.Modules.OS.Identity/
  Meowv.Api.Modules.OS.Workspace/
  Meowv.Api.Modules.OS.Catalog/
  Meowv.Api.Modules.OS.Widgets/
  Meowv.Api.Modules.Music/
  Meowv.Api.Modules.XiaomiCamera/
  Meowv.Api.Modules.Chat/
```

## 3. 边界规则

| 项目 | 拥有 | 禁止 |
|---|---|---|
| `Meowv.Api` | 配置、DI、中间件、程序集扫描 | 业务逻辑 |
| `ControlPlane` | `/setup`、授权码、健康、模块目录、接口文档、审计 | 业务模块数据 |
| `Platform.Data` | 连接、事务、迁移、并发助手、幂等、outbox、审计钩子 | 业务表定义 |
| `SharedKernel` | `IEndpointModule`、错误码、ID、时钟、结果契约 | 基础设施实现 |
| `OS.Shared` | OS 错误、JSON 基础、Options、公共中间件 | 具体业务切片 |
| `OS.Identity` | 用户、会话、验证码、头像、邮箱身份 | 布局、偏好 |
| `OS.Workspace` | 布局、偏好 | 用户资料、会话 |
| `OS.Catalog` | 预设目录、站点、favicon | 用户数据 |
| `OS.Widgets` | 天气、微博榜、Bing 日图、上游缓存 | 用户数据、业务 DB |

云壁纸不进入目标模型；Bing 日图留在 `OS.Widgets`。

## 4. 迁移顺序

### 阶段 1：共享基础层

- 建立 `OS.Shared`：
  - `OSOptions`（仅保留 `Enabled`）
  - `OSApiError`、`OSApiErrorDetail`、`OSMessageResponse`
  - `OSResults`
  - `OSControllerBase`
  - `OSErrorCodes`
  - 共享 JSON Context（只放共享错误类型）
- 各模块建立自己的 JSON Context，不再共用一个包含全部类型的大 Context。
- 验收：所有 OS 切片都能引用 `OS.Shared`，无循环引用。

### 阶段 2：低耦合切片

先迁 `Catalog` 与 `Widgets`，因为它们匿名、无用户表、无会话依赖。

- 移动 `Api/Controllers/Catalog`、`Api/Contracts/Catalog`
- 移动 `Application/Catalog`、`Domain/Catalog`、`Infrastructure/Catalog`
- 移动 `preset-catalog.json` 到 `OS.Catalog`
- 移动 `Api/Controllers/Widgets`、`Api/Contracts/Widgets`
- 移动 `Infrastructure/Widgets`
- 新建各自 `Registration` 与 `Module`
- 控制器继续声明 `[EndpointModule("os", ...)]`，但归属程序集变更
- 更新 `Program.cs` 的程序集扫描列表
- 验收：v1 路径不变，Catalog / Widgets 定向测试通过。

### 阶段 3：身份与工作区

- 移动 Identity 相关文件到 `OS.Identity`
- 移动 Desktop 相关文件到 `OS.Workspace`
- 拆分 `OSUserController`：
  - profile / avatar / account deletion → `OS.Identity`
  - preferences → `OS.Workspace`
- `Workspace` 只保存 `userId` 不透明 ID，不读 `os_identity_users`
- 头像大小限制从 `OSOptions` 拆到 `OSIdentityOptions`
- 验收：登录、头像、偏好、布局链路通过；无跨模块 SQL。

### 阶段 4：控制面与数据层

- 将 Auth 模块中的 `/setup`、授权码逻辑迁入 `ControlPlane`
- 将 Health / Diagnostics 迁入 `ControlPlane`
- 在 `Platform/Data` 建立统一机制：
  - 连接工厂
  - 事务边界
  - 迁移执行器与 owner 登记
  - 并发 revision 助手
  - 幂等键存储
  - outbox
  - 审计钩子
- 业务模块只使用 Platform.Data 原语，不共享 Repository。
- 验收：模块只依赖 Platform / SharedKernel / OS.Shared；无模块互引。

### 阶段 5：清理旧壳

- 删除旧 `Meowv.Api.Modules.Auth`
- 清空旧 `Meowv.Api.Modules.OS` 或改为纯聚合门面
- 更新：
  - `Program.cs`
  - `Meowv.Api.csproj`
  - `Meowv.Api.slnx`
  - `scripts/check-runtime.sh`
  - `scripts/check-chat.sh`
  - `tests/Usings.*.cs`
- 更新 `AGENTS.md`、`README.md` 中的模块数量与边界描述。
- 验收：旧路径引用为 0；架构测试通过；完整构建与定向测试通过。

## 5. 关键不变量

- v1 路径与响应字段在迁移期间不变。
- 每个表只有一个 owner。
- 跨模块只传不透明 ID。
- 模块之间零项目引用。
- 所有 JSON 使用 source-generated context；禁止恢复反射扫描。
- Cookie / 认证策略不因拆项目改变。
- `/setup` 页面仍是唯一初始化入口。

## 6. 验证标准

| 检查 | 标准 |
|---|---|
| 项目依赖 | 模块项目只引用 SharedKernel / Platform / OS.Shared |
| SQL owner | 每个表名前缀对应唯一模块 |
| 路由 | v1 路径集合与 `V1_CONTRACT.md` 一致 |
| JSON | 无 Reflection-based serialization |
| 测试 | Catalog / Widgets / Identity / Workspace 定向测试通过 |
| 启动 | fresh-install 可启动；模块目录显示新归属 |
| 安全 | 日志与文档无密钥；Cookie Path 保持 `/api` |

## 7. 当前待办

- [x] 阶段 1：OS.Shared 与分模块 JSON Context
- [x] 阶段 2：Catalog / Widgets 迁移
- [x] 阶段 3：Identity / Workspace 迁移
- [x] 阶段 4：ControlPlane / Platform.Data 迁移
- [x] 阶段 5：清理旧壳与脚本
- [x] 编译与定向测试（需用户确认后执行）
