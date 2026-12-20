# Chrome Web Store: what goes into each field

**File:** `out/lomem-markdown-chrome-<version>.zip`. **Category:** Tools. **Language:** English.

**Description**

Lomem Markdown opens Markdown files in Chrome as a finished document, and lets you edit the ones on your computer.

• Headings, lists, tasks, tables, quotes, code, pictures, footnotes and parts that fold
• Formulas and Mermaid diagrams
• Tables that are edited cell by cell
• Light and dark

To read files on your computer, turn on "Allow access to file URLs" in the extension's details. Then open a .md file in Chrome.
To edit a file, press the pencil and choose the file once. Cmd+S or Ctrl+S saves it. If the file changes on disk meanwhile, the page asks which text to keep.
To read Markdown files on websites too, press Allow on the extension's first page.

Nothing is collected or sent anywhere.

**Single purpose:** Shows Markdown files as a formatted document, and edits the ones on the user's computer.

**Why each permission is needed**

| Permission | Reason |
|---|---|
| `webNavigation` | Notices that a tab opens a file whose name ends in .md or .markdown, to show it in the editor. |
| `webRequest` | Reads the type of the answer for an address that ends in .md or .markdown, to tell a Markdown file from a web page with such an address. It blocks and changes nothing. |
| `file:///*` | Reads the Markdown file that the user opens. |
| `http://*/*`, `https://*/*` (optional) | Asked for only when the user presses Allow. Loads the Markdown file that the user opens on a website, which can be any website. |

**Remote code:** none. **Data use:** no data is collected; tick all three statements.

**Privacy policy:** https://petmakris.github.io/lomem-markdown/privacy.html

**Pictures:** `store/pictures/chrome-1.png`, `chrome-2.png`, `chrome-3.png` (1280 by 800). **Icon:** `icon/icon-128.png`.
