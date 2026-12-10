# LiveWall

macOS 原生动态壁纸应用（界面名「动态壁纸」），使用 Swift 6、AppKit、AVFoundation，将线上或本地 MP4 播放在桌面层。

支持多屏、随机/顺序/固定播放、分类浏览、收藏、全局快捷键、省电策略及备份恢复。需要 macOS 26.0+；系统锁屏预览有版本与权限限制，不等同于 App 内锁屏。

## 开发

需要 Xcode Command Line Tools，不依赖完整 Xcode 或第三方 Swift 包。在 `livewall/` 下：

```bash
./run.sh                       # debug 运行，会接管桌面壁纸层
./run.sh --release             # release 开发运行
./test.sh                      # Core 测试
bash test-preview.sh           # 预览/退出专项
bash tools/test-catalog.sh     # 目录专项
bash tools/test-backup.sh      # 备份专项
```

通过菜单栏正常退出。开发运行不递增 build 号；默认禁止多实例。测试为 SwiftPM 可执行目标，不使用 XCTest。

## 源码结构

| 路径 | 职责 |
| --- | --- |
| `Sources/LiveWallCore/` | 配置、清单、播放策略等可测试逻辑 |
| `Sources/LiveWallDesktop/` | AppKit 桌面层窗口与层级探测 |
| `Sources/LiveWall/` | App、菜单栏、播放器、浏览、锁屏及更新编排 |
| `Tests/LiveWallCoreTests/` | SwiftPM 自建断言测试运行器 |
| `Tests/LiveWallAppTests/` | App 层定向测试，由 `test-preview.sh` 直接编译，不进入 SwiftPM |
| `Resources/` | App 资源与 Info.plist |
| `tools/` | 签名、打包辅助及专项验证 |

## 发布

在仓库根目录执行：

```bash
./build.sh livewall --with-dmg
./deploy.sh meowvos --dry-run
```

App、目录密钥、加密切片、签名与更新文件须匹配。线上内容与更新位于 `https://meowv.com/data/livewall/`。详细流程及限制见 [OPERATIONS.md](OPERATIONS.md)，代码修改边界见 [AGENTS.md](AGENTS.md)。
