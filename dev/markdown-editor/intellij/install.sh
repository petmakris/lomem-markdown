#!/usr/bin/env bash
# Build the plugin and put it into the IntelliJ of this computer. `npm run build` in the folder above comes first.
set -euo pipefail
cd "$(cd -P "$(dirname "$0")" && pwd)"
ide="${MDE_IDE:-}"
for d in "$HOME/Applications/IntelliJ IDEA.app/Contents" "/Applications/IntelliJ IDEA.app/Contents"; do [ -n "$ide" ] || [ ! -d "$d" ] || ide="$d"; done
if [ -z "$ide" ]; then echo "skipped: no IntelliJ IDEA on this computer"; exit 0; fi
data="$HOME/Library/Application Support/JetBrains/$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["dataDirectoryName"])' "$ide/Resources/product-info.json")"
rm -rf build/distributions
./gradlew --console=plain -q -Pide="$ide" buildPlugin
new="$(mktemp -d)"; trap 'rm -rf "$new"' EXIT
unzip -q build/distributions/*.zip -d "$new"
mkdir -p "$data/plugins"
# An IntelliJ that is open keeps the old files until it is closed.
[ ! -e "$data/plugins/markdown-editor" ] || mv "$data/plugins/markdown-editor" "$new/old"
mv "$new/markdown-editor" "$data/plugins/markdown-editor"
# IntelliJ asks where a plugin gets its updates until its list names one. An open IntelliJ would write over the list.
pgrep -f "$ide/MacOS/" >/dev/null || python3 - "$data/options/pluginUpdateSources.xml" <<'PY'
import os, sys
path, name = sys.argv[1], "com.lomemstudios.markdown"
text = open(path).read() if os.path.exists(path) else ""
if "</sources>" in text and name not in text:
    entry = f'  <entry pluginId="{name}">\n        <updateSource host="https://plugins.jetbrains.com/pluginManager" />\n      </entry>\n    '
    open(path, "w").write(text.replace("</sources>", entry + "</sources>", 1))
PY
echo "IntelliJ: installed in $data/plugins/markdown-editor. Quit IntelliJ and open it again to load it."
