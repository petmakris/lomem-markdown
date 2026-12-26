# live-markdown

A Markdown editor for the browser. The document is drawn rendered while you type, and a click moves no text: the marks stay hidden, and a heading's `#` shows in the margin. The text stays the file's own: nothing reads it into another model and writes it back, so line wraps, list markers and blank lines are kept byte for byte.

Try it: https://petmakris.github.io/live-markdown/

## Install

```
npm i @petmakris/live-markdown
```

## Use

```js
import { createEditor } from '@petmakris/live-markdown';
import '@petmakris/live-markdown/live-markdown.css';

const editor = createEditor({
  parent: document.getElementById('editor'),
  doc: '# Hello',
  onChange: (text) => save(text),
});
```

With React:

```jsx
import { MarkdownEditor } from '@petmakris/live-markdown/react';

<MarkdownEditor value={text} onChange={setText} view="live" />
```

Without a bundler, `dist/live-markdown.standalone.js` is one ES module with CodeMirror inside.

## Views

| View | What it draws |
|------|---------------|
| `live` | Headings, lists, tasks, quotes, callouts, tables, code, links and images rendered |
| `source` | Every byte, coloured, with line numbers and folding |

`editor.setView('source')` switches. Both views are one editor, so the cursor, the selection and undo survive.

## Tables, links and marks

A click in a table edits that cell. Tab goes to the next cell and Enter to the row below, and both add a row at the end. The buttons above the table add and remove rows and columns. Only the text of the cell changes in the file.

A click in a link shows its address above it, to change or open. A bare address shows only its site, and shows whole while you type it. ⌘B, ⌘I and ⌘E put a mark round the selection, or take it away inside one. A single line break in a paragraph is drawn as a space, as Markdown reads it, and one you type stays visible.

## Lists of entries

A list item that starts with a date or a short link before a colon, such as `- 14 Sep: …` or `- [14 Sep](day.md): …`, shows that start as a label. A last sentence in italics, such as `*harbour log*`, is drawn small and grey as its source.

## Quoted words

Words between quotation marks (`"…"`, `“…”`, `„…“` or `«…»`) are drawn slanted, grey and in their own font, between « and ». The file keeps its own marks. `--lm-quote` and `--lm-quote-font` change the colour and the font.

## Formulas, diagrams, footnotes and folds

- `$x$` in a sentence and `$$x$$` on lines of its own are drawn by `renderFormula`, and a ` ```mermaid ` block by
  `renderDiagram`. The package brings no library for them. Without the option the text stays as it is. A click opens the
  code in a field, and the picture follows the typing.
- `[^name]` and `[^name]: text` are numbered by their place in the text. A click goes to the note, and back.
- A block of HTML that only lays out text and pictures (`<p align="center">`, `<img>`, `<table>`, `<kbd>` and the like) is
  drawn, and a click opens its code. The elements are built anew from a list of tags and attributes. A block with any
  other tag, such as `<script>`, `<style>` or `<iframe>`, stays text.
- `<details>` with a `<summary>` opens and closes. The search opens a part that holds a match.

## Options

| Option | Meaning |
|--------|---------|
| `view`, `readOnly`, `autoFocus` | The state it starts in |
| `onChange(text)` | An edit made in the editor. Text set with `setText` does not call it |
| `onSave`, `onDone`, `onToggleView` | ⌘S, Escape and ⌘/. A key without a callback is left to the page (⌘/ switches the view) |
| `references` | Patterns that read as references, each with an optional `href(match)` |
| `calloutTone(text)` | The tone of a quote: `stop`, `warn`, `ok`, `info` or null. The default reads ⛔ 🔴 ⚠️ ✅ ℹ️ and GitHub's `[!NOTE]` family |
| `codeLanguages` | Languages for fenced code, such as `languages` of `@codemirror/language-data` |
| `renderFormula(tex, block)` | Returns the element that shows a formula, for example from KaTeX |
| `renderDiagram(code)` | Returns a promise of the element that shows a Mermaid diagram |
| `unfold` | Draws every `<details>` part open, for print |
| `resolveImage(src)` | The address an image is loaded from. Without it images stay text |
| `openLink(href)` | Opens a link on ⌘-click. The default opens web and mail addresses in a new tab |
| `history` | `false` for a host that keeps undo itself |
| `extensions` | Extra CodeMirror extensions |

The editor has `getText`, `setText` (the smallest edit, so the cursor stays), `setView`, `setReadOnly`, `focus`, `scrollToLine` and `destroy`. `editorView` is the CodeMirror view.

Keys: ⌘B bold, ⌘I italic, ⌘E code, ⌘K link, ⌘/ view.

## Look

Every colour and font is a CSS variable on `.lm`, such as `--lm-accent`, `--lm-text` and `--lm-font-mono`; the list is at the top of `live-markdown.css`. `class="lm-dark"` on an element around the editor sets the dark values. `--lm-leading`, `--lm-gap` and `--lm-item` are the line height, the height of a blank line and the space above a list item. Text size, font and width come from the page: the look is made for 18px text in a column of 720px.

For a CodeMirror editor of your own, `livePreview(options)` and `sourceView(options)` are plain extensions.

MIT
