# Meowv StudioNew

StudioNew 是基于 Vue、Pinia 和 Vite 的浏览器桌面，提供小组件、书签、文件夹、壁纸和账号布局同步。它可以在本地使用，也可以连接同源的 Studio API。

## 本地运行

在 `studioNew/` 中按 `package.json` 指定的 Node 和 pnpm 版本安装依赖，然后执行 `pnpm dev`。打开 `http://localhost:4002`，开发环境会把 `/api` 请求转发到本机的 API 服务。端口和代理以 [Vite 配置](vite.config.ts) 为准。

- `pnpm test <路径>` 运行指定的 Vitest 测试。
- `pnpm lint` 先检查架构依赖，再检查 Prettier 格式。只检查架构时使用 `pnpm lint:architecture`。
- `pnpm build` 生成前端产物，命令和输出目录以 [package.json](package.json) 和 [Vite 配置](vite.config.ts) 为准。

## 壁纸

用户没有自选壁纸时，启动后从同源 API 读取 Bing 当日首页图片；本地日期变化后再次启动会更新。接口不可用时回退纯色。用户一旦在壁纸应用中选择目录壁纸，默认壁纸不再覆盖该选择。

设置页的「锁屏」页集中管理锁屏行为：开启自动锁屏后可启用「长按空格自动锁屏」，按住空格约 1 秒即可锁定桌面；按住期间屏幕中央显示进度圆环，满圈后盖上锁屏，提前松开则圆环收回并取消。登录用户还可在此页开关「锁屏显示头像」：开启后锁屏底部居中显示当前账号头像，关闭则不显示；游客不提供该开关，锁屏也不显示头像。设置页的「壁纸」页保留当前壁纸预览（动态壁纸会播放），预览下方有「打开壁纸应用」按钮；壁纸应用正在管理桌面时还会出现「恢复默认壁纸」，点击后清除用户选择并重新读取 Bing 当日图片。显示效果和锁屏独立配置已移除，锁屏始终跟随桌面。改壁纸请从桌面图标、右键菜单或该入口进入壁纸应用：可浏览目录、收藏壁纸、调整显示效果，并选择由该应用接管桌面。本地文件存在当前浏览器的账号作用域内，不会上传。

壁纸应用左侧导航把电脑/手机与收藏/最近/偏好分成两组；列表滚动到底自动加载，动态壁纸缩略图在鼠标移入时播放。分类筛选保持单一下拉，并按设备与内容类型过滤（每个目录分片内嵌全量分类）；随机来源的指定分类改用多选下拉并提升菜单层级，偏好设置分组标题与设置页保持一致。点击壁纸会在同一前台调度组内打开详情窗口，关闭壁纸应用会一并关闭详情。壁纸应用的最大化为真正全屏，详情窗口尺寸随其变化。

新版和旧版读取同一格式的加密 Web 壁纸目录。开发服务可直接读取仓库中已有的旧版分片。构建新版时，用 `./build.sh studioNew` 将清单及其引用的分片同步到新版，再输出至 `build/studio-new/`。如需先重新生成目录，用 `./build.sh studioNew --with-wallpapers`。直接使用 `pnpm build` 前，可从根目录运行 `node tools/sync-wallpaper-catalog.mjs` 准备分片。

目录密钥沿用本地 `.wallpaper-key` 或环境变量 `VITE_WALLPAPER_KEY`。LiveWall 原生目录由它自己的发布流程维护。

## 时间与时区

设置页「通用」的语言下方提供时区选择，默认「跟随系统」，即始终取浏览器当前时区；选中具体时区后，锁屏时钟（日期与时间）、时钟小组件和日历的「今天」都按该时区计算，时钟小组件自己配置了时区时以组件配置优先。该偏好只保存在本机账号作用域内，不参与远端偏好同步。

## 应用图标

`src/shared/icons/assets/apps/` 下的 `<name>-256.webp` 与 `<name>-512.webp` 是唯一的应用图标资源，随仓库发布，运行时按 1x/2x 使用，不并存 SVG 版本。

在 macOS 安装 `cwebp` 后，从 `studioNew/` 执行 `bash scripts/build-app-icons.sh` 可重新生成有本机来源的图标：从系统应用、CoreTypes 和本机 `/Applications/LiveWall.app` 提取，壁纸应用优先取 LiveWall 的 `AppIcon.icns`，未安装时回退到系统图片文件夹图标。脚本直接覆盖被跟踪的文件，审阅后提交即可。`countdown` 与 `weibo` 没有本机来源，是直接提交的固定资源，脚本不会改动。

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
