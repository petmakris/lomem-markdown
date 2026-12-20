#!/usr/bin/env bash
# Starts a separate IntelliJ with its own settings, opens real files in it, presses real keys and checks the bytes
# (Probe.kt). The IntelliJ that is open is not touched. MDE_KEEP=1 keeps the folder, which has pictures of the window.
# It runs on Linux, on a virtual screen, and refuses to open its window on a Mac (screen.sh).
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/screen.sh"
cd "$(cd -P "$(dirname "$0")" && pwd)"
dir="$(mktemp -d "${TMPDIR:-/tmp}/mde-ij.XXXXXX")"; ws="$dir/ws"; mkdir -p "$ws"
printf '# Harbour\r\n\r\nThe quick brown fox and the lazy dog at the north gate.\r\n\r\nend\r\n' > "$ws/a.md"
printf 'copy me\n' > "$ws/copy.md"
printf '# T\n\n| captain | trips |\n|---|---|\n| Northbank | 50 |\n\nend\n' > "$ws/table.md"
printf 'Go [there](long2.md#L50) now.\n' > "$ws/links.md"
python3 -c 'print("\n".join(f"word {i} here\n" for i in range(1, 400)))' | tee "$ws/long.md" > "$ws/long2.md"
cp -R ../demo/. "$ws/"
./gradlew --console=plain -q runIde -Pprobe="$dir" > "$dir/log.txt" 2>&1 || true
if [ ! -f "$dir/result.txt" ]; then echo "no result"; tail -40 "$dir/log.txt"; cat "$dir/progress.txt" 2>/dev/null || true; exit 1; fi
cat "$dir/result.txt"
if [ -n "${MDE_KEEP:-}" ]; then echo "$dir"; fi
bad=0; grep -q '^FAIL' "$dir/result.txt" && bad=1; grep -q '^ok' "$dir/result.txt" || bad=1
[ -n "${MDE_KEEP:-}" ] || rm -rf "$dir"
exit $bad
