#!/usr/bin/env bash
# The picture of the IntelliJ plugin for the stores and the public page: shot.sh OUT.png
# It runs on Linux, on a virtual screen, and refuses to open its window on a Mac (screen.sh).
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/screen.sh"
out="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$(cd -P "$(dirname "$0")" && pwd)"
dir="$(mktemp -d "${TMPDIR:-/tmp}/mde-ij.XXXXXX")"; trap 'rm -rf "$dir"' EXIT
cp -R ../demo "$dir/harbour"; touch "$dir/shot"
./gradlew --console=plain -q runIde -Pprobe="$dir" -Pwork=harbour > "$dir/log.txt" 2>&1 || true
[ -f "$dir/shot.png" ] || { cat "$dir/result.txt" 2>/dev/null || tail -20 "$dir/log.txt"; exit 1; }
cp "$dir/shot.png" "$out"
