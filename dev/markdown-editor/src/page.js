import { createEditor } from "@petmakris/live-markdown";
import { languages } from "@codemirror/language-data";
import { EditorView, keymap } from "@codemirror/view";
import { findCommands, finder } from "./find.js";
import { renderFormula } from "./formula.js";
import { showLook } from "./look.js";
import { headingLine, keepTyped, pictureAddress } from "./text.js";
import { widthHandle } from "./width.js";
import "@petmakris/live-markdown/live-markdown.css";
import "./page.css";

const vscode = acquireVsCodeApi();
const parent = document.getElementById("editor");
let editor, timer = null;
/** The last text that the host and the page both had. */
let agreed = "";

// Typing is sent at a pause or at the end of a word, so one undo takes back a word and not a letter.
const sendNow = () => {
  if (timer === null) return null;
  clearTimeout(timer); timer = null;
  return (agreed = editor.getText());
};
const edited = () => {
  clearTimeout(timer);
  timer = setTimeout(() => vscode.postMessage({ type: "edit", text: sendNow() }), /\s/.test(lastTyped) ? 0 : 250);
};
let lastTyped = "";

const theme = () => {
  const was = document.body.classList.contains("lm-dark"), dark = document.body.classList.toggle("lm-dark", /vscode-(dark|high-contrast)(?!-light)/.test(document.body.className));
  // A diagram holds the colours it was drawn with.
  if (editor && was !== dark && document.querySelector(".cm-lp-diagram")) { editor.setView("source"); editor.setView("live"); }
};

function start(m) {
  showLook(m.look); theme();
  new MutationObserver(theme).observe(document.body, { attributeFilter: ["class"] });
  editor = createEditor({
    parent, doc: m.text, readOnly: m.readOnly, codeLanguages: languages,
    history: m.history === true, // undo is the host's where it keeps one (VS Code: it covers every editor of the file); Chrome has none, so it asks for this one
    onChange: edited,
    renderFormula,
    renderDiagram: async (code) => (await import("./diagram.js")).renderDiagram(code),
    openLink: (href) => {
      if (!href.startsWith("#")) return vscode.postMessage({ type: "open", href });
      const to = headingLine(editor.getText(), href.slice(1));
      if (to) editor.scrollToLine(to);
    },
    resolveImage: (src) => pictureAddress(src),
    extensions: [
      finder,
      keymap.of([{ key: "Mod-e", run: () => true }]), // left to VS Code's own shortcuts
      EditorView.updateListener.of((u) => {
        u.transactions.forEach((t) => t.changes.iterChanges((_a, _b, _c, _d, text) => { lastTyped = text.toString(); }));
        if (u.selectionSet || u.docChanged) tellSelection(u.state);
      }),
    ],
  });
  agreed = editor.getText();
  if (m.line > 1) editor.scrollToLine(m.line); else editor.focus();
  tellSelection(editor.editorView.state);
  window.editor = editor;
  widthHandle(() => editor, (width) => vscode.postMessage({ type: "width", width }));
}

// VS Code counts lines and characters from 0, and the page's lines are the file's lines.
const place = (doc, pos) => { const l = doc.lineAt(pos); return { line: l.number - 1, ch: pos - l.from }; };
const offset = (doc, p) => { const l = doc.line(Math.min(Math.max(p.line + 1, 1), doc.lines)); return Math.min(l.from + p.ch, l.to); };
function tellSelection(state) {
  const r = state.selection.main;
  vscode.postMessage({ type: "selection", anchor: place(state.doc, r.anchor), head: place(state.doc, r.head) });
}
function reveal(m) {
  const v = editor.editorView, doc = v.state.doc;
  v.dispatch({
    selection: m.selection && { anchor: offset(doc, m.selection.anchor), head: offset(doc, m.selection.head) },
    effects: EditorView.scrollIntoView(offset(doc, m.from), { y: "center" }),
  });
  if (m.focus) editor.focus();
}
// The host's text can arrive in the moment before typed letters were sent, for example after a redo. They are kept and sent.
function setText(text) {
  const base = agreed, typed = sendNow(), both = typed === null ? text : keepTyped(base, typed, text);
  editor.setText(both);
  agreed = text;
  if (both !== text) edited();
}
function restore({ y, anchor, head }) {
  const v = editor.editorView, n = v.state.doc.length;
  v.dispatch({ selection: { anchor: Math.min(anchor, n), head: Math.min(head, n) } });
  scrollTo(0, y);
}

addEventListener("message", ({ data: m }) => {
  if (m.type === "start") start(m);
  else if (m.type === "text") setText(m.text);
  else if (m.type === "flush") vscode.postMessage({ type: "flushed", text: sendNow() });
  else if (m.type === "line") editor.scrollToLine(m.line);
  else if (m.type === "reveal") reveal(m);
  else if (m.type === "capture") { const { anchor, head } = editor.editorView.state.selection.main; vscode.postMessage({ type: "captured", id: m.id, state: { y: scrollY, anchor, head } }); }
  else if (m.type === "restore") restore(m.state);
  else if (m.type === "look") showLook(m.look);
  else if (m.type === "readonly") editor.setReadOnly(m.on);
  else if (m.type === "find") findCommands[m.name](editor.editorView);
  else if (TEST_HOOK && m.type === "test") vscode.postMessage({ type: "tested", id: m.id, value: new Function("editor", `return (${m.code})`)(editor) });
});
// The cursor can be in the editor, in a table's cell or in a link's address: the keys are this editor's in all three.
for (const name of ["focusin", "focusout"]) parent.addEventListener(name, (e) => vscode.postMessage({ type: "focus", on: name === "focusin" || parent.contains(e.relatedTarget) }));
// The last letters go out before another window can read or save the file.
addEventListener("blur", () => { const text = editor && sendNow(); if (text) vscode.postMessage({ type: "edit", text }); });
addEventListener("focus", () => { if (document.activeElement === document.body) editor?.focus(); });
// ⌘E is VS Code's here, also in a cell.
addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "e") e.preventDefault(); }, true);
vscode.postMessage({ type: "ready" });
