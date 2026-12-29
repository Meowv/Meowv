#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# 当前生产新服务名；旧版 API 下线后按实际服务名调整，也可用 API_SERVICE 覆盖。
DEFAULT_API_SERVICE='NewMeowv.Api'
SELECTED_PROJECTS=()
DRY_RUN=0
SAW_ALL=0
DO_BUILD=0
CACHE_DIR="$ROOT_DIR/.deploy-cache"
TEMP_FILES=()
SSH_CONTROL_DIR=''
API_WORK_DIR=''
SSH_CONTROL_PATH=''
HAS_API=0

usage() {
  cat <<EOF
用法：
  ./deploy.sh [all | blog/b zitie/z meowvos/m api/a ...] [--dry-run] [--build]

无项目参数时部署全部（meowvos、blog、zitie、api）；只使用 build/ 中已有产物，不执行构建。
--build    发布前先执行 ./build.sh <所选项目...>
MeowvOS 与 Blog 均上传到远端 meowv.com 根目录，Blog 文件叠加在根路径（首页为 blog/index.html），字帖独立上传到 meowv.com/zitie/，各自记录部署状态；静态部署不上传也不删除 api/。
API（默认 win-x64）通过 SSH 读取远端哈希，仅暂存上传有变化的 Meowv.Api.exe；随后停止 Windows 服务（默认 ${DEFAULT_API_SERVICE}，可用 API_SERVICE 覆盖），备份并替换程序后启动，轮询 /api/v1/system/health/ready，失败时自动回滚。不替换 appsettings*.json、数据库、data/、identity/ 等运行数据。
macOS 生成的 .DS_Store 不参与上传和删除。
--dry-run  连接服务器并预览需要上传、删除或替换的内容，不修改远端，也不停止服务
SSH 私钥可用环境变量或 .deploy.env 的 DEPLOY_SSH_KEY 指定，未指定时使用 OpenSSH 默认配置。
EOF
}

fail() {
  echo "错误：$*" >&2
  exit 1
}

for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --dry-run) DRY_RUN=1 ;;
    --build) DO_BUILD=1 ;;
    all) SAW_ALL=1 ;;
    zitie|z) SELECTED_PROJECTS+=(zitie) ;;
    blog|b) SELECTED_PROJECTS+=(blog) ;;
    meowvos|m) SELECTED_PROJECTS+=(meowvos) ;;
    api|a) SELECTED_PROJECTS+=(api) ;;
    *) fail "未知参数：${arg}" ;;
  esac
done

if [ "$SAW_ALL" -eq 1 ] && [ -n "${SELECTED_PROJECTS[*]:-}" ]; then
  fail "all 不能与其他项目混用。"
fi
if [ -z "${SELECTED_PROJECTS[*]:-}" ]; then
  SELECTED_PROJECTS=(meowvos blog zitie api)
fi

PROJECTS=()
for project in "${SELECTED_PROJECTS[@]}"; do
  case " ${PROJECTS[*]:-} " in
    *" $project "*) ;;
    *) PROJECTS+=("$project") ;;
  esac
done

HOST_OVERRIDE="${DEPLOY_HOST-}"
PORT_OVERRIDE="${DEPLOY_PORT-}"
PASSWORD_OVERRIDE="${DEPLOY_PASSWORD-}"
API_SERVICE_OVERRIDE="${API_SERVICE-}"
API_REMOTE_DIR_OVERRIDE="${API_REMOTE_DIR-}"
API_HEALTH_URL_OVERRIDE="${API_HEALTH_URL-}"
SSH_KEY_OVERRIDE="${DEPLOY_SSH_KEY-}"
if [ -f "$ROOT_DIR/.deploy.env" ]; then
  source "$ROOT_DIR/.deploy.env"
fi
DEPLOY_HOST="${HOST_OVERRIDE:-${DEPLOY_HOST:-}}"
DEPLOY_PORT="${PORT_OVERRIDE:-${DEPLOY_PORT:-22}}"
DEPLOY_PASSWORD="${PASSWORD_OVERRIDE:-${DEPLOY_PASSWORD:-}}"
DEPLOY_SSH_KEY="${SSH_KEY_OVERRIDE:-${DEPLOY_SSH_KEY:-}}"
API_SERVICE="${API_SERVICE_OVERRIDE:-${API_SERVICE:-$DEFAULT_API_SERVICE}}"
API_REMOTE_DIR="${API_REMOTE_DIR_OVERRIDE:-${API_REMOTE_DIR:-C:/_qix/meowv.com/api/win-x64}}"
API_HEALTH_URL="${API_HEALTH_URL_OVERRIDE:-${API_HEALTH_URL:-http://127.0.0.1:5001/api/v1/system/health/ready}}"

[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$ ]] || fail "请在 .deploy.env 中设置 DEPLOY_HOST。"
[[ "$DEPLOY_PORT" =~ ^[0-9]+$ ]] || fail "DEPLOY_PORT 必须是数字。"
DEPLOY_PORT=$((10#$DEPLOY_PORT))
[ "$DEPLOY_PORT" -ge 1 ] && [ "$DEPLOY_PORT" -le 65535 ] || fail "DEPLOY_PORT 超出范围。"

case "$DEPLOY_HOST" in
  *@*)
    DEPLOY_USER="${DEPLOY_HOST%@*}"
    DEPLOY_SERVER="${DEPLOY_HOST#*@}"
    ;;
  *) fail "DEPLOY_HOST 必须使用 user@host 格式。" ;;
esac

project_source() {
  case "$1" in
    zitie) echo "zitie" ;;
    blog) echo "blog" ;;
    meowvos) echo "meowv.com" ;;
  esac
}

project_remote() {
  case "$1" in
    zitie) echo "meowv.com/zitie" ;;
    blog | meowvos) echo "meowv.com" ;;
  esac
}

project_state() {
  case "$1" in
    zitie) echo "zitie" ;;
    blog) echo "blog" ;;
    meowvos) echo "meowv.com" ;;
  esac
}

project_entry() {
  case "$1" in
    blog) echo "blog/index.html" ;;
    meowvos | zitie) echo "index.html" ;;
  esac
}

if [ "$DO_BUILD" -eq 1 ]; then
  echo "构建：${PROJECTS[*]}"
  "$ROOT_DIR/build.sh" "${PROJECTS[@]}"
fi

for project in "${PROJECTS[@]}"; do
  if [ "$project" = api ]; then
    HAS_API=1
    continue
  fi
  source_dir="$ROOT_DIR/build/$(project_source "$project")"
  entry_path="$(project_entry "$project")"
  [ -s "$source_dir/$entry_path" ] || fail "缺少 $source_dir/$entry_path，请先执行 ./build.sh ${project}。"
  echo "[$project] $source_dir -> C:/_qix/$(project_remote "$project")/"
done

API_BUILD_DIR="$ROOT_DIR/build/meowv.com/api/win-x64"
API_FILES=(Meowv.Api.exe)
if [ "$HAS_API" -eq 1 ]; then
  [[ "$API_SERVICE" =~ ^[A-Za-z0-9_.-]+$ ]] || fail "API_SERVICE 含有不支持的字符。"
  API_REMOTE_DIR="${API_REMOTE_DIR%/}"
  [ -n "$API_REMOTE_DIR" ] && [ -n "$API_HEALTH_URL" ] || fail "API_REMOTE_DIR 与 API_HEALTH_URL 不能为空。"
  for value in "$API_REMOTE_DIR" "$API_HEALTH_URL"; do
    case "$value" in
      *"'"*|*'"'*|*$'\n'*|*$'\r'*) fail "远端目录或健康检查地址不能包含引号或换行。" ;;
    esac
  done
  for file in "${API_FILES[@]}"; do
    [ -s "${API_BUILD_DIR}/${file}" ] || fail "缺少构建产物 ${API_BUILD_DIR}/${file}，请先执行 ./build.sh api，或使用 --build。"
  done
  if [ -n "$DEPLOY_SSH_KEY" ]; then
    case "$DEPLOY_SSH_KEY" in
      "~/"*) DEPLOY_SSH_KEY="${HOME}/${DEPLOY_SSH_KEY#\~/}" ;;
    esac
    [ -f "$DEPLOY_SSH_KEY" ] || fail "DEPLOY_SSH_KEY 指定的私钥不存在：${DEPLOY_SSH_KEY}"
  fi
  echo "[api] ${API_BUILD_DIR} -> ${API_REMOTE_DIR}/"
fi

command -v rclone >/dev/null 2>&1 || fail "未找到 rclone，请先执行 brew install rclone。"
[ -f "$HOME/.ssh/known_hosts" ] || fail "缺少 ~/.ssh/known_hosts，请先使用 ssh 连接一次服务器。"
if [ "$HAS_API" -eq 1 ]; then
  command -v ssh >/dev/null 2>&1 || fail "未找到 ssh。"
  command -v iconv >/dev/null 2>&1 || fail "未找到 iconv。"
  command -v base64 >/dev/null 2>&1 || fail "未找到 base64。"
fi
mkdir -p "$CACHE_DIR"

if [ "$HAS_API" -eq 1 ]; then
  SSH_CONTROL_DIR="$(mktemp -d "${TMPDIR:-/tmp}/meowv-api-ssh.XXXXXX")"
  API_WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/meowv-api-deploy.XXXXXX")"
  SSH_CONTROL_PATH="${SSH_CONTROL_DIR}/control"
fi

cleanup() {
  local file
  for file in "${TEMP_FILES[@]:-}"; do
    if [ -f "$file" ]; then
      rm -f "$file"
    fi
  done
  if [ -n "$SSH_CONTROL_PATH" ]; then
    ssh -p "$DEPLOY_PORT" -o ControlPath="$SSH_CONTROL_PATH" -O exit "$DEPLOY_HOST" >/dev/null 2>&1 || true
  fi
  if [ -n "$API_WORK_DIR" ]; then
    rm -rf "${API_WORK_DIR:?}"
  fi
  if [ -n "$SSH_CONTROL_DIR" ]; then
    rm -rf "${SSH_CONTROL_DIR:?}"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

RCLONE_OPTIONS=(
  --sftp-host "$DEPLOY_SERVER"
  --sftp-user "$DEPLOY_USER"
  --sftp-port "$DEPLOY_PORT"
  --sftp-known-hosts-file "$HOME/.ssh/known_hosts"
  --sftp-shell-type none
  --sftp-set-modtime=false
  --ignore-times
  --progress
)
if [ -n "$DEPLOY_PASSWORD" ]; then
  # DEPLOY_PASSWORD 直接填写 rclone obscure 生成的密文。
  RCLONE_OPTIONS+=(--sftp-pass "$DEPLOY_PASSWORD")
else
  RCLONE_OPTIONS+=(--sftp-ask-password)
fi
if [ "$DRY_RUN" -eq 1 ]; then
  RCLONE_OPTIONS+=(--dry-run)
fi

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

ps_quote_list() {
  local output=''
  local item
  for item in "$@"; do
    [ -n "$output" ] && output="${output}, "
    output="${output}'${item}'"
  done
  printf '%s' "$output"
}

deploy_api() {
  local remote_parent="${API_REMOTE_DIR%/*}"
  local staging_dir="${remote_parent}/.deploy/staging"
  local backup_dir="${remote_parent}/.deploy/backups"
  local service_state local_hash remote_hash file value
  local files_ps changed_files_ps plan_template apply_template plan_script apply_script
  local upload_dir api_status

  SSH_OPTIONS=(
    -p "$DEPLOY_PORT"
    -o ConnectTimeout=15
    -o ServerAliveInterval=15
    -o ControlMaster=auto
    -o ControlPath="$SSH_CONTROL_PATH"
    -o ControlPersist=10m
  )
  if [ -n "$DEPLOY_SSH_KEY" ]; then
    SSH_OPTIONS+=(-i "$DEPLOY_SSH_KEY" -o IdentitiesOnly=yes)
  fi

  run_powershell() {
    local script="$1"
    local encoded
    encoded="$(printf '%s' "$script" | iconv -f UTF-8 -t UTF-16LE | base64 | tr -d '\r\n')"
    ssh "${SSH_OPTIONS[@]}" "$DEPLOY_HOST" "powershell.exe -NoProfile -NonInteractive -EncodedCommand ${encoded}"
  }

  run_remote_script() {
    local remote_path="$1"
    ssh "${SSH_OPTIONS[@]}" "$DEPLOY_HOST" "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"${remote_path}\""
  }

  files_ps="$(ps_quote_list "${API_FILES[@]}")"
  plan_template="$(cat <<'POWERSHELL'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ServiceName = '@SERVICE@'
$ApiDir = '@API_DIR@'
$FileNames = @(@FILES@)

$service = Get-Service -Name $ServiceName -ErrorAction Stop
Write-Output ("SERVICE|{0}" -f $service.Status)
foreach ($name in $FileNames) {
    $path = Join-Path $ApiDir $name
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
        Write-Output ("FILE|{0}|{1}" -f $name, $hash)
    }
    else {
        Write-Output ("MISSING|{0}" -f $name)
    }
}
POWERSHELL
)"
  plan_script="${plan_template//@SERVICE@/$API_SERVICE}"
  plan_script="${plan_script//@API_DIR@/$API_REMOTE_DIR}"
  plan_script="${plan_script//@FILES@/$files_ps}"

  echo "[api] 读取远端服务状态与文件哈希..."
  if ! run_powershell "$plan_script" | tr -d '\r' > "${API_WORK_DIR}/plan.txt"; then
    fail "无法读取远端 API 状态，请确认 SSH 可登录、服务 ${API_SERVICE} 存在且当前账号可读取 ${API_REMOTE_DIR}。"
  fi

  service_state="$(awk -F'|' '$1 == "SERVICE" { print $2; exit }' "${API_WORK_DIR}/plan.txt")"
  [ -n "$service_state" ] || fail "远端未返回服务状态：$(cat "${API_WORK_DIR}/plan.txt")"
  awk -F'|' '$1 == "FILE" { print $2 " " $3 }' "${API_WORK_DIR}/plan.txt" > "${API_WORK_DIR}/remote-hashes.txt"

  echo "[api] 服务 ${API_SERVICE}（当前 ${service_state}）"
  CHANGED_FILES=()
  for file in "${API_FILES[@]}"; do
    local_hash="$(sha256_file "${API_BUILD_DIR}/${file}")"
    remote_hash="$(awk -v n="$file" '$1 == n { print $2; exit }' "${API_WORK_DIR}/remote-hashes.txt")"
    if [ "$local_hash" != "$remote_hash" ]; then
      CHANGED_FILES+=("$file")
      if [ -n "$remote_hash" ]; then
        echo "[api]   变更：${file}（远端 ${remote_hash:0:12} -> 本地 ${local_hash:0:12}）"
      else
        echo "[api]   新增：${file}（本地 ${local_hash:0:12}）"
      fi
    else
      echo "[api]   未变：${file}"
    fi
  done

  if [ "${#CHANGED_FILES[@]}" -eq 0 ]; then
    echo "[api] 程序文件与远端一致，无需发布。"
    return 0
  fi

  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[api] 预览：将上传 ${#CHANGED_FILES[@]} 个文件，停止并重启服务 ${API_SERVICE}。未修改远端。"
    return 0
  fi

  changed_files_ps="$(ps_quote_list "${CHANGED_FILES[@]}")"
  apply_template="$(cat <<'POWERSHELL'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ServiceName = '@SERVICE@'
$ApiDir = '@API_DIR@'
$StagingDir = '@STAGING_DIR@'
$BackupRoot = '@BACKUP_DIR@'
$HealthUrl = '@HEALTH@'
$ChangedFiles = @(@CHANGED_FILES@)
$KeepBackups = 3

function Wait-ServiceState {
    param([string]$Name, [string]$Status, [int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $service = Get-Service -Name $Name -ErrorAction Stop
        if ($service.Status.ToString() -eq $Status) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Test-Health {
    param([int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $HealthUrl -TimeoutSec 3
            if ($response.StatusCode -eq 200) { return $true }
        }
        catch { }
        Start-Sleep -Milliseconds 1000
    }
    return $false
}

$service = Get-Service -Name $ServiceName -ErrorAction Stop
if (-not (Test-Path -LiteralPath $ApiDir -PathType Container)) {
    throw "API 目录不存在：$ApiDir"
}
foreach ($name in $ChangedFiles) {
    $staged = Join-Path $StagingDir $name
    if (-not (Test-Path -LiteralPath $staged -PathType Leaf)) {
        throw "暂存文件缺失：$staged"
    }
}

$existedBefore = @{}
foreach ($name in $ChangedFiles) {
    $existedBefore[$name] = Test-Path -LiteralPath (Join-Path $ApiDir $name) -PathType Leaf
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $BackupRoot $stamp
$stopped = $false

Write-Output "停止服务 ${ServiceName}..."
try {
    Stop-Service -Name $ServiceName -ErrorAction Stop
    if (-not (Wait-ServiceState -Name $ServiceName -Status 'Stopped' -TimeoutSeconds 60)) {
        throw '服务停止超时，未修改任何文件。'
    }
    $stopped = $true

    New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
    foreach ($name in $ChangedFiles) {
        if ($existedBefore[$name]) {
            Copy-Item -LiteralPath (Join-Path $ApiDir $name) -Destination (Join-Path $backupDir $name) -Force
        }
    }
    Write-Output "备份目录：$backupDir"

    foreach ($name in $ChangedFiles) {
        $source = Join-Path $StagingDir $name
        $target = Join-Path $ApiDir $name
        $temp = "$target.tmp-$stamp"
        Copy-Item -LiteralPath $source -Destination $temp -Force
        Move-Item -LiteralPath $temp -Destination $target -Force
        Write-Output "已替换：$name"
    }

    Write-Output "启动服务 ${ServiceName}..."
    Start-Service -Name $ServiceName -ErrorAction Stop
    if (-not (Wait-ServiceState -Name $ServiceName -Status 'Running' -TimeoutSeconds 45)) {
        throw '服务启动超时。'
    }
    if (-not (Test-Health -TimeoutSeconds 90)) {
        throw "健康检查未通过：$HealthUrl"
    }
}
catch {
    $failure = $_.Exception.Message
    Write-Output "部署失败：$failure"
    if (-not $stopped) {
        $current = ''
        try { $current = (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue).Status.ToString() } catch { }
        Write-Output "未替换任何程序文件。当前服务状态：$current"
        exit 1
    }

    Write-Output '正在回滚...'
    try {
        $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
        if ($null -ne $svc -and $svc.Status.ToString() -ne 'Stopped') {
            Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
            Wait-ServiceState -Name $ServiceName -Status 'Stopped' -TimeoutSeconds 60 | Out-Null
        }
    }
    catch { }

    $rollbackErrors = @()
    foreach ($name in $ChangedFiles) {
        $target = Join-Path $ApiDir $name
        $backup = Join-Path $backupDir $name
        try {
            if (Test-Path -LiteralPath $backup -PathType Leaf) {
                $temp = "$target.rollback-$stamp"
                Copy-Item -LiteralPath $backup -Destination $temp -Force
                Move-Item -LiteralPath $temp -Destination $target -Force
            }
            elseif (-not $existedBefore[$name]) {
                Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
            }
            else {
                $rollbackErrors += "文件 $name 没有可用备份，保持现状。"
            }
        }
        catch {
            $rollbackErrors += "恢复 $name 失败：$($_.Exception.Message)"
        }
    }
    if ($rollbackErrors.Count -eq 0) {
        Write-Output '程序文件已恢复。'
    }
    else {
        foreach ($item in $rollbackErrors) { Write-Output $item }
    }

    try {
        Write-Output "重新启动服务 ${ServiceName}..."
        Start-Service -Name $ServiceName -ErrorAction Stop
        if (Wait-ServiceState -Name $ServiceName -Status 'Running' -TimeoutSeconds 45) {
            if (Test-Health -TimeoutSeconds 90) {
                Write-Output '回滚完成，旧版本已恢复并通过健康检查。'
            }
            else {
                Write-Output '回滚完成，服务已启动，但健康检查未通过，请手工检查。'
            }
        }
        else {
            Write-Output '回滚后服务启动超时，请手工检查。'
        }
    }
    catch {
        Write-Output "回滚后启动失败：$($_.Exception.Message)"
    }
    exit 1
}

Write-Output '新版本已启动并通过健康检查。'
foreach ($name in $ChangedFiles) {
    Remove-Item -LiteralPath (Join-Path $StagingDir $name) -Force -ErrorAction SilentlyContinue
}
try {
    $backupDirs = @(Get-ChildItem -LiteralPath $BackupRoot -Directory | Sort-Object Name -Descending)
    if ($backupDirs.Count -gt $KeepBackups) {
        $backupDirs | Select-Object -Skip $KeepBackups | ForEach-Object {
            Remove-Item -LiteralPath $_.FullName -Recurse -Force
        }
    }
}
catch {
    Write-Output "清理旧备份失败：$($_.Exception.Message)"
}
POWERSHELL
)"
  apply_script="${apply_template//@SERVICE@/$API_SERVICE}"
  apply_script="${apply_script//@API_DIR@/$API_REMOTE_DIR}"
  apply_script="${apply_script//@STAGING_DIR@/$staging_dir}"
  apply_script="${apply_script//@BACKUP_DIR@/$backup_dir}"
  apply_script="${apply_script//@HEALTH@/$API_HEALTH_URL}"
  apply_script="${apply_script//@CHANGED_FILES@/$changed_files_ps}"

  upload_dir="${API_WORK_DIR}/upload"
  mkdir -p "$upload_dir"
  for file in "${CHANGED_FILES[@]}"; do
    cp "${API_BUILD_DIR}/${file}" "${upload_dir}/${file}"
  done
  {
    printf '\357\273\277'
    printf '%s\n' "$apply_script"
  } > "${upload_dir}/apply.ps1"

  echo "[api] 上传 ${#CHANGED_FILES[@]} 个文件到 ${staging_dir}..."
  rclone copy "$upload_dir" ":sftp:/${staging_dir}" --config /dev/null "${RCLONE_OPTIONS[@]}"

  echo "[api] 停止服务并替换程序文件..."
  set +e
  run_remote_script "${staging_dir}/apply.ps1"
  api_status=$?
  set -e
  rclone deletefile ":sftp:/${staging_dir}/apply.ps1" --config /dev/null "${RCLONE_OPTIONS[@]}" >/dev/null 2>&1 || true
  if [ "$api_status" -ne 0 ]; then
    fail "API 发布失败，请查看远端输出；若已尝试回滚，请确认服务健康状态。"
  fi
  echo "[api] 发布完成。"
}

for project in "${PROJECTS[@]}"; do
  [ "$project" = api ] && continue

  source_dir="$ROOT_DIR/build/$(project_source "$project")"
  remote_dir="C:/_qix/$(project_remote "$project")"
  state_key="$(project_state "$project")"
  state_file="$CACHE_DIR/$state_key.sha256"
  current_file="$CACHE_DIR/.$state_key.current.$$"
  changed_file="$CACHE_DIR/.$state_key.changed.$$"
  deleted_file="$CACHE_DIR/.$state_key.deleted.$$"
  TEMP_FILES+=("$current_file" "$changed_file" "$deleted_file")

  skip_api=0
  if [ "$project" = meowvos ]; then
    skip_api=1
    rclone hashsum SHA256 "$source_dir" --config /dev/null --output-file "$current_file" --ignore-case \
      --exclude '/{,**/}.DS_Store' \
      --exclude '/api/**'
  else
    rclone hashsum SHA256 "$source_dir" --config /dev/null --output-file "$current_file" \
      --exclude '/{,**/}.DS_Store'
  fi
  if [ -f "$state_file" ]; then
    awk '
      NR == FNR { previous[substr($0, 67)] = substr($0, 1, 64); next }
      { path = substr($0, 67); if (!(path in previous) || previous[path] != substr($0, 1, 64)) print path }
    ' "$state_file" "$current_file" > "$changed_file"
    # --files-from-raw 不应用排除规则；删除清单也要过滤旧记录中的受保护路径。
    awk -v skip_api="$skip_api" '
      NR == FNR { current[substr($0, 67)] = 1; next }
      {
        path = substr($0, 67)
        normalized = tolower(path)
        name = normalized
        sub(/^.*\//, "", name)
        # 旧清单里可能残留 .DS_Store，忽略它以免顺带删除远端文件。
        if (name == ".ds_store") next
        # API 目录由 deploy.sh api 单独管理，旧状态中的 api/ 记录也不得触发删除。
        if (skip_api && normalized ~ /^api\//) next
        if (!(path in current)) print path
      }
    ' "$current_file" "$state_file" > "$deleted_file"
  else
    awk '{ print substr($0, 67) }' "$current_file" > "$changed_file"
    : > "$deleted_file"
  fi

  if [ ! -s "$changed_file" ] && [ ! -s "$deleted_file" ]; then
    echo "[$project] 没有变化，跳过部署。"
    if [ "$DRY_RUN" -eq 0 ]; then
      mv "$current_file" "$state_file"
    fi
    continue
  fi

  upload_count="$(wc -l < "$changed_file" | tr -d ' ')"
  delete_count="$(wc -l < "$deleted_file" | tr -d ' ')"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[$project] 预览上传 $upload_count 个文件、删除 $delete_count 个旧文件..."
  else
    echo "[$project] 上传 $upload_count 个文件、删除 $delete_count 个旧文件..."
  fi
  if [ -s "$changed_file" ]; then
    rclone copy "$source_dir" ":sftp:/$remote_dir" --config /dev/null --files-from-raw "$changed_file" "${RCLONE_OPTIONS[@]}"
  fi
  if [ -s "$deleted_file" ]; then
    rclone delete ":sftp:/$remote_dir" --config /dev/null --files-from-raw "$deleted_file" "${RCLONE_OPTIONS[@]}"
  fi
  if [ "$DRY_RUN" -eq 0 ]; then
    mv "$current_file" "$state_file"
  fi
done

if [ "$HAS_API" -eq 1 ]; then
  deploy_api
fi

if [ "$DRY_RUN" -eq 1 ]; then
  echo "预览完成，未修改远端。"
else
  echo "部署完成。"
fi
