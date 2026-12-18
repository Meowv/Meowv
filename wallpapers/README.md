# Wallpapers

Python / SQLite 壁纸元数据采集器，为 MeowvOS 与 LiveWall 生成壁纸目录。只采集公开元数据和 CDN 地址，默认不下载媒体。

## 使用

需要 Python 3.12+，运行时仅依赖标准库。在 `wallpapers/` 中执行：

```bash
PYTHONPATH=src python3 -m wallpapers stats
PYTHONPATH=src python3 -m wallpapers crawl --device desktop --content dynamic --max-pages 2
PYTHONPATH=src python3 -m wallpapers check
```

`crawl` 默认 `--mode incremental`；`--mode quick` 仅抓第一页，`--mode full` 完整遍历（符合全量校对条件时标记长期失踪记录），`--refresh` 等同 full。支持设备、静态/动态、分类、关键词和页数限制。`check` 通过 HEAD 检查 CDN 地址；默认数据库为 `wallpapers.db`。完整参数使用 `PYTHONPATH=src python3 -m wallpapers <命令> --help` 查看。

## 目录

| 路径 | 职责 |
| --- | --- |
| `src/wallpapers/cli.py` | CLI |
| `src/wallpapers/pipeline.py`、`src/wallpapers/sources/` | 采集和数据源 |
| `src/wallpapers/db.py` | SQLite 与迁移 |
| `src/wallpapers/publish.py`、`src/wallpapers/export.py` | Web 目录及 LiveWall 导出 |
| `tests/` | 测试 |

## 生成数据

在仓库根目录执行：

```bash
./build.sh wallpapers
# 或同时构建 MeowvOS
./build.sh meowvos --with-wallpapers
```

直接调用 `publish` 只生成加密前 Web JSON；`export-livewall` 只生成 LiveWall 明文索引和切片。建议导出至临时目录，例如在本项目下：

```bash
PYTHONPATH=src python3 -m wallpapers export-livewall --output-dir /tmp/livewall-export
```

`--output-dir` 是 `livewall/` 的父目录。默认导出电脑动态壁纸，使用活动记录及可用视频预览地址，静态封面从 `image` 资源读取。索引不包含完整壁纸条目；切片按全部及一级分类子树划分。

根脚本负责生成加密目录、校验摘要、签名及同步部署数据。不得直接发布中间 JSON。发布契约见 [LiveWall 运维](../livewall/OPERATIONS.md)。

## 验证

```bash
python3 -m pip install -e '.[test]'
PYTHONPATH=src python3 -m pytest
```

修改范围、数据安全与验证约束见 [AGENTS.md](AGENTS.md)。
