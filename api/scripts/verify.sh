#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)

case "${1:-}" in
  --help|-h)
    echo '用法：scripts/verify.sh [--static]。检查当前 API 路由、项目依赖、配置清单及内存 SQLite 表结构。'
    exit 0
    ;;
  ''|--static) [ "$#" -le 1 ] || exit 2 ;;
  *) echo "未知参数：$1" >&2; exit 2 ;;
esac

node "$script_dir/check-source.mjs"
python3 "$script_dir/check-schema.py"
