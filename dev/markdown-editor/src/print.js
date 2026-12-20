// The page Chrome prints: the document drawn once by the same editor, whole, and then made still.
import { createEditor } from "@petmakris/live-markdown";
import { LanguageDescription, forceParsing } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { renderFormula } from "./formula.js";
import { showLook } from "./look.js";
import { pictureAddress, slug } from "./text.js";
import "@petmakris/live-markdown/live-markdown.css";
import "./fonts.css";
import "./print.css";

const job = JSON.parse(document.getElementById("job").textContent);
const here = document.currentScript.src;
const A4 = (174 / 25.4) * 96; // the paper less its margins, in pixels

const diagrams = [];
let library;
const renderDiagram = (code) => {
  library ??= new Promise((ok, no) => { const s = document.createElement("script"); s.src = new URL("diagram.js", here).href; s.onload = ok; s.onerror = () => no(new Error("The diagrams could not be loaded.")); document.head.append(s); });
  const drawn = library.then(() => window.renderDiagram(code));
  diagrams.push(drawn.catch(() => {}));
  return drawn;
};

async function print() {
  const { text } = job, look = showLook(job.look), parent = document.getElementById("editor");
  document.documentElement.style.setProperty("--zoom", A4 / look.width);
  // Colours need the languages before the document is drawn.
  const names = new Set([...text.matchAll(/^[\s>]*(?:```+|~~~+)\s*([\w+#.-]+)/gm)].map((m) => m[1]));
  await Promise.all([...names].map((n) => LanguageDescription.matchLanguageName(languages, n, true)?.load()));
  // Text and diagrams are measured in their own letters, so those come first.
  await Promise.all([400, 500, 600, 700].flatMap((w) => ["normal", "italic"].map((s) => document.fonts.load(`${s} ${w} 16px ${look.font}`).catch(() => {}))));
  const editor = createEditor({
    parent, doc: text, codeLanguages: languages, readOnly: true, history: false, unfold: true, renderFormula, renderDiagram,
    resolveImage: (src) => pictureAddress(src, /^https?:/i),
  });
  forceParsing(editor.editorView, text.length, 10000);
  // The editor draws only what a window shows, with an empty gap for the rest. This switch is what it sets itself when a
  // page goes into print mode. It is not part of its public API, so the result is checked.
  const { editorView: view } = editor, whole = () => view.viewport.from === 0 && view.viewport.to === view.state.doc.length && !view.contentDOM.querySelector(".cm-gap");
  view.viewState.printing = true;
  for (let i = 0; i < 20 && (i < 2 || !whole()); i++) {
    view.measure();
    await new Promise((r) => requestAnimationFrame(r));
  }
  await Promise.all(diagrams);
  await document.fonts.ready; // a formula is as wide as its own letters
  for (let i = 0; i < 3; i++) { view.measure(); await new Promise((r) => requestAnimationFrame(r)); }
  if (!whole()) throw new Error("The document was not drawn to its end.");
  const still = parent.cloneNode(true);
  still.classList.add("still"); // made smaller only now: the editor measures its lines wrong while it is zoomed
  parent.replaceWith(still);
  for (const e of still.querySelectorAll(".cm-layer, .cm-lp-turn, .cm-lp-tools, .cm-lp-quote-raw, .cm-lp-note-raw, .cm-widgetBuffer, .cm-announced")) e.remove();
  for (const e of still.querySelectorAll("[contenteditable]")) e.removeAttribute("contenteditable");

  for (const l of still.querySelectorAll(".cm-line")) {
    if (!l.textContent && !l.querySelector("br, img, input, .cm-lp-hrw")) l.append(document.createElement("br")); // an empty line keeps its height
    if (l.textContent.length > 600) l.classList.add("long");
  }
  // A quote or a code block is one box on paper. Drawn line by line, fine seams show between the lines.
  for (const name of ["cm-lp-bq", "cm-lp-pre"]) {
    let box = null;
    for (const l of [...still.querySelectorAll(`.cm-content > .${name}`)]) {
      if (!box || l.classList.contains(`${name}-first`) || l.previousSibling !== box) {
        box = document.createElement("div");
        box.className = `box box-${name} ${[...l.classList].filter((c) => /^cm-lp-bq--|^cm-lp-fm$/.test(c)).join(" ")}`;
        l.before(box);
      }
      box.append(l);
    }
  }

  // A part that folds is a card, and the last ones first, so that a card inside another is ready when the outer one takes it.
  for (const f of [...still.querySelectorAll(".cm-lp-fold")].reverse()) {
    const card = document.createElement("div");
    card.className = "fold-card";
    f.before(card);
    for (let n = f, last = false; n && !last;) { const next = n.nextSibling; last = n.classList.contains("cm-lp-fold-end"); card.append(n); n = next; }
  }

  // Real headings and links give the PDF its outline and its places to click.
  const turn = (e, tag) => { const n = document.createElement(tag); for (const a of e.attributes) n.setAttribute(a.name, a.value); n.append(...e.childNodes); e.replaceWith(n); return n; };
  const seen = new Map();
  for (const h of still.querySelectorAll(".cm-lp-h")) {
    const n = turn(h, /cm-lp-h([123])/.exec(h.className)[0].slice(-2)), base = slug(n.textContent), k = seen.get(base) ?? 0;
    seen.set(base, k + 1);
    n.id = k ? `${base}-${k}` : base;
  }
  for (const l of still.querySelectorAll(".cm-lp-link[data-href]")) {
    const href = l.dataset.href, place = href[0] === "#" && document.getElementById(decodeURIComponent(href.slice(1)).toLowerCase());
    if (place) turn(l, "a").href = `#${encodeURIComponent(place.id)}`;
    else if (/^(https?|mailto):/i.test(href)) turn(l, "a").href = href;
  }
  for (const n of still.querySelectorAll(".cm-lp-note-n")) n.id = n.dataset.note;
  for (const n of still.querySelectorAll(".cm-lp-note")) turn(n, "a").href = `#${n.dataset.note}`;
  document.title = still.querySelector("h1")?.textContent || job.name;
  await Promise.all([...still.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  return true;
}
// pdf.js waits for this.
window.printed = print();
