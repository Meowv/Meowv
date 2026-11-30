#!/usr/bin/env bash
set -euo pipefail
script_dir=$(cd "$(dirname "$0")" && pwd)
api_dir=$(cd "$script_dir/.." && pwd)
if [ "${1:-}" = '--help' ] || [ "${1:-}" = '-h' ]; then
  echo '用法：api/scripts/check-studio-provider-fixtures.sh。编译临时 API 验收宿主，使用受控天气、榜单和图标上游。'
  exit 0
fi
[ "$#" -eq 0 ] || exit 2

work_dir=$(mktemp -d "${TMPDIR:-/tmp}/studio-provider-fixture.XXXXXX")
work_dir=$(cd "$work_dir" && pwd -P)
mkdir "$work_dir/offline"
cp "$api_dir/src/Meowv.Api/appsettings.json" "$work_dir/appsettings.json"
cat >"$work_dir/Fixture.csproj" <<XML
<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <NuGetAudit>false</NuGetAudit>
  </PropertyGroup>
  <ItemGroup>
    <ProjectReference Include="$api_dir/src/Meowv.Api.Modules.Studio/Meowv.Api.Modules.Studio.csproj" />
    <Compile Include="$api_dir/tests/StudioProviderFixtureHost.cs" />
    <Compile Include="$api_dir/tests/StudioProviderFixture.cs" />
  </ItemGroup>
</Project>
XML
dotnet restore "$work_dir/Fixture.csproj" --source "$work_dir/offline" --ignore-failed-sources --verbosity quiet
dotnet build "$work_dir/Fixture.csproj" -c Release --no-restore --verbosity quiet
python3 "$api_dir/tests/StudioProviderFixtureChecks.py" "$work_dir"
