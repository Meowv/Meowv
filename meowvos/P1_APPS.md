# P1 应用迁移与验证

在应用中心搜索「阅读」「Markdown」或「摄像头」即可打开。三个应用使用通用窗口、桌面快捷方式和 Dock 固定机制，不改已有桌面布局。文件关联见 [文件中心](FILE_CENTER.md)。桌面右键菜单不变，只有桌面位于前台时才显示左上角「文件」菜单。

## 实现范围

| 功能 | 沿用的能力 | 本次接入与限制 |
| --- | --- | --- |
| 阅读 | 格式解析、分页、页面缓存、Three.js 翻页与书籍指纹 | 重写书架、阅读窗口、二维视图与进度仓储。单窗口读一本书，多文件按顺序接收。减少动态效果或 WebGL 不可用时走二维视图。窄窗口默认单页并放大重排文字，可手动切换单双页和字号。无内置书籍，不保留原文件副本。 |
| 继续阅读 | 小组件图库、宿主的 `open-app` 事件和阅读窗口 | 只提供 2×2。图库使用静态样例，桌面和侧边栏从本地书架读取最近一本书。无句柄时提示重新选择，指纹一致后恢复。 |
| Markdown | Markdown 解析、代码高亮、知识索引、搜索 Worker、D3 图谱、Mermaid 清洗与本地导出 | 重写文件树、标签和预览。每个标签保留独立的浏览器原生编辑区、选区与撤销记录。窄窗口只展示编辑或预览。锁屏、最小化或切到后台时保存待写入的草稿并暂停预览和图谱，保留编辑区。支持普通链接、Wiki 链接及授权目录中的图片。移动文件不会自动改写其他文档的链接。 |
| 摄像头 | 现有账号登录、用户授权、设备和播放会话 API | 选择设备后手动播放。原生 HLS 优先，必要时加载 hls.js。初始静音，切设备、隐藏或关闭后销毁播放器并尝试释放票据。断流后由用户重试。云台仅在正在播放时可用，按次操作。 |

## 数据与边界

- 书架、分页索引、最近目录与草稿按服务端来源和账号隔离。普通登出保留分区，删除账号后清理对应缓存及句柄。阅读进度记录固定页码或重排章节内位置，排版变化后页码可能改变。书架写入比较版本，发现冲突时保留已有的新记录并提示重新打开。
- 布局中的继续阅读配置仅为 `{ "widgetType": "booksContinue" }`。前端注册表和备份校验与 API 的 `WidgetType`、`WidgetConfig`、`WorkspaceJsonContext`、`LayoutValidator` 对应。布局不携带书名、位置、文档正文、句柄或播放地址。旧版服务端不认识新增组件，联调时使用含此契约的 API。
- Markdown 自动保存只写当前账号的本地草稿。保存原文件前由文件中心检查外部更改。下载不会标记为已写回。草稿失败时可取消关闭，或再次明确放弃修改。不支持目录 API 的浏览器仍可编辑单文件和下载。
- 工作区跳过隐藏项和常见构建缓存，扫描可取消。索引只处理大小不超过 2 MiB 的文档，累计上限 32 MiB，图谱取前 400 篇。删除仅支持文件或空目录。移动使用复制后复核源条目再删除的方式，无法提供原子操作保证。意外中断时检查两端副本。不要用唯一原件测试。
- 预览禁用原始 HTML，不自动获取远程图片。图表先清洗再测量，PNG、PDF 和 DOCX 使用本地栅格化。导入和导出不会把文档上传到后端。摄像头的播放地址必须匹配当前同源 API 与同一会话，票据仅在内存使用。

## 定向验证记录

在 `meowvos/` 运行以下定向检查。构建、全量测试和联调见 [P0～P2 验收记录](APP_MIGRATION.md)。

```sh
pnpm typecheck
pnpm lint:architecture
pnpm test src/features/books src/features/camera src/features/markdown \
  src/features/widgets/registry.spec.ts src/features/widgets/books-continue \
  src/app/registry.spec.ts src/app/bootstrap.spec.ts src/features/file-center src/core/files \
  src/features/desktop/DesktopShell.keyboard.spec.ts src/features/layout-sync \
  src/shared/icons/icons.spec.ts src/app/windows/WindowHost.spec.ts \
  src/app/windows/StageManager.spec.ts src/i18n/messages.spec.ts \
  src/core/api/endpoints.spec.ts src/features/menu-bar/systemMenu.spec.ts
```

本轮通过类型、架构、定向测试与新增模块的格式检查。Edge 使用独立会话、合成文件和浏览器私有临时目录。以下步骤可用于复测。

1. 将 TXT 拖入桌面并选择阅读，翻页后刷新。使用持久句柄的样本恢复到第 3 页。桌面与侧边栏各添加一张继续阅读卡片，点击均回到第 3 页。两个标签页同时打开时，旧标签未覆盖新进度。七种格式的最小样本均能打开。另测了三维翻页、禁用 WebGL 后二维回退、损坏 PDF 返回书架。
2. 从桌面拖入 Markdown，切换标签、编辑、取消关闭，再保留草稿并重新打开。工作区内验证新建、重命名、移动、取消和确认删除、标签、搜索、写回以及图谱筛选。窄窗口检查深色预览。导出 MD、HTML、DOCX、PNG 和 PDF，打开检查图表节点与连线。关闭目录和保存选择器后验证下载降级。
3. 未登录时点击摄像头登录入口，确认打开系统登录窗。模拟授权和设备接口，播放本地生成的无音轨 HLS 测试视频，验证实际解码、默认静音、不支持的云台型号、切换设备与关闭时释放。未访问真实设备。
4. 用游客与两个模拟账号的独立 IndexedDB 记录测试分区清理。只清除目标分区，另外两个分区不变。

摄像头实机播放、云台和上游授权失效的实机验收已取消，保留现有功能。合成文件的验证范围限于所测出版物与排版。

后续应用可复用 `FeatureWindow.files` 和 `WindowFiles`。Markdown 与流程图共用 `src/core/mermaid/` 的串行调度、渲染与 SVG 清洗，各应用自行组织导出。
