#!/bin/bash
set -euo pipefail

if [[ ${1:-} == --help ]]; then
  printf '%s\n' 'Usage: bash scripts/build-app-icons.sh' \
    'Writes the 256px and 512px WebP app icons that come from local macOS apps' \
    'into src/shared/icons/assets/apps, overwriting the tracked icons in place.' \
    'Icons without a local source are committed assets and are not touched.' \
    'Requires macOS and cwebp.'
  exit 0
fi

if [[ $# -ne 0 || $(uname -s) != Darwin ]] || ! command -v cwebp >/dev/null; then
  printf '%s\n' 'Run this script on macOS with cwebp installed. See --help.' >&2
  exit 1
fi

root=$(cd "$(dirname "$0")/.." && pwd)
destination="$root/src/shared/icons/assets/apps"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$destination"

extract() {
  local name=$1 source size
  shift
  for source in "$@"; do
    [[ -r $source ]] || continue
    for size in 256 512; do
      sips -s format png -z "$size" "$size" "$source" --out "$scratch/icon.png" >/dev/null
      cwebp -quiet -q 88 "$scratch/icon.png" -o "$destination/$name-$size.webp"
    done
    printf '%s\n' "Imported $name"
    return
  done
  printf '%s\n' "Skipped $name: no system icon found" >&2
}

apps=/System/Applications
core=/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources
extract apps "$apps/Apps.app/Contents/Resources/AppIcon.icns" \
  "$apps/Launchpad.app/Contents/Resources/Launchpad.icns"
extract settings "$apps/System Settings.app/Contents/Resources/Settings.icns" \
  "$apps/System Settings.app/Contents/Resources/AppIcon.icns"
extract explore /Applications/Safari.app/Contents/Resources/AppIconUpdated.icns \
  /Applications/Safari.app/Contents/Resources/Safari.icns \
  /System/Cryptexes/App/System/Applications/Safari.app/Contents/Resources/AppIconUpdated.icns
extract weather "$apps/Weather.app/Contents/Resources/AppIcon.icns"
extract calendar "$apps/Calendar.app/Contents/Resources/AppIcon.icns"
extract clock "$apps/Clock.app/Contents/Resources/AppIcon.icns"
extract calculator "$apps/Calculator.app/Contents/Resources/AppIcon.icns"
extract notes "$apps/Stickies.app/Contents/Resources/AppIcon.icns" "$apps/Notes.app/Contents/Resources/AppIcon.icns"
extract wallpapers /Applications/LiveWall.app/Contents/Resources/AppIcon.icns \
  "$core/PicturesFolderIcon.icns"
extract folder "$core/GenericFolderIcon.icns"
extract default "$core/GenericApplicationIcon.icns"
extract markdown "$apps/TextEdit.app/Contents/Resources/AppIcon.icns"
extract camera "$apps/Photo Booth.app/Contents/Resources/AppIcon.icns"
extract preview "$apps/Preview.app/Contents/Resources/AppIcon.icns"
