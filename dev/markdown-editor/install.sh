#!/usr/bin/env bash
# Build the editor and install it in IntelliJ and in every VS Code profile.
set -euo pipefail
cd "$(cd -P "$(dirname "$0")" && pwd)"
# npm keeps a copied package until it is gone, also when the library has changed.
rm -rf node_modules/@petmakris/live-markdown
npm install --silent --no-package-lock --no-audit --no-fund
npm run --silent build
./intellij/install.sh
./chrome/install.sh
if ! command -v code >/dev/null 2>&1; then echo "skipped: no 'code' command on this computer"; exit 0; fi
npm run --silent package >/dev/null
code --install-extension markdown-editor.vsix --force
case "$(uname -s)" in
  Darwin) user="$HOME/Library/Application Support/Code/User" ;;
  *) user="${XDG_CONFIG_HOME:-$HOME/.config}/Code/User" ;;
esac
python3 - "$user/globalStorage/storage.json" <<'PY' | while IFS= read -r name; do code --profile "$name" --install-extension markdown-editor.vsix --force; done
import json, sys
try:
    for p in json.load(open(sys.argv[1])).get("userDataProfiles", []):
        print(p["name"])
except FileNotFoundError:
    pass
PY
# The trial API that sends the editor the line of a search result is off until argv.json names the extension.
python3 - "$HOME/.vscode/argv.json" <<'PY'
import os, re, sys
ID, path = "petros-makris.markdown-editor", sys.argv[1]
old = open(path).read() if os.path.exists(path) else "{\n}\n"
code = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*', lambda m: m.group(1) or "", old)
if f'"{ID}"' in code:
    sys.exit()
if '"enable-proposed-api"' in code:
    new = re.sub(r'(?m)^(\s*"enable-proposed-api"\s*:\s*\[)(\s*\]?)', lambda m: f'{m[1]}"{ID}"' + (m[2] if "]" in m[2] else ", " + m[2].lstrip(" ")), old, count=1)
else:
    comma = "," if code.replace("{", "", 1).strip() != "}" else ""
    new = re.sub(r"(?m)^\{", f'{{\n\t// Lets the Markdown editor open a file at the line of a search result.\n\t"enable-proposed-api": ["{ID}"]{comma}\n', old, count=1)
if f'"{ID}"' not in new:
    sys.exit(f"add \"enable-proposed-api\": [\"{ID}\"] to {path} by hand")
os.makedirs(os.path.dirname(path), exist_ok=True)
open(path, "w").write(new)
print(f"allowed the editor's jump to a line in {path}")
PY
echo "Quit VS Code and open it again to load this version."
