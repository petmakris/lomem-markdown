# Lomem Markdown

A Markdown editor for VS Code, IntelliJ and Chrome that shows the finished document while you type. Try it at [petmakris.github.io/lomem-markdown](https://petmakris.github.io/lomem-markdown/).

![A Markdown file in VS Code, drawn as a finished document](dev/markdown-editor/site/media/vscode.png)

| Folder | What it holds |
|---|---|
| `dev/markdown-editor` | The VS Code extension, the IntelliJ plugin (`intellij/`) and the Chrome extension (`chrome/`) around one page |
| `libraries/live-markdown` | The editor itself, as a library for any web page |

## Build

Node.js 20 or newer. The IntelliJ plugin is built against IntelliJ IDEA 2026.1, which Gradle downloads; `-Pide=FOLDER` uses an installed one.

```bash
cd dev/markdown-editor
npm install --no-package-lock
npm test          # starts two separate VS Codes on a virtual screen (Linux, xvfb-run)
intellij/test.sh  # starts a separate IntelliJ the same way
npm run store     # writes the three packages into out/
```

The tests run on Linux with Xvfb; on a Mac they refuse to open a window unless `MDE_WINDOWS=1`. It is tested on Linux and used on macOS. Windows is not tested yet.

This repository is a copy that each release writes. Issues are welcome; a change is made at the source and arrives here with the next release.

MIT License.
