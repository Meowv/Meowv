# AGENTS.md

适用于整个仓库。修改前阅读目标项目的 `README.md` 和适用的 `AGENTS.md`；子项目规则补充本文件，不放宽仓库级安全边界。根目录 README 用于 GitHub Profile，开发和发布命令统一见 [DEVELOPMENT.md](DEVELOPMENT.md)。

## 项目边界

| 目录 | 职责 |
| --- | --- |
| `meowvos/` | Vue / TypeScript 浏览器桌面 |
| `api/` | ASP.NET Core 模块化后端 |
| `blog/` | Hexo 博客，仅进行内容维护 |
| `livewall/` | Swift / AppKit 原生 macOS 动态壁纸 |
| `wallpapers/` | Python / SQLite 壁纸数据采集与导出 |
| `tools/` | 跨项目构建辅助工具 |
| `_studio/` | 历史源码备份，只读；不参与任何运行、构建、部署或新文档导航 |

- Blog 默认只修改 `blog/source/_posts/` 中的目标文章和同名资源。遵循相邻文章及 `blog/scaffolds/post.md` 的 Front Matter；不主动改主题、站点配置、依赖或历史文章。仅在明确要求修复站点时调整相应代码。
- `_studio/` 内旧 README、AGENTS 和配置仅供历史参考，不是现行指令。新功能写入 `meowvos/`，不得恢复旧站点入口。
- 当前线上站点为 `https://meowv.com`：MeowvOS 位于根路径，Blog 首页位于 `/blog/`，其余页面与资源叠加在站点根路径；LiveWall 清单及更新位于 `/data/livewall/`。不再使用 `blog.meowv.com`、`studio.meowv.com`，不猜测其他域名跳转、TLS 或生产配置。

## 工作约定

- 默认使用简体中文；代码、命令、路径、API 名称及原始错误保留原文。
- 先读代码、配置和现有测试，确认实际行为；遵循当前架构、命名、格式和包管理器。各项目独立安装依赖，无根 Workspace。
- 只改任务授权范围，保留用户未提交的无关修改。优先最小且完整的改动，不顺带重构或新增兼容层。
- 已授权的读取、检查及可逆修改直接执行；新增生产依赖、外部服务、上传、遥测或权限变更需先说明影响并取得同意。
- 未明确授权，不提交、推送、打 Tag、创建 PR、部署或发布；删除重要数据、覆盖运行文件、改写历史、远端删除等不可逆操作必须事前说明范围、风险与恢复方案并取得确认。
- 文档以当前源码、脚本、配置及依赖清单为准；不要把动态版本、功能数量、实现清单和历史结论硬编码到多份文档。

## 安全和生成物

- 不输出或提交密码、令牌、API key、签名私钥、证书、用户数据和私有配置。示例使用占位符；不读取敏感材料来填充文档、日志或源码。
- 保护 `.deploy.env`、`.wallpaper-key`、`.livewall-key`、`~/.livewall-signing/version-key.txt`、API 本地配置和运行数据库。
- 不提交依赖、缓存、构建结果、测试报告及本地运行数据。以各项目 `.gitignore` 为准，注意 `meowvos/public/` 内存在正式跟踪的静态资源，不能整体排除；生成的 `meowvos/public/data/` 不提交。
- 保护现有 SQLite、用户媒体、云会话、签名材料和生产配置；初始化和升级不得自行清空或覆盖。

## 跨项目构建契约

- `run.sh`、`build.sh`、`deploy.sh` 面向 macOS Bash 3.2。修改时同步检查参数、别名、依赖、端口、输入输出映射和异常路径；不使用关联数组或 `mapfile`，`set -u` 下兼容空数组，变量邻接中文时使用 `${VAR}`。
- `run.sh` 会终止 `meowvos`、`blog`、`api` 对应端口的监听进程；只允许影响对应端口，不扩大清理范围（LiveWall 无端口）。Wallpapers 的 `run.sh w` 默认抓取网络数据，非抓取任务优先使用明确的 `stats` 等子命令。
- 发布先暂存并验证，再替换对应产物；全量构建成功前不替换旧 `build/`。MeowvOS 单独重建应保留已有 API、LiveWall 内容及适用的更新产物。
- LiveWall 内容索引及签名、更新清单及签名分别同批生成；正式发布的 App、目录加密密钥和切片必须匹配。不得绕过签名或摘要检查。保留发布锁、事务晋升及异常恢复机制；清理内容文件不得误删不属于本次发布的产物。
- LiveWall 开发运行不递增 build 号；只有正式发布递增。DMG 和更新文件由对应脚本生成，根脚本负责组织、校验和汇总。
- `deploy.sh` 只处理已有 MeowvOS、Blog 产物，API 随 MeowvOS 上传；不得自动注册或重启服务，必须保护生产配置和数据库。

## 验证与交付

- 按改动执行相关语法、类型、Lint、定向测试，收尾检查 `git diff --check` 与 `git status --short`。
- Shell 改动至少执行 `bash -n <脚本>`，并在非 `C` locale 下检查帮助或安全 dry-run 路径；涉及远端访问、端口终止、签名、数据生成时先遵守授权边界。
- Blog 内容更新检查 Markdown、Front Matter、相对资源路径和永久链接；有条件时检查目标页面。
- UI、窗口、交互和部署改动不能只靠静态检查证明实际效果；条件允许时验证目标环境。
- 默认不主动执行完整构建、全量测试、端到端验证或发布流程；需要时说明原因并取得确认。只报告实际完成的验证，明确未验证事项。
