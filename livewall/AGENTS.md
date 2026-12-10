# LiveWall AGENTS

继承 [根 AGENTS.md](../AGENTS.md)。发布与运行细节见 [OPERATIONS.md](OPERATIONS.md)。

## 架构与并发

- 保持 Swift 6、AppKit、AVFoundation 原生架构，不引入第三方依赖。`LiveWallCore` 放纯逻辑，`LiveWallDesktop` 只封装 AppKit 桌面层，`LiveWall` 负责编排；以 `Package.swift` 为准。
- `AppDelegate.swift` 保存实例状态及生命周期；方法按职责放 `AppDelegate+*.swift`。extension 不新增存储属性；跨文件需要 `internal` 时不为维持 `private` 将方法搬回主文件。
- 维持 Swift 6 严格并发；Timer、通知、KVO、网络回调即便在主队列也不自动获得 actor 隔离。修改 UI 或共享状态前回到 `@MainActor`，不随意跨 actor 传非 Sendable 对象；放宽隔离须先证明线程契约。
- `SharedVideoLoadStore` 查找与插入在同一锁内，取消在锁外；`nonisolated async` 工作不能假定主 actor。解码、下载、扫描不得阻塞主 actor。
- 测试使用 `LiveWallCoreTests` executableTarget 及自建断言，新增测试在 `Tests/LiveWallCoreTests/main.swift` 登记；不改成依赖完整 Xcode/XCTest 的 `testTarget`。

## 桌面与播放

- 窗口层级由 `CGWindowLevelForKey` 推导，位于系统壁纸与桌面图标之间；保留同层竞争检测，不用单个 `wallpaper` 字符串判断系统进程。同步创建覆盖窗，等待 WindowServer bounds 稳定并统一坐标系；仅主屏用 `NSScreen.screens.first`。
- 覆盖窗静音、忽略鼠标，不阻止显示器休眠。省电状态由 `PlaybackStateResolver` 纯函数决定，系统事件只更新信号，暂停/恢复集中在 `AppDelegate.applyPlaybackState`；异步加载完成重新判断状态。
- 每屏失败与重试独立，全部槽位失败才停止调度，仅主槽位安排切换。遮挡面积使用 `CoverageGrid` 精确计算，不退回采样或 bounding box。
- 复用 `VideoLoader` 的 `AVURLAsset`，避免重复下载；不增加本地视频缓存。断网保留画面，不把网络故障当作永久无效资源。
- `CandidatePool` 随机与顺序模式均走完一轮再重排；固定播放独立于 `PlaybackOrder`，完整快照保存在加密用户库，不写回普通配置。收藏与禁用互斥，过滤不改变播放顺序或固定状态。

## 内容、安全与配置

- `catalog.json` 只存索引，与 `.sig` 配套；先验索引原始字节签名，再核对密钥标识、切片摘要及分类归属，解密后限制解压。失败不得降级放行。修改协议同时检查 `../wallpapers/src/wallpapers/export.py`。
- 远端切片只接受同源纯 `.bin` 文件名。切分类丢弃过期异步结果，成功才替换候选、勾选及记忆；失败保留当前播放。浏览窗口只读切片，独立请求序号，不覆盖播放的单份离线缓存。
- 线上/本地来源与播放顺序分别建模。本地文件接受 `file://`，不做 HTTP HEAD；ID 由绝对路径稳定生成，不使用进程随机 Hashable。文件夹不可用保留配置并回退线上，手动重载重新扫描。
- `Preferences` 逐字段容错解码，新增字段处理缺键/非法枚举并补往返测试；改变默认值不迁移已有配置。落盘失败不得静默吞掉。加密用户库缺钥或损坏不得重建覆盖，备份恢复保留原始现场和事务回滚。

## 生命周期与交互

- 创建 NSApplication 前用 `flock` 防多开，不改 PID 文件；开发豁免仅由明确真值触发。常驻菜单栏，退出、信号、系统终止统一走 `shutdown()`，不阻拦关机。
- target/action 菜单项由 `validateMenuItem(_:)` 判断可用性；更新菜单由 `UpdateState` 驱动。全局热键使用 Carbon `RegisterEventHotKey`，失败可见；菜单标题展示热键而非设置 `keyEquivalent`，避免重复触发。
- 浏览窗口关闭只清理预览与缩略图请求，不终止 App 或桌面播放。交互改动须检查真实点击、预览与关闭行为。
- 系统锁屏静态图来自 `coverUrl`，不推导 URL；失败保留现有墙纸，退出只固化已缓存静态图，不同步补图。
- App 内一键锁屏独立于 `lockScreenPreview`：默认复用锁定时主槽位正在播放的 LoadedVideo，不重新下载；关闭当前壁纸选项、无条目或加载失败时保持纯黑，禁止回退桌面壁纸或静态截图。除空格与 ⌘W 外拦截输入；会话级事件 tap 失败时明确提示降级，窗口层仍拦截。无倒计时、无自动结束，入口保留全局热键 `inAppLock`。退出、终止、`shutdown()` 撤 tap、关覆盖窗并还原 `NSApp.presentationOptions`；系统锁屏未解除不抢前台。

## 发布与验证

- 开发运行不递增 `CFBundleVersion`、不轮换清单密钥；正式发布才递增并在签名前完成。不得将 debug 与 `--bump-build` 混用。
- 开发者工具由 `Preferences.developerToolsEnabled` 控制，默认关闭；即时切换并保存，关闭时释放监控与采样。隔离边界改动检查 debug/release。
- 保留根脚本发布锁、暂存、密钥轮换、验签、晋升与回滚；内容和更新分别使用成对的 JSON/.sig；签名覆盖原始字节，不手工改写，不增加只信任 SHA-256 的降级路径。
- 纯逻辑优先 `./test.sh`，目录及备份使用对应专项测试；Shell 按根规则检查。窗口层级、播放、生命周期、浏览和锁屏改动必须注明 macOS 实机验证结果或尚未验证；探针不替代人工交互。
