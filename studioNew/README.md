# Meowv StudioNew

StudioNew 是基于 Vue、Pinia 和 Vite 的浏览器桌面，提供小组件、书签、文件夹、壁纸和账号布局同步。它可以在本地使用，也可以连接同源的 Studio API。

## 本地运行

在 `studioNew/` 中按 `package.json` 指定的 Node 和 pnpm 版本安装依赖，然后执行 `pnpm dev`。打开 `http://localhost:4002`，开发环境会把 `/api` 请求转发到本机的 API 服务。端口和代理以 [Vite 配置](vite.config.ts) 为准。

- `pnpm test <路径>` 运行指定的 Vitest 测试。
- `pnpm lint` 先检查架构依赖，再检查 Prettier 格式。只检查架构时使用 `pnpm lint:architecture`。
- `pnpm build` 生成前端产物，命令和输出目录以 [package.json](package.json) 和 [Vite 配置](vite.config.ts) 为准。

## 本机 macOS 图标

在 macOS 安装 `cwebp` 后，从 `studioNew/` 执行 `bash scripts/import-macos-icons.sh`。脚本从系统应用和 CoreTypes 提取 256px、512px 两种 WebP 到 `src/shared/icons/assets/macos.local/`。开发时重新加载页面即可查看。构建时 Vite 使用工作区中存在的图标，个人使用可在本机保留该目录。公开构建应使用干净检出，其中包含项目自带的 SVG。

## 源码职责

| 目录 | 职责 |
| --- | --- |
| `src/app` | 启动、功能注册和通用浮窗 |
| `src/contracts`、`src/domain` | 跨层交互协议、桌面布局和小组件配置类型 |
| `src/core` | API 客户端、线上信封和持久化 |
| `src/shared`、`src/i18n` | 通用界面、请求状态、站点图标、链接策略和翻译 |
| `src/features/desktop` | 桌面外壳、菜单和手势、拖拽引擎、布局 store |
| `src/features/widgets` | 小组件注册表、渲染和配置窗口。组件的界面、配置和数据放在各自目录 |
| `src/features/preferences`、`src/features/wallpaper` | 用户偏好、壁纸资源和应用流程 |
| `src/features/account`、`explore`、`settings`、`layout-sync` | 账号、探索、设置窗口组合和布局备份及同步 |

新增小组件的步骤与依赖规则见 [AGENTS.md](AGENTS.md)。
