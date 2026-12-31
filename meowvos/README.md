# MeowvOS

[meowv.com](https://meowv.com/) · 基于 Vue 3、TypeScript、Pinia 和 Vite 的浏览器桌面系统。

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
| `src/features/file-center/`、`src/core/files/` | 文件选择、只读投递、最近文件记录与权限 |
| `src/features/preview/`、`src/core/files/preview/` | 本地只读预览窗口及格式、大小限制 |
| `src/features/camera/` | 已授权设备、单路直播和云台控制 |
| `src/features/chat/` | 公共聊天室、实时连接、消息历史和本机未读状态 |
| `src/features/desktop/` | 桌面、布局、拖拽、窗口与交互 |
| `src/features/widgets/` | 小组件注册、卡片、配置与详情 |
| `src/features/menu-bar/`、`control-center/` | 系统菜单栏与控制中心 |
| `src/features/device/` | 网络与电池等设备状态，供菜单栏和控制中心使用 |
| `src/features/app-launcher/`、`notes/`、`explore/` | 应用入口与独立功能 |
| `src/features/account/`、`layout-sync/`、`preferences/`、`settings/` | 账号、同步及设置 |
| `src/features/media/`、`music/`、`radio/` | 全局媒体会话、共享播放控件、音乐与电台应用。桌面和侧栏入口见 `src/features/widgets/`，快捷控件见 `src/features/control-center/` |
| `src/features/wallpaper/` | 壁纸应用与桌面壁纸流程 |

阶段验收与浏览器测试边界见 [应用迁移验收记录](APP_MIGRATION.md)；里面的界面和数据是当时样本，并非当前版本的操作说明。

## 文件打开与预览

- 从桌面顶部「文件」菜单或应用内的「打开」入口选择文件；「最近打开的文件」是二级菜单。移除或清除只变更当前浏览器分区的历史，不删除原文件。
- 预览首页支持搜索最近文件并在搜索框右侧切换网格和列表；标题栏右上角提供打开文件入口，列表项悬停可单条移除且支持撤销，清除全部记录走顶部「文件」菜单；窗口内可直接拖入文件。没有授权句柄的记录会标明需重新选择文件。预览时按 `I` 查看文件信息，多文件批次可按 `B` 开关侧栏、用左右方向键切换文件，按 `Esc` 收起面板。返回首页会关闭当前批次。
- 图片可预览常用格式、未压缩的 24/32 位 BMP 和含 PNG 帧的 ICO。SVG 以静态图片方式显示，不执行脚本或加载外部资源。图片支持旋转、翻转、透明网格、缩放和拖动，双击切换原始大小与适应窗口，按住 Ctrl 或 ⌘ 滚轮缩放，切换文件后还原，不写回原图。JPEG 信息面板只从文件头读取常用拍摄参数，不展示 GPS 和机身序列号。
- PDF 通过按需加载的 PDF.js 在本机预览，支持连续或单页、目录、缩略图、搜索、选文、密码解锁和按范围打印。最多 128 MiB、5000 页，每次打印最多 32 页，遵循文档权限。仅首个页面实际渲染成功后记录最近打开。FB2 仅显示文件信息。
- EPUB 根据书脊顺序阅读，可切换章节、查找和缩放。仅提取 XHTML 正文及受限的书内 PNG/JPEG，省略脚本、外部资源与复杂排版。CBZ 按文件名自然排序，逐页解码 JPEG、PNG、WebP 或 AVIF。ODT、ODS、ODP 支持简化的正文、表格和幻灯片查看，公式只读取已有值。加密或超限文档不展开。
- PSD 仅读取 8 位灰度或 RGB 合成图，支持原始数据和 PackBits，不能浏览图层。
- SQLite 在内存副本中只读查询，不合并 WAL，不开放 SQL 输入。最多 64 MiB，展示前 20 张普通表的列名、类型及每表前 32 列、50 行，二进制值仅显示大小。
- DOC、XLS 和 PPT 支持部分旧版二进制文档的正文、单元格或幻灯片文字，省略复杂排版与公式。MOBI 和 AZW3 尝试读取无保护的纯文字内容，仅支持未压缩或 PalmDOC 压缩。两类文件上限均为 32 MiB。解析失败时仅显示文件信息。
- 压缩包、数据库、旧版 Office 和 Kindle 的解析器按需在本地 Worker 中加载，分别使用 libarchive-wasm、sql.js、cfb 和 @lingo-reader/mobi-parser。单次任务超过 20 秒会终止。
- HEIC/HEIF 预览主图，TIFF 预览第一页。先使用浏览器解码，失败后在本地 Worker 中按需加载 libheif-js（LGPL-3.0）或 tiff（MIT）。TIFF 回退支持常见灰度与 RGB 条带，包括部分 LZW 和 PackBits 文件，分块、特殊色彩空间或方向可能不支持。
- Markdown 支持目录、代码高亮和受限的 Mermaid 图块，独立 Mermaid 文件可缩放。HTML、HTM、XHTML、XSL 和 XSLT 仅以源码显示，不渲染页面或执行脚本。文本支持切换原文、查找当前段、复制、行号和字号调整。默认按 BOM 或 UTF-8 解码，探测失败后尝试 GB18030，也可手动切换编码。大文本分段读取，输入关键词后可以点「跨段查找」加载预览范围内的剩余文本（最多 8 MiB）。
- JSON、JSONC 和 XML 支持格式化与可折叠树形视图，JSONL/NDJSON 逐行显示，SRT/VTT 以纯文本时间列表展示。CSV/TSV 支持筛选与按列排序，大表仅处理首段内的完整记录（最多 500 行、64 列、6000 个单元格），其余内容可切换到分段原文。音视频可调整倍速、循环和前后跳转 10 秒。
- TTF、OTF、WOFF、WOFF2 可在本地输入试样文字、调整字号。文件及声明的解压大小上限为 32 MiB，预览结束即释放字体，不安装到系统。
- ZIP、TAR、GZ、TGZ、7Z 和 RAR 支持展开目录、进入文件夹、按路径搜索和预览包内文件。按 Esc 或点返回可回到原目录，最近记录只保存压缩包。点击提取按钮可逐个另存文件，不支持系统文件选择器时使用浏览器下载。嵌套压缩包仅可提取。
- 新增压缩格式最多 64 MiB，成员声明总大小最多 128 MiB。GZ 按单个文件处理，TGZ 和 TAR.GZ 按 TAR 目录处理。压缩包最多读取 2000 个条目，单个文件解压后最多 32 MiB。跳过不安全路径及符号链接，拒绝加密、压缩比过高或校验失败的条目。
- 预览不会上传或写回。MOV、M4V、FLAC、ADTS AAC 等音视频的实际播放取决于浏览器解码能力；DOCX 支持标题目录、列表和表格，PPTX 按演示顺序逐页浏览，XLSX 支持切换工作表、保留行列坐标。三者可缩放、跨页或跨表查找。使用简化排版，Word 和 PowerPoint 可在正文后显示部分包内 PNG/JPEG 图片，不显示图表，不加载外部资源。Excel 支持部分内置日期、数字和百分比格式，仅显示非空行列，公式只读缓存值，不重新计算。宏文档和无法安全渲染的格式仅显示文件信息。原文件移走或失去授权时，按提示重新选择，不会按文件名自动替换。

## 公共聊天室

登录或刷新页面恢复登录后，桌面会自动连接公共聊天室。无需打开「聊天」即可接收新消息提醒，其他成员也能在在线列表中看到你。

- **身份**：名字和自定义头像在「设置」的账户页修改，保存并同步后在线成员可见。未设置名字时使用平台公开称呼，所有聊天成员可见在线成员和消息作者的头像。优先显示手动上传的头像，其次显示邮箱关联的 Cravatar，均不可用时显示称呼首字。
- **输入**：`@` 选择在线成员；Enter 发送，Shift + Enter 换行；列表、引用和代码块中可用 Ctrl 或 ⌘ + Enter 发送。
- **消息**：最小化或关闭窗口后，页面仍在运行时可继续接收。双击气泡可回复，悬停或聚焦可复制消息，点击引用可定位原文。菜单栏显示未读数，点击通知可定位消息，锁屏时隐藏提醒。
- **边界**：退出账号后停止接收。已读位置按服务来源和账号保存在本机，草稿只在当前会话内保留。页面关闭、挂起或重连期间不保证实时提醒，恢复连接后按本机已读位置同步未读数。

服务端配置和接口见 [Chat 运维说明](../api/OPERATIONS.md#chat)。

## 数据与构建

游客与登录账号使用独立的本地布局分区。云端没有布局时，优先保留当前账号的本地布局，再考虑游客布局；退出后恢复游客分区。同一账号的本地布局与云端版本有冲突时，先比较再选择保留哪一份，也可稍后处理。文档和最近文件不随布局上传。

壁纸目录生成于 `public/data/`，不提交 Git；需要准备或更新目录时使用根脚本。`pnpm build` 生成 `dist/`，仓库根目录执行：

```bash
./build.sh meowvos
./build.sh meowvos --with-wallpapers
```

统一产物为 `build/meowv.com/`，与 API 及 LiveWall 数据共同部署。详见 [开发与部署](../DEVELOPMENT.md)；架构和修改约束见 [AGENTS.md](AGENTS.md)。
