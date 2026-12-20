#!/usr/bin/env bash
# Puts the Chrome extension and its native host in a folder that stays, and tells Chrome and Chromium where the host is.
# `npm run build` in the folder above comes first. Chrome loads the extension from that folder (chrome://extensions,
# Developer mode, Load unpacked), once.
set -euo pipefail
tool="$(cd -P "$(dirname "$0")/.." && pwd)"
home="${MDE_CHROME_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/markdown-editor}"
node="$(command -v node)" || { echo "Node.js is needed for the Chrome host"; exit 1; }
[ -f "$tool/dist/chrome/manifest.json" ] || { echo "run npm run build first"; exit 1; }

rm -rf "$home/chrome" "$home/chrome-host"
mkdir -p "$home"
cp -R "$tool/dist/chrome" "$home/chrome"
cp -R "$tool/dist/chrome-host" "$home/chrome-host"
# Chrome starts the host with a short PATH, so the wrapper holds the path of this computer's node.
printf '#!/bin/sh\nexec "%s" "%s/chrome-host/host.cjs"\n' "$node" "$home" > "$home/chrome-host/markdown-editor-host"
chmod +x "$home/chrome-host/markdown-editor-host"

# The extension's ID comes from the key in its manifest, so the host can allow that one extension and no other.
id="$("$node" -e '
const { createHash } = require("node:crypto");
const key = Buffer.from(require(process.argv[1]).key, "base64");
console.log(createHash("sha256").update(key).digest("hex").slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16))));
' "$home/chrome/manifest.json")"

case "$(uname -s)" in
  Darwin) dirs=("$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" "$HOME/Library/Application Support/Chromium/NativeMessagingHosts") ;;
  *) dirs=("$HOME/.config/google-chrome/NativeMessagingHosts" "$HOME/.config/chromium/NativeMessagingHosts") ;;
esac
# The test points this at its own browser's folder.
if [ -n "${MDE_NATIVE_DIRS:-}" ]; then IFS=: read -r -a dirs <<< "$MDE_NATIVE_DIRS"; fi
for d in "${dirs[@]}"; do
  mkdir -p "$d"
  "$node" -e '
const [path, id] = process.argv.slice(1);
console.log(JSON.stringify({ name: "dev.petmakris.markdown_editor", description: "Markdown Editor: reads and writes the Markdown file a page has open", path, type: "stdio", allowed_origins: [`chrome-extension://${id}/`] }, null, 2));
' "$home/chrome-host/markdown-editor-host" "$id" > "$d/dev.petmakris.markdown_editor.json"
  echo "Chrome host: $d/dev.petmakris.markdown_editor.json"
done
echo "Chrome extension: $home/chrome (extension ID $id). Load it once in chrome://extensions with Load unpacked, and turn on Allow access to file URLs; after an update, press its reload button."
