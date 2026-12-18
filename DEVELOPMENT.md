# 开发与部署

各项目独立安装依赖。根脚本面向 macOS Bash，负责启动、构建和汇总部署产物；没有统一的包管理 Workspace。

## 环境与入口

| 项目 | 环境 | 本地入口 | 文档 |
| --- | --- | --- | --- |
| MeowvOS | [项目清单](meowvos/package.json)指定的 Node.js 与 pnpm | `http://localhost:4000` | [README](meowvos/README.md) |
| Blog | Node.js、Yarn | `http://localhost:4001/blog/`（根脚本） | [README](blog/README.md) |
| API | [.NET 10 SDK](api/global.json) | `http://localhost:5000` | [README](api/README.md) |
| LiveWall | macOS 26+、Swift 6、Xcode Command Line Tools | 菜单栏应用 | [README](livewall/README.md) |
| Wallpapers | Python 3.12+ | CLI | [README](wallpapers/README.md) |

```bash
git clone https://github.com/Meowv/Meowv.git
cd Meowv
```

依赖在目标项目目录安装，锁文件和版本以各项目清单为准。API 配置、FFmpeg、壁纸数据库及发布签名材料按需要准备，不随源码分发。

## 运行

在仓库根目录执行：

```bash
./run.sh meowvos
./run.sh blog
./run.sh api
./run.sh livewall
./run.sh meowvos api
./run.sh w stats
```

`run.sh` 和 `build.sh` 无参数或单独传入 `all` 时按 `meowvos`、`blog`、`api`、`livewall` 顺序处理；支持多个项目并去重。别名为 `m`、`b`、`a`、`lw`、`w`。`wallpapers` 单独执行，不包含在默认项目组内。

`run.sh` 不安装依赖；对 `meowvos`、`blog`、`api` 会终止对应端口上的现有监听进程，LiveWall 无端口。多项目通过 Ctrl+C 停止本次启动的进程。LiveWall 会接管桌面壁纸层。`./run.sh w` 默认执行 `crawl`，需要统计时明确指定 `stats`。完整参数以脚本 `--help` 为准。

## 构建与产物

```bash
./build.sh meowvos
./build.sh blog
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
| `build/meowv.com/api/<RID>/` | API 发布目录 |
| `build/livewall/LiveWall.app/` | 原生 App，不直接上传 |
| `build/meowv.com/data/livewall/` | 加密内容目录；指定 `--with-dmg` 时包含安装包和更新清单 |

全量构建在全部成功后替换 `build/`；指定项目只替换对应产物（LiveWall 同步更新配套目录）。单独构建 MeowvOS 保留已有 API 及 LiveWall 产物，具体以 `build.sh` 为准。

注意：`./build.sh api` 会整体替换 `build/meowv.com/api/`，其他 RID 的旧产物随之移除。需要多个 RID 时先备份或在部署前补齐，否则 `deploy.sh` 的增量删除会连带删除远端对应文件。

壁纸更新需要本地 SQLite、Python、Node.js 及所需加密/签名材料。可用 `WALLPAPERS_PYTHON` 指定符合要求的解释器。只更新内容时复用 LiveWall 现有目录密钥；正式 App 发布轮换密钥，配套密文、索引、签名及 App 作为同一事务晋升。不得将明文导出直接部署。详见 [Wallpapers](wallpapers/README.md) 与 [LiveWall 发布与维护](livewall/OPERATIONS.md)。

## 部署到 Windows + Nginx

维护入口统一在 [meowv.com](https://meowv.com/)：MeowvOS 位于根路径，博客首页位于 [`/blog/`](https://meowv.com/blog/)。博客文章和资源仍按构建配置叠加在站点根路径，不将整个博客产物迁到 `/blog/`。

`deploy.sh` 使用 rclone/SFTP 上传已有产物，不负责编译、配置 Nginx/TLS、注册或重启 API 服务。需要已知 SSH 主机指纹及本机 rclone。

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
```

无参数或单独传 `all` 上传两个站点；仅支持 `meowvos/m`、`blog/b`。dry-run 会连接远端但不修改远端。

脚本当前将两个站点产物都上传到 Windows 的 `C:\_qix\meowv.com`（Blog 文件叠加在根目录，部署状态分别记录），API 位于该目录的 `api/<RID>/`。执行前核实实际环境。

上传按本地 SHA-256 与上次部署记录增量处理；成功上传后清理上次记录中已消失的文件。首次部署不删除远端文件，不清理记录之外的手动文件。API 目录下 `appsettings*.json`、`*.config`、SQLite/DB 文件及附属文件始终不上传、不删除（大小写不敏感）。运行目录的其他私有数据也须单独保管。

生产 API 配置、运行数据库、服务注册和启停见 [API 运维](api/OPERATIONS.md)。部署前核对 dry-run 清单，部署后检查目标页面、服务状态、LiveWall 更新配套文件；不要将上传成功等同于运行正常。

## 验证

文档修改检查链接、路径和命令与源码的一致性。代码验证见各项目 AGENTS。根脚本调整需检查 Bash 3.2 兼容性；未明确授权不执行全量构建、发布或远端写操作。
