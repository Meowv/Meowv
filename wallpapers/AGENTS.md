# Wallpapers AGENTS

继承 [根 AGENTS.md](../AGENTS.md)。

- 使用 Python 3.12+、标准库与 SQLite，测试依赖以 `pyproject.toml` 为准；遵守当前数据模型、资源角色、UTC 时间、SQLite 布尔值约定。SQL `ORDER BY` 的裸整数是结果列位置，不当作哨兵值。
- 只采集公开接口元数据与 CDN 地址；不登录、读取 Cookie、下载媒体或绕过付费和权限检查；保留 `fee_type`、`price` 原值。默认不执行整站抓取；必要时明确范围、请求频率和 `--max-pages`。
- 不提交 `wallpapers.db`、虚拟环境、缓存、明文临时目录及加密发布生成物；不暴露加密/签名密钥。`publish` 仅生成加密前 JSON，正式部署必须经根构建流程。
- `export-livewall` 与 `../livewall/Sources/LiveWallCore/CatalogModel.swift` 同步：索引只放分类、切片摘要等元数据，不放条目；兼容性可选字段不随意提升 schemaVersion。
- 一级分类以 `parent_id IS NULL` 为准，切片覆盖整个子树；空分类只留索引。索引与切片共用 `generatedAt`，摘要以实际落盘字节核对；重写索引删除旧签名，正式加密后由根脚本签名，不能直接发布明文。
- `coverUrl` 只来自数据库 `image` 资源，不从视频推导；静态资源的 `accessible` 不等于实时可访问。
- 修改采集、数据库、导出或发布时在项目目录运行 `PYTHONPATH=src python3 -m pytest` 或定向测试；语法检查可用 `PYTHONPATH=src python3 -m compileall -q src`。涉及真实加密/签名构建，按根规则取得授权后再验证。
