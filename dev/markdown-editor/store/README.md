# Lomem Markdown

A Markdown editor for VS Code, IntelliJ and Chrome that shows the finished document while you type. Try it at [petmakris.github.io/lomem-markdown](https://petmakris.github.io/lomem-markdown/).

![A Markdown file in VS Code, drawn as a finished document](dev/markdown-editor/site/media/vscode.png)

| Folder | What it holds |
|---|---|
| `dev/markdown-editor` | The VS Code extension, the IntelliJ plugin (`intellij/`) and the Chrome extension (`chrome/`) around one page |
| `libraries/live-markdown` | The editor itself, as a library for any web page |

## Build

Node.js 20 or newer. The IntelliJ plugin also needs IntelliJ IDEA 2026.1 or newer on the computer.

```bash
cd dev/markdown-editor
npm install --no-package-lock
npm test          # starts a separate VS Code
npm run store     # writes the three packages into out/
```

It has been tested on macOS. Windows and Linux are not tested yet.

This repository is a copy that each release writes. Issues are welcome; a change is made at the source and arrives here with the next release.

MIT License.
