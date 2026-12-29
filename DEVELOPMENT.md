# 开发与部署

各项目独立安装依赖。根脚本面向 macOS Bash，负责启动、构建和汇总部署产物；没有统一的包管理 Workspace。

## 环境与入口

| 项目 | 环境 | 本地入口 | 文档 |
| --- | --- | --- | --- |
| MeowvOS | [项目清单](meowvos/package.json)指定的 Node.js 与 pnpm | `http://localhost:4000` | [README](meowvos/README.md) |
| Blog | Node.js、Yarn | `http://localhost:4001/blog/`（根脚本） | [README](blog/README.md) |
| Zitie | Node.js、pnpm | `http://localhost:4002/zitie/` | [README](zitie/README.md) |
| API | [.NET 10 SDK](api/global.json) | `http://localhost:5000` | [README](api/README.md) |
| LiveWall | macOS 26+、Swift 6、Xcode Command Line Tools | 菜单栏应用 | [README](livewall/README.md) |
| Wallpapers | Python 3.12+ | CLI | [README](wallpapers/README.md) |

```bash
git clone https://github.com/Meowv/Meowv.git
cd Meowv
```

依赖在目标项目目录安装，锁文件和版本以各项目清单为准。API 配置、FFmpeg（不再自动下载或随产物分发，由运行环境提供）、壁纸数据库及发布签名材料按需要准备，不随源码分发。

## 运行

在仓库根目录执行：

```bash
./run.sh meowvos
./run.sh blog
./run.sh zitie
./run.sh api
./run.sh livewall
./run.sh meowvos api
./run.sh w stats
```

`run.sh` 和 `build.sh` 无参数或单独传入 `all` 时按 `meowvos`、`blog`、`zitie`、`api`、`livewall` 顺序处理；支持多个项目并去重。别名为 `m`、`b`、`z`、`a`、`lw`、`w`。`wallpapers` 单独执行，不包含在默认项目组内。

`run.sh` 不安装依赖；对 `meowvos`、`blog`、`api` 会终止对应端口上的现有监听进程，字帖端口被占用时会报错退出，LiveWall 无端口。多项目通过 Ctrl+C 停止本次启动的进程。LiveWall 会接管桌面壁纸层。`./run.sh w` 默认执行 `crawl`，需要统计时明确指定 `stats`。完整参数以脚本 `--help` 为准。

## 构建与产物

```bash
./build.sh meowvos
./build.sh blog
./build.sh zitie
./build.sh api                       # 默认 win-x64
./build.sh api --rid linux-x64
./build.sh wallpapers               # 重建壁纸与 LiveWall 目录（含签名），同步到已有 build/
./build.sh meowvos --with-wallpapers
./build.sh livewall --with-dmg
```

| 产物 | 用途 |
| --- | --- |
| `build/meowv.com/` | MeowvOS 静态站点 |
| `build/blog/` | Blog 静态站点（首页在 `/blog/`，其余叠加到站点根路径） |
| `build/zitie/` | 字帖静态站点，独立部署到 [字帖目录](https://meowv.com/zitie/) |
| `build/meowv.com/api/<RID>/` | API 发布目录 |
| `build/livewall/LiveWall.app/` | 原生 App，不直接上传 |
| `build/meowv.com/data/livewall/` | 加密内容目录；指定 `--with-dmg` 时包含安装包和更新清单 |

全量构建在全部成功后替换 `build/`；指定项目只替换对应产物（LiveWall 同步更新配套目录）。单独构建 MeowvOS 保留已有 API 及 LiveWall 产物，具体以 `build.sh` 为准。

注意：`./build.sh api` 会整体替换 `build/meowv.com/api/`，其他 RID 的旧产物随之移除；需要多个 RID 时先备份或在发布前补齐。`deploy.sh` 不处理 `api/`，不会连带删除远端 API 文件。

壁纸更新需要本地 SQLite、Python、Node.js 及所需加密/签名材料。可用 `WALLPAPERS_PYTHON` 指定符合要求的解释器。只更新内容时复用 LiveWall 现有目录密钥；正式 App 发布轮换密钥，配套密文、索引、签名及 App 作为同一事务晋升。不得将明文导出直接部署。详见 [Wallpapers](wallpapers/README.md) 与 [LiveWall 发布与维护](livewall/OPERATIONS.md)。

## 部署到 Windows + Nginx

维护入口统一在 [meowv.com](https://meowv.com/)：MeowvOS 位于根路径，博客首页位于 [`/blog/`](https://meowv.com/blog/)。博客文章和资源仍按构建配置叠加在站点根路径，不将整个博客产物迁到 `/blog/`。

`deploy.sh` 使用 rclone/SFTP 上传已有产物，并可通过 `api` 项目发布后端；不负责配置 Nginx/TLS 或注册服务。需要已知 SSH 主机指纹及本机 rclone；API 发布还需要可执行远程 PowerShell 且能停止、启动对应 Windows 服务的 SSH 账号。

在仓库根目录创建被 Git 忽略的 `.deploy.env`，权限设为 `600`：

```dotenv
DEPLOY_HOST='user@example.com'
DEPLOY_PORT=22
DEPLOY_PASSWORD=''
```

密码字段可留空交互输入；填写时使用 rclone obscure 的结果，仍按敏感凭据保护。环境变量可覆盖同名配置。实际目标地址以服务器为准。

```bash
./deploy.sh meowvos --dry-run
./deploy.sh meowvos
./deploy.sh blog --dry-run
./deploy.sh blog
./deploy.sh zitie
```

无参数或单独传 `all` 部署全部项目（`meowvos`、`blog`、`zitie`、`api`）；支持 `meowvos/m`、`blog/b`、`zitie/z`、`api/a`。`--build` 先执行 `build.sh` 构建所选项目。dry-run 会连接远端但不修改远端，也不停止服务。

脚本将站点产物上传到 Windows 服务器的站点根目录（地址见 `.deploy.env`；Blog 文件叠加在根目录，字帖仅上传到 `/zitie/`，部署状态分别记录）。执行前核实实际环境。

静态站点上传按本地 SHA-256 与上次部署记录增量处理；成功上传后清理上次记录中已消失的文件。首次部署不删除远端文件，不清理记录之外的手动文件。静态部署时 `api/` 不参与上传、删除和状态记录。

### API 部署

API 由同一个 `deploy.sh` 的 `api` 项目发布（`./deploy.sh` 默认也会执行）；远端 Windows 服务名由脚本中的 `DEFAULT_API_SERVICE` 决定，可用环境变量或 `.deploy.env` 的 `API_SERVICE` 覆盖。远端需 Windows OpenSSH，当前 SSH 账号可读取 API 目录和执行 `Stop-Service`/`Start-Service`；部署配置沿用 `.deploy.env` 与 rclone。

```bash
./deploy.sh api --dry-run
./deploy.sh api
./deploy.sh api --build      # 先构建再发布
```

脚本读取远端文件哈希，仅上传有变化的 `Meowv.Api.exe` 到远端 API 目录下的 `.deploy\staging\`；随后停止服务、把待替换文件备份到同一 API 目录下的 `.deploy\backups\`（保留最近 3 份）、替换程序文件并启动，轮询远端 `/api/v1/system/health/ready`；启动或健康检查失败时恢复备份并重启旧版本。停机窗口为一次服务停止和启动，不混跑新旧实例。`appsettings*.json`、数据库、`data/`、`identity/` 等生产配置与运行数据不上传、不替换、不删除。

可通过环境变量或 `.deploy.env` 覆盖 `API_SERVICE`（服务名）、`API_REMOTE_DIR`（远端 API 目录，默认值见脚本）、`API_HEALTH_URL`（远端健康检查地址，默认值见脚本）、`DEPLOY_SSH_KEY`（SSH 私钥路径；未指定时使用 OpenSSH 默认密钥与 `~/.ssh/config`）。`--dry-run` 只读取远端状态和哈希，不上传文件，也不停止服务。

生产 API 配置、运行数据库、服务注册和启停见 [API 运维](api/OPERATIONS.md)。部署前核对 dry-run 清单，部署后检查目标页面、服务状态、LiveWall 更新配套文件；不要将上传成功等同于运行正常。

## 验证

文档修改检查链接、路径和命令与源码的一致性。代码验证见各项目 AGENTS。根脚本调整需检查 Bash 3.2 兼容性；未明确授权不执行全量构建、发布或远端写操作。
