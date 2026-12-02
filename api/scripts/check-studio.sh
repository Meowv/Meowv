#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
project_dir=$(cd "$script_dir/.." && pwd)
host_project="$project_dir/src/Meowv.Api/Meowv.Api.csproj"
build=false
section=all
for arg in "$@"; do
  case "$arg" in
    --help|-h)
      echo '用法：scripts/check-studio.sh [--build | --no-build] [--providers-only | --catalog-only]。默认使用已有 Release，检查使用临时 SQLite 和合成邮件。'
      exit 0
      ;;
    --build) build=true ;;
    --no-build) build=false ;;
    --providers-only|--catalog-only)
      if [ "$section" != all ]; then echo '请选择一个定向检查。' >&2; exit 2; fi
      section=${arg#--}
      ;;
    *) echo "未知参数：$arg" >&2; exit 2 ;;
  esac
done

port=${PORT:-5099}
python3 - "$port" <<'PY'
import socket, sys
try:
    port = int(sys.argv[1])
    if not sys.argv[1].isascii() or not sys.argv[1].isdecimal() or not 1 <= port <= 65535:
        raise ValueError()
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", port))
except (ValueError, OSError):
    sys.exit("检查端口无效或已占用，请通过 PORT 指定一个空闲端口。")
PY
base="http://127.0.0.1:$port"
bootstrap='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/meowv-studio-check.XXXXXX")
content_root="$work_dir/content"
mkdir "$content_root"
cp "$project_dir/src/Meowv.Api/appsettings.json" "$content_root/appsettings.json"
db="$work_dir/studio.db"
assets="$work_dir/assets"
app_log="$work_dir/app.log"
app_pid=''

cleanup() {
  if [ -n "$app_pid" ]; then
    pkill -TERM -P "$app_pid" 2>/dev/null || true
    kill "$app_pid" 2>/dev/null || true
    wait "$app_pid" 2>/dev/null || true
    app_pid=''
  fi
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; echo "log: $app_log" >&2; exit 1; }
expect_code() {
  actual=$1; expected=$2; label=$3
  [ "$actual" = "$expected" ] || fail "$label expected HTTP $expected, got $actual"
}

if [ "$build" = true ]; then
  dotnet build "$host_project" -c Release -v quiet >/dev/null
fi

if [ "$section" = all ]; then
  Modules__Studio__AvatarDirectory="$assets" \
  Security__BootstrapToken="$bootstrap" \
  python3 "$script_dir/../tests/StudioEmailChecks.py" "$base" "$db" \
    dotnet run -c Release --project "$host_project" --no-build --no-launch-profile -- \
    --contentRoot "$content_root" --urls "$base" || fail 'Studio email and sync'
  exit 0
fi

if [ "$section" = providers-only ]; then
  python3 "$script_dir/../tests/StudioProvidersChecks.py" --prepare "$content_root" || fail 'prepare weather location fixture'
fi

start_api() {
  local enabled=$1
  ConnectionStrings__DefaultConnection="Data Source=$db" \
  Modules__Studio__Enabled="$enabled" \
  Modules__Studio__AvatarDirectory="$assets" \
  Security__BootstrapToken="$bootstrap" \
  dotnet run -c Release --project "$host_project" --no-build --no-launch-profile -- \
    --contentRoot "$content_root" --urls "$base" >>"$app_log" 2>&1 &
  app_pid=$!

  local attempt
  for attempt in $(seq 1 60); do
    kill -0 "$app_pid" 2>/dev/null || fail 'isolated API process exited before startup'
    if curl -fsS "$base/api/health" >/dev/null 2>&1; then return; fi
    sleep 0.5
  done
  fail 'API did not become ready'
}

start_api true
expect_code "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/health")" 200 'health'
if [ "$section" = catalog-only ]; then
  python3 "$script_dir/../tests/StudioCatalogChecks.py" "$base" "$content_root" --check-icons-and-limit || fail 'catalog, icons and read limit'
  cleanup
  start_api false
  expect_code "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/studio/preset-categories")" 404 'catalog with Studio disabled'
  expect_code "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/studio/favicon?url=https%3A%2F%2Fgithub.com")" 404 'favicon with Studio disabled'
  expect_code "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/health")" 200 'host health with Studio disabled'
  cleanup
  start_api true
  expect_code "$(curl -s -o "$work_dir/catalog-restart.json" -w '%{http_code}' "$base/api/studio/preset-categories")" 200 'catalog re-enabled'
  python3 -c 'import json,sys; assert [row["name"] for row in json.load(open(sys.argv[1]))["categories"]] == ["Recovered"]' "$work_dir/catalog-restart.json" || fail 'custom catalog persisted across restart'
  echo 'OK: studio catalog, module isolation and catalog restart checks passed'
  exit 0
fi
if [ "$section" = providers-only ]; then
  python3 "$script_dir/../tests/StudioProvidersChecks.py" "$base" || fail 'weather and trending providers'
  echo 'OK: studio provider checks passed'
  exit 0
fi
