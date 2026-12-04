# Meowv StudioNew

StudioNew 是基于 Vue、Pinia 和 Vite 的浏览器桌面，提供小组件、书签、文件夹、壁纸和账号布局同步。它可以在本地使用，也可以连接同源的 Studio API。

## 本地运行

在 `studioNew/` 中按 `package.json` 指定的 Node 和 pnpm 版本安装依赖，然后执行 `pnpm dev`。打开 `http://localhost:4002`，开发环境会把 `/api` 请求转发到本机的 API 服务。端口和代理以 [Vite 配置](vite.config.ts) 为准。

- `pnpm test <路径>` 运行指定的 Vitest 测试。
- `pnpm lint` 先检查架构依赖，再检查 Prettier 格式。只检查架构时使用 `pnpm lint:architecture`。
- `pnpm build` 生成前端产物，命令和输出目录以 [package.json](package.json) 和 [Vite 配置](vite.config.ts) 为准。

## 壁纸

设置页支持纯色、HTTPS 图片或视频，以及本地图片和视频。锁屏可以跟随桌面，也可以单独配置。本地文件存在当前浏览器的账号作用域内。

从桌面图标、右键菜单或设置页打开「壁纸」应用，可浏览目录、收藏壁纸，并选择由该应用接管桌面。

新版和旧版读取同一格式的加密 Web 壁纸目录。开发服务可直接读取仓库中已有的旧版分片。构建新版时，用 `./build.sh studioNew` 将清单及其引用的分片同步到新版，再输出至 `build/studio-new/`。如需先重新生成目录，用 `./build.sh studioNew --with-wallpapers`。直接使用 `pnpm build` 前，可从根目录运行 `node tools/sync-wallpaper-catalog.mjs` 准备分片。

目录密钥沿用本地 `.wallpaper-key` 或环境变量 `VITE_WALLPAPER_KEY`。LiveWall 原生目录由它自己的发布流程维护。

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
