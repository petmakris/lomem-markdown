# Lomem Markdown

Opens Markdown files in an editor that shows the finished document while you type.

![A Markdown file in VS Code, drawn as a finished document](https://petmakris.github.io/lomem-markdown/media/vscode.png)

- Headings, lists, tasks, tables, quotes, code, pictures, links, footnotes and parts that fold are drawn in place.
- Formulas are drawn by KaTeX, and `mermaid` blocks by Mermaid. A click opens the code beside the picture.
- Tables are edited cell by cell. Tab goes to the next cell, and Enter to the row below.
- A click moves no text. The file changes only where you type.
- A document is saved as a PDF that looks as it does in the editor.

| Key on the Mac | On Windows and Linux | What it does |
|---|---|---|
| `Shift+Cmd+2` | `Ctrl+Shift+2` | Switch between this editor and the text editor, on the same line |
| `Shift+Cmd+9` | `Ctrl+Shift+9` | Open the other one beside it |
| `Cmd+/` | `Ctrl+/` | Show the source, with line numbers |
| `Cmd+B`, `Cmd+I` | `Ctrl+B`, `Ctrl+I` | Bold, italic |
| `Cmd+F` | `Ctrl+F` | Find |
| `Cmd+click` | `Ctrl+click` | Open a link |

## Settings

- `markdownEditor.fontSize` is the size of the text, and `markdownEditor.width` is the widest it gets. The handle beside the text changes the width too.
- The text font comes from `markdown.preview.fontFamily`, and the code font from `editor.fontFamily`.

## Good to know

- A search result opens the file at its top, not at the line of the result. VS Code has no finished way yet for an editor like this one to go to a line.
- A PDF needs Chrome, Chromium, Edge or Brave on the computer. No window opens.
- To open Markdown files in the text editor again, run `View: Reopen Editor With...` and choose the default.

The same editor exists for IntelliJ and Chrome: [petmakris.github.io/lomem-markdown](https://petmakris.github.io/lomem-markdown/). It sends nothing anywhere: [privacy](https://petmakris.github.io/lomem-markdown/privacy.html).
