# Lomem Markdown

Opens every `.md` file in the editor of the npm package `@petmakris/live-markdown`: the document is drawn rendered while you type, and a click moves no text. Tables are edited cell by cell: Tab and Enter go on, and the buttons above a table add and remove rows and columns. A click in a link shows its address. The file is never rewritten. While the extension is active, VS Code hides the buttons and menu entries of its own preview. Colouring, folding, link completion and the outline of the text editor stay.

| Key | What it does |
|-----|--------------|
| `Shift+Cmd+2` | Switch between this editor and the text editor, on the same line |
| `Shift+Cmd+9` | Open the other one beside it |
| `Cmd+/` | Show the source, with line numbers |
| `Cmd+B`, `Cmd+I` | Bold, italic |
| `Cmd+F` | Find |
| `Cmd+click` | Open a link |

On Linux and Windows, Ctrl takes the place of Cmd in this table and the ones below.

The text font comes from `markdown.preview.fontFamily`, the code font from `editor.fontFamily`. `markdownEditor.fontSize` is the size of the text, and `markdownEditor.width` is the widest it gets. The handle beside the text changes the width in every open document and keeps it. A double click on it goes back to the setting.

A diff of a Markdown file opens in the normal text diff.

## The public copies

`npm run store` writes the three files for the stores into `out/`. The editor in them is the same; what a store forbids is different:

| Store | Name there | What differs from the copy of `install.sh` |
|---|---|---|
| VS Code Marketplace | `lomemstudios.lomem-markdown` | No jump to a line, because it needs a trial API |
| [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37555-lomem-markdown) | `com.lomemstudios.markdown` | Nothing |
| [Chrome Web Store](https://chromewebstore.google.com/detail/pimkcbfemklmbhokgbilenedhmbgeggn) | Lomem Markdown | No native host: the pencil asks for the file once, and Chrome itself saves it. Websites are asked for with a button |

The texts and pictures for the stores are in `store/`, and the public page is in `site/`. `npm run site` builds its script, which is committed. `toolhouse release markdown-editor` copies the page to https://petmakris.github.io/lomem-markdown/ and the source to https://github.com/petmakris/lomem-markdown. The files in `out/` are uploaded to the stores by hand.

## Install

`./install.sh` builds the extension and installs it in every VS Code profile. Quit VS Code and open it again to load a new version.

## Jump to a line

A search result, `code -g file.md:12`, the outline and the breadcrumbs go to their line. This uses `customTextEditorNavigation`, a trial API of VS Code, which `install.sh` allows for this extension in `~/.vscode/argv.json`. Without that line, or if a later VS Code changes the API, a file opens at its top and everything else works.

`demo/tour.md` is a document that uses everything the editor draws, with pictures.

The PDF button above the text, or `Markdown: Save as PDF`, writes an A4 PDF that looks as the document does here, with an outline, links to click and text to select. It is always light, and it leaves out the settings block at the top of a file. Chrome, Chromium, Edge or Brave prints it without showing a window.

The command does the same from a terminal, with the look the editor had last:

```bash
@markdown-pdf report.md --open      # writes report.pdf beside it, and opens it
@markdown-pdf *.md                  # one PDF for each file
some-command | @markdown-pdf - -o out.pdf
```

`Cmd+F` opens the search box. Find, Replace, Find Next and Find Previous have the keys of the IDE: in IntelliJ those of the keymap, in VS Code those of the commands `markdownEditor.find`, `replace`, `findNext` and `findPrevious`. Enter and Shift+Enter go to the next and the previous match. It also finds words in table cells and in the hidden address of a link, which is then marked.

## Formulas, diagrams, HTML, footnotes and folds

Formulas (`$x$`, `$$x$$`) are drawn by KaTeX and ` ```mermaid ` blocks by Mermaid, on the screen and in the PDF. A click opens the code beside the picture. HTML that only lays out text and pictures, such as `<p align="center">` with an `<img>`, is drawn too, and a click opens its code. HTML with any other tag, such as `<script>`, stays code. Footnotes are numbered, and a `<details>` part opens and closes; the PDF shows every part open.

## IntelliJ

`intellij/` is the same editor as an IntelliJ plugin: the same page, shown in the browser IntelliJ has, with the file, undo, saving, search results, the outline, links and colours of IntelliJ. `./install.sh` builds and installs it too.

| Key | What it does |
|---|---|
| `Shift+Cmd+2` | Switches between the editor and the plain text, at the same line |
| `Shift+Cmd+9` | Opens the other one to the side |
| `Cmd+/` | Shows the source in the same editor |

The two buttons at the right of the tabs switch and save a PDF. The PDF needs Node.js. Fonts, size and width are in Settings, Editor, Lomem Markdown; an empty field takes the value of the VS Code editor.

`intellij/test.sh` tests it in a separate IntelliJ with real key events. Without IntelliJ IDEA in `-Pide=FOLDER` or in `~/Applications` on a Mac, Gradle downloads IntelliJ IDEA 2026.1, or the version `-PideVersion` names.

## Chrome

`chrome/` is a Chrome extension that opens a `.md` or `.markdown` file in the same editor, with the same page and stylesheet. A file on disk can be read and edited. A file on the web can be read, when the site sends the text itself, such as `raw.githubusercontent.com`. A web page about a file, such as the one GitHub shows, stays as it is. Light and dark follow the browser until the button in the top left corner turns them. The fonts and the text size are the ones VS Code had last.

| Key | What it does |
|---|---|
| `Cmd+S` | Saves the file |
| `Cmd+Z`, `Shift+Cmd+Z` | Undo, redo |
| `Cmd+/` | Shows the source in the same editor |
| `Cmd+F` | Find |

A dot in the top right corner, and before the name in the tab, marks an edit that is not saved. `Cmd+S` turns it into a green tick that fades. When the file changes on disk, the page shows the new text. When the page also has unsaved edits, a strip at the top asks which version to keep, and nothing is written until then.

In the copy of this computer, saving goes through a small Node.js program, the native host. Chrome starts one for each open file, and it ends when the tab closes. It reads and writes only the Markdown file that the tab has open. Without it, files open to read.

`./install.sh` builds the extension into `~/.local/share/markdown-editor/chrome` and registers the host. Two steps are done once in `chrome://extensions`: turn on Developer mode and load that folder with Load unpacked, then turn on Allow access to file URLs in the extension's details. Chrome lists access to all websites for this extension, because a Markdown file can be on any of them; it looks only at the addresses and the answers' headers of the pages a tab opens, and loads only Markdown. After an update, press the extension's reload button.

## Tests

`npm test` runs the tests without a window, then two separate VS Codes, one with each copy of the extension. `intellij/test.sh` runs a separate IntelliJ. Both run on Linux, inside a virtual screen of their own (`xvfb-run`), so no window reaches the screen and nothing can take the focus from the test. On a Mac they refuse to open a window, because it comes to the front of the work there and loses keys to it; the tests without a window still run. `MDE_WINDOWS=1` opens the windows on the screen of the computer anyway. `intellij/shot.sh`, which takes the picture of the plugin for the stores, follows the same rule.

`VSCODE_APP` names the VS Code to run, and `MDE_CHROMIUM` the Chromium. When one is missing on Linux, the test fails and says so.

`test/chrome.test.mjs` runs the extension in the Chromium that Playwright keeps, or in the one `MDE_CHROMIUM` names. Chrome itself refuses to load an extension from the command line.
