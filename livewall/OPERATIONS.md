# LiveWall 运行与发布

开发命令、源码入口见 [README.md](README.md)，不可破坏的实现约束见 [AGENTS.md](AGENTS.md)。

## 运行与数据

LiveWall 默认单实例，开发时 `./run.sh --allow-multiple` 显式放开；多实例豁免下不执行要求独占锁的备份恢复。通过菜单正常退出，`pkill -x LiveWall` 也走清理流程。

| 路径 | 内容 |
| --- | --- |
| `~/Library/Application Support/com.meowv.livewall/` | 用户配置、数据库、缓存等 |
| `~/Library/Logs/com.meowv.livewall/livewall.log` | 运行日志 |
| `~/Downloads/livewall/` | 手动下载的壁纸 |

具体路径以 [`LiveWallPaths.swift`](Sources/LiveWallCore/LiveWallPaths.swift) 为准；配置以 [`Preferences.swift`](Sources/LiveWallCore/Preferences.swift) 为准。`config.json` 保存普通设置，收藏、禁用、固定条目等在 `user-library.sqlite3` 中逐条加密，同目录 `.user-library-key` 必须与数据库一起保管。缺少密钥、认证失败或迁移冲突时保留原数据，不重新生成密钥覆盖旧库。`DataCache/` 保存最近成功读取的加密索引及一份切片，签名配套保留；不保存明文回退或本地视频缓存。

「备份与恢复」导出免密码 `.livewallbackup` 单文件，含设置、快捷键、收藏、禁用、固定条目、顺序、本地文件夹路径与每屏记忆，不含视频、缓存、日志、开机自启状态和系统墙纸恢复记录。持有文件即可恢复，请保护文件。导入确认后重启，在独占实例锁下执行替换；原数据保存在 `Backups/restore-<事务 ID>/`，包括可用的备份和原始配置、数据库、密钥及 WAL/SHM。中断后继续或回滚，验证失败还原，无法回滚时停止加载并保留材料。恢复不覆盖本机原墙纸记录。自动备份不自动删除。

## 系统集成与限制

- macOS 26.0+。App 内一键锁屏并非系统安全锁屏：锁定时屏蔽 App 输入，系统快捷键的会话级事件 tap 需要辅助功能权限；未授权时明确提示并仅保留窗口级拦截。多指系统手势无公开屏蔽 API。通过空格或 ⌘W 退出，不自动结束。
- 系统锁屏预览独立于 App 内锁屏。静态图使用 `coverUrl`；macOS 27 上尝试 Aerial 动态预览，其格式并非公开稳定 API，可能影响被替换的 Apple 槽位和系统屏保，系统更新或重新下载可能覆盖。失败回退静态图，退出保留已准备好的当前静态图，关闭锁屏预览时恢复原墙纸记录。
- 浏览窗口只搜索当前已加载列表；线上收藏/禁用与本地来源不同。网络离线只能使用已验证的可用缓存，收藏条目的元数据与媒体可访问性不是一回事。窗口关闭不会终止桌面播放。
- 快捷键冲突、注册失败及保存失败必须可见；已配置的有效快捷键保留。具体交互和设置以当前 App 为准。

## 内容目录与签名

线上目录 `https://meowv.com/data/livewall/`：

| 文件 | 用途 |
| --- | --- |
| `catalog.json` | schema v2 分类索引、切片摘要、加密/压缩格式及 keyID，不包含壁纸条目 |
| `catalog.json.sig` | 原始索引字节的 Ed25519 签名 |
| `all.<摘要>.bin`、`category.<id>.<摘要>.bin` | gzip + AES-GCM 加密切片 |
| `version.json`、`version.json.sig` | 更新清单及其签名 |
| DMG | 安装包，按更新清单 SHA-256 验证 |

客户端验证索引签名、密钥标识、密文摘要，解密并限制解压至 16 MiB，再校验内容和分类归属；失败只使用已验证的配套缓存，绝不降级为明文或未签名数据。加密用于避免直接阅读，不是访问控制。

`wallpapers export-livewall` 仅生成中间 JSON，不加密、不签名。根 `./build.sh wallpapers` 复用 `.livewall-key` 更新目录并签名；正式 App 发布生成新目录加密密钥、嵌入 App，并重新生成所有配套切片。Ed25519 签名私钥与目录加密密钥不同，位于 `~/.livewall-signing/version-key.txt`，不进入 Git。签名工具为 [`tools/sign-version.swift`](tools/sign-version.swift)。

变更签名密钥须同步更新客户端内嵌公钥、重新发布并重签 `CatalogTests.swift`、`CatalogCryptoTests.swift`、`UpdateSignatureTests.swift` 的固定测试向量。测试向量的原始 JSON 需保留精确字节，用 `printf '%s'` 写临时文件后执行 `./tools/sign-version.swift sign --json <临时文件>`；正式产物仍经带 `--catalog` 或 `--dmg` 的摘要核对流程。不要改写已签名文件。

## 正式发版

发布前准备本地壁纸数据库、Node.js、Python、Swift、目录加密材料及签名私钥。仓库根目录：

```bash
./build.sh livewall --with-dmg
./deploy.sh meowvos --dry-run
./deploy.sh meowvos
```

发布构建使用锁和事务暂存：新密钥、App、切片、索引及签名校验一致后一起晋升，失败保留旧产物；信号中断先回滚，下次构建按 `.livewall-promotion.json` 恢复事务或清理备份。禁止手工绕开这条链路或同时修改多个配套目录。

`CFBundleShortVersionString` 由维护者决定；发布 build 号按已有 App 与版本清单递增。开发 `run.sh`、`build.sh --debug`、`build.sh --development` 不轮换密钥、不递增 build。子项目正式 `build.sh`、`make-dmg.sh` 进入根发布流程，`make-dmg.sh --no-build` 仅用于内部打包。单独构建 App 未带 `--with-dmg` 时，新目录会使旧密钥安装包不再匹配，发布流程清除相应旧更新文件；分发请使用同批 DMG。

更新由 `CFBundleVersion` 对应的 `build` 判断。App 先验签版本清单，再按必填 SHA-256 验证 DMG；仅下载并交由用户安装，不自动覆盖运行中的 App。换钥后的新版 App 需先联网取得对应目录，旧密钥缓存不可复用。

## DMG 打包

`make-dmg.sh` 先生成可读写镜像、定制背景与 Finder 布局，再转换为压缩镜像。需要 Finder 自动化授权、Command Line Tools 的 `tiffutil`、`SetFile`、`GetFileInfo` 及 Swift。默认挂载点 `/Volumes/LiveWall`，同名卷先推出；卷名和背景引用保持一致。背景由 `tools/make-dmg-background.swift` 生成；调整 App/Applications 坐标须同步背景图及 `APP_ITEM_POS` / `DROP_ITEM_POS`。

发布版使用 ad-hoc 签名、未公证，其他 Mac 可能需要在系统设置「隐私与安全性」允许打开。不要把本地签名等同于 Apple 公证。

## 发布验收

确认本地 App 的 keyID、切片密钥、索引摘要与签名一致，更新清单及 DMG 属于同次构建；检查 dry-run 清单后才部署。部署后核对线上配套文件并在目标 macOS 验证启动、更新检查、播放及退出。静态检查不能代替实际系统交互。
