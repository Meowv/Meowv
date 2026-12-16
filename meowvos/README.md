# MeowvOS

[meowv.com](https://meowv.com) · 基于 Vue 3、TypeScript、Pinia 和 Vite 的浏览器桌面系统。

提供桌面图标、文件夹、应用、小组件、菜单栏、控制中心、壁纸及账号同步。本地桌面可以独立运行，联网能力由同源 Meowv API 提供。

## 开发

进入 `meowvos/`，按 `package.json` 的 Node.js、pnpm 要求准备环境：

```bash
pnpm install --frozen-lockfile
pnpm dev                     # http://localhost:4000
pnpm typecheck
pnpm lint:architecture
pnpm test <测试路径>
```

`pnpm lint` 包含架构和格式检查，`pnpm build` 执行类型检查并生成 `dist/`。Vite 将开发环境 `/api` 请求转发至 `http://localhost:5000`，生产使用同源反向代理。

## 源码导航

| 路径 | 职责 |
| --- | --- |
| `src/app/` | 启动、功能注册、通用窗口宿主；`src/layouts/`、`src/router/` 为外壳与路由 |
| `src/domain/`、`src/contracts/` | 领域类型、持久化结构与跨层协议 |
| `src/core/` | API、网络与本地存储；`src/core/shared/` 放跨功能错误与路由状态 |
| `src/shared/`、`src/i18n/` | 通用 UI、图标、站点资源及翻译 |
| `src/features/file-center/`、`src/core/files/` | [文件中心](FILE_CENTER.md) 的选择、交接、最近文件和本地保存 |
| `src/features/books/`、`widgets/books-continue/` | 本地书架、阅读引擎、阅读位置和继续阅读卡片 |
| `src/features/markdown/`、`src/core/mermaid/` | Markdown 编辑预览、授权目录、搜索与导出，以及共享的图表渲染、清洗与调度 |
| `src/features/camera/` | 已授权设备、单路直播和云台控制 |
| `src/features/mermaid/`、`src/features/mind/`、`src/features/whiteboard/` | 流程图、思维导图、白板及各自的编辑器适配 |
| `src/shared/documents/`、`src/core/files/documentStore.ts` | 文档窗口、文件交接、分区保存、版本冲突和附件 |
| `src/features/chat/` | 公共聊天室、实时连接、消息历史和本机未读状态 |
| `src/features/desktop/` | 桌面、布局、拖拽、窗口与交互 |
| `src/features/widgets/` | 小组件注册、卡片、配置与详情 |
| `src/features/menu-bar/`、`control-center/` | 系统菜单栏与控制中心 |
| `src/features/device/` | 网络与电池等设备状态，供菜单栏和控制中心使用 |
| `src/features/app-launcher/`、`notes/`、`explore/` | 应用入口与独立功能 |
| `src/features/account/`、`layout-sync/`、`preferences/`、`settings/` | 账号、同步及设置 |
| `src/features/media/`、`music/`、`radio/` | 全局媒体会话、共享播放控件、音乐与电台应用。桌面和侧栏入口见 `src/features/widgets/`，快捷控件见 `src/features/control-center/` |
| `src/features/wallpaper/` | 壁纸应用与桌面壁纸流程 |

应用说明见 [P1 阅读、Markdown 与摄像头](P1_APPS.md) 和 [P2 流程图、思维导图与白板](P2_APPS.md)。构建、浏览器、账号同步与测试边界见 [应用迁移验收记录](APP_MIGRATION.md)。

## 公共聊天室

登录后从应用中心打开「聊天」才会连接。名字和自定义头像在「设置」的账户页修改，保存并同步后在线成员可见。未设置名字时使用平台公开称呼，未上传头像时显示称呼首字。输入 `@` 选择在线成员。Enter 发送，Shift + Enter 换行，列表、引用和代码块中可用 Ctrl 或 ⌘ + Enter 发送。

最小化或关闭窗口后，页面仍在运行时可继续接收消息。菜单栏显示未读数，点击通知可定位消息。锁屏时隐藏提醒。点击「断开连接」可停止接收。已读位置按服务来源和账号保存在本机，草稿只在当前会话内保留。刷新、关闭或挂起页面后不保证接收通知。服务端配置和接口见 [Chat 运维说明](../api/OPERATIONS.md#chat)。

## 数据与构建

游客与登录账号的本地布局分区独立。首次登录时，云端没有布局才使用游客布局建立首份云端布局；云端已有布局时采用云端副本，退出后恢复原游客分区。

壁纸目录生成于 `public/data/`，不提交 Git；需要准备或更新目录时使用根脚本。`pnpm build` 生成 `dist/`，仓库根目录执行：

```bash
./build.sh meowvos
./build.sh meowvos --with-wallpapers
```

统一产物为 `build/meowv.com/`，与 API 及 LiveWall 数据共同部署。详见 [开发与部署](../DEVELOPMENT.md)；架构和修改约束见 [AGENTS.md](AGENTS.md)。
