#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
project_dir=$(cd "$script_dir/.." && pwd)
host_project="$project_dir/src/Meowv.Api/Meowv.Api.csproj"
build=true
section=all
for arg in "$@"; do
  case "$arg" in
    --help|-h)
      echo '用法：scripts/check-studio.sh [--no-build] [--account-only | --mail-only | --providers-only | --wallpaper-only | --catalog-only]。各检查均使用临时 SQLite，--no-build 使用已有 Release。'
      exit 0
      ;;
    --no-build) build=false ;;
    --account-only|--mail-only|--providers-only|--wallpaper-only|--catalog-only)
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

if [ "$section" = mail-only ]; then
  ConnectionStrings__DefaultConnection="Data Source=$db" \
  Modules__Studio__AvatarDirectory="$assets" \
  Security__BootstrapToken="$bootstrap" \
  python3 "$script_dir/../tests/StudioMailChecks.py" "$base" "$app_log" \
    dotnet run -c Release --project "$host_project" --no-build --no-launch-profile -- \
    --contentRoot "$content_root" --urls "$base" || fail 'mail and account recovery'
  echo 'OK: studio mail checks passed'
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
  Modules__Studio__RegistrationEnabled=true \
  Modules__Studio__RequireEmailVerification=false \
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
if [ "$section" = wallpaper-only ]; then
  python3 "$script_dir/../tests/StudioAccountChecks.py" "$base" --wallpaper-only || fail 'cloud wallpaper across sessions'
  echo 'OK: studio cloud wallpaper checks passed'
  exit 0
fi
if [ "$section" = all ]; then
  python3 "$script_dir/../tests/StudioCatalogChecks.py" "$base" "$content_root" || fail 'catalog file and endpoints'
fi
if [ "$section" = all ]; then
  expect_code "$(curl -s -o "$work_dir/admin-status-before.json" -w '%{http_code}' "$base/api/studio/setup/admin" -H "X-Api-Bootstrap-Token: $bootstrap")" 200 'admin status before setup'
  python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["adminExists"] is False' "$work_dir/admin-status-before.json" || fail 'admin status before setup'
fi
expect_code "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/studio/setup/admin" -H 'Content-Type: application/json' -H "X-Api-Bootstrap-Token: $bootstrap" --data '{"username":"admin","email":"admin@example.com","password":"AdminPass1234"}')" 201 'setup admin'
if [ "$section" = all ]; then
  expect_code "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/studio/setup/admin" -H 'Content-Type: application/json' -H "X-Api-Bootstrap-Token: $bootstrap" --data '{"username":"admin2","email":"admin2@example.com","password":"AdminPass1234"}')" 409 'setup admin twice'
  expect_code "$(curl -s -o "$work_dir/admin-status-after.json" -w '%{http_code}' "$base/api/studio/setup/admin" -H "X-Api-Bootstrap-Token: $bootstrap")" 200 'admin status after setup'
  python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["adminExists"] is True' "$work_dir/admin-status-after.json" || fail 'admin status after setup'
fi

login_body="$work_dir/login.json"
expect_code "$(curl -s -o "$login_body" -w '%{http_code}' -X POST "$base/api/studio/auth/login" -H 'Content-Type: application/json' --data '{"identifier":"admin","password":"AdminPass1234"}')" 200 'login'
token=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["token"])' "$login_body")

if [ "$section" = account-only ]; then
  python3 "$script_dir/../tests/StudioAccountChecks.py" "$base" "$login_body" "$assets" || fail 'account and authorization'
  echo 'OK: studio account checks passed'
  exit 0
fi

expect_code "$(curl -s -o "$work_dir/layout.json" -w '%{http_code}' "$base/api/studio/layout" -H "Authorization: Bearer $token")" 200 'layout get'
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["exists"] is False and d["revision"]==0, d' "$work_dir/layout.json" || fail 'empty layout envelope'

layout_body='{"layout":{"pages":[[]],"dock":[]},"revision":0}'
expect_code "$(curl -s -o "$work_dir/e1.json" -w '%{http_code}' -X PUT "$base/api/studio/layout" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data "$layout_body")" 400 'layout without If-Match'
expect_code "$(curl -s -o "$work_dir/saved.json" -w '%{http_code}' -X PUT "$base/api/studio/layout" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -H 'If-Match: "layout-0"' --data "$layout_body")" 200 'layout create'
expect_code "$(curl -s -o "$work_dir/conflict.json" -w '%{http_code}' -X PUT "$base/api/studio/layout" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -H 'If-Match: "layout-0"' --data "$layout_body")" 409 'layout stale revision'
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["code"]=="revision_conflict" and "request_id" in d and d["current"]["revision"]==1, d' "$work_dir/conflict.json" || fail 'conflict envelope'

expect_code "$(curl -s -o "$work_dir/unauthorized.json" -w '%{http_code}' "$base/api/studio/admin/stats")" 401 'anonymous admin'
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["code"]=="unauthorized" and "request_id" in d, d' "$work_dir/unauthorized.json" || fail 'unauthorized envelope'

admin_id=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["user"]["id"])' "$login_body")
expect_code "$(curl -s -o "$work_dir/last-admin.json" -w '%{http_code}' -X PUT "$base/api/studio/admin/users/$admin_id/role" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data '{"role":"user"}')" 409 'last admin demote'
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["code"]=="last_admin", d' "$work_dir/last-admin.json" || fail 'last admin code'

python3 - "$work_dir/big.json" <<'PY'
import json,sys
payload={"revision":0,"layout":{"pages":[[{"id":"a","type":"link","title":"x"*3000000,"url":"https://example.com"}]],"dock":[]}}
open(sys.argv[1],'w').write(json.dumps(payload))
PY
expect_code "$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$base/api/studio/layout" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -H 'If-Match: "layout-1"' --data-binary "@$work_dir/big.json")" 413 'layout body limit'

curl -s "$base/api/modules" >"$work_dir/modules.json"
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert any(m["name"]=="studio" for m in d), "studio module missing"' "$work_dir/modules.json" || fail 'module catalog'

expect_code "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/studio/auth/logout" -H "Authorization: Bearer $token")" 200 'logout'
expect_code "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/studio/user/profile" -H "Authorization: Bearer $token")" 401 'revoked session'

for i in 1 2 3 4; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/studio/auth/login" -H 'Content-Type: application/json' --data '{"identifier":"nobody","password":"wrong-pass"}')
done
expect_code "$code" 429 'login throttle'

echo 'OK: studio checks passed'
