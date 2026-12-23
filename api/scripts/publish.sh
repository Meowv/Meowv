#!/usr/bin/env bash
set -euo pipefail

# 发布为框架依赖单文件主程序（目标机需 .NET 10 运行时）。
# FFmpeg 不再自动下载或随产物分发，运行时由配置或系统 PATH 提供。

usage() {
  cat <<'EOF'
用法：scripts/publish.sh --rid <RID> [--output <DIR>]

--output 指定构建根目录，默认是项目中的 build/。应用产物位于 <DIR>/<RID>/，
主程序为 Meowv.Api（Windows 为 Meowv.Api.exe），无需单独分发 .NET DLL。
appsettings.json 作为公共配置放在主程序旁，开发配置和数据库不发布。
默认启用单文件压缩，依赖目标机安装 .NET 10 运行时（不裁剪）。

示例：scripts/publish.sh --rid osx-arm64
EOF
}

rid=''
output=''

while [ "$#" -gt 0 ]; do
  case "$1" in
    --rid) rid=${2:?}; shift 2 ;;
    --output) output=${2:?}; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) echo "未知参数：$1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ -z "$rid" ]; then
  usage >&2
  exit 2
fi

case "$rid" in
  win-x64|win-arm64|linux-x64|linux-arm64|osx-x64|osx-arm64) ;;
  *) echo "不支持的 RID：$rid" >&2; exit 2 ;;
esac

script_dir=$(cd "$(dirname "$0")" && pwd)
project_dir=$(cd "$script_dir/.." && pwd)
build_dir=${output:-"$project_dir/build"}
publish_dir="$build_dir/$rid"

dotnet publish "$project_dir/src/Meowv.Api.Host/Meowv.Api.Host.csproj" \
  --configuration Release \
  --runtime "$rid" \
  --self-contained false \
  -p:PublishSingleFile=true \
  -p:EnableCompressionInSingleFile=true \
  -p:IncludeNativeLibrariesForSelfExtract=true \
  -p:DebugType=none \
  -p:DebugSymbols=false \
  -p:IsTransformWebConfigDisabled=true \
  --output "$publish_dir"

echo "发布完成：$publish_dir"
