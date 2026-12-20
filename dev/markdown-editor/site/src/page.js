// The public page: the editor, open on a document that a visitor can change. Nothing they type leaves the page.
import { createEditor } from "@petmakris/live-markdown";
import { LanguageDescription } from "@codemirror/language";
import "@petmakris/backdrop/backdrop.css";
import "@petmakris/live-markdown/live-markdown.css";
import "../../src/fonts.css";
import { renderFormula } from "../../src/formula.js";
import { headingLine, pictureAddress } from "../../src/text.js";
import text from "./document.md";
import "./page.css";

const here = [LanguageDescription.of({ name: "JavaScript", alias: ["js"], load: async () => (await import("@codemirror/lang-javascript")).javascript() })];
const editor = createEditor({
  parent: document.getElementById("editor"), doc: text, codeLanguages: here, renderFormula,
  renderDiagram: async (code) => (await import("../../src/diagram.js")).renderDiagram(code),
  resolveImage: (src) => pictureAddress(src),
  openLink: (href) => {
    if (href.startsWith("#")) { const to = headingLine(editor.getText(), href.slice(1)); if (to) editor.scrollToLine(to); }
    else if (/^https?:/i.test(href)) open(href, "_blank", "noopener");
  },
  onToggleView: () => show(view === "live" ? "source" : "live"),
});
let view = "live";
const buttons = [...document.querySelectorAll("[data-view]")];
function show(v) {
  view = v;
  editor.setView(v);
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.view === v));
}
for (const b of buttons) b.onclick = () => { show(b.dataset.view); editor.focus(); };
window.editor = editor;
