import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchKeymap, searchPanelOpen, setSearchQuery } from "@codemirror/search";
import { syntaxTree } from "@codemirror/language";
import { StateField } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, keymap, runScopeHandlers } from "@codemirror/view";
import { TableText } from "@petmakris/live-markdown";

const MOST = 5000, mac = /Mac/.test(navigator.platform);

/** Every match of the search, and which of them is selected (or -1). Empty while the box is closed. */
const found = StateField.define({
  create: () => ({ all: [], now: -1 }),
  update(v, tr) {
    const asked = tr.effects.some((e) => e.is(setSearchQuery)), shown = searchPanelOpen(tr.state);
    if (!shown) return v.all.length ? { all: [], now: -1 } : v;
    if (!asked && !tr.docChanged && !tr.selection && searchPanelOpen(tr.startState)) return v;
    let { all } = v;
    if (asked || tr.docChanged || !searchPanelOpen(tr.startState)) {
      all = [];
      const q = getSearchQuery(tr.state);
      if (q.search && q.valid) for (const c = q.getCursor(tr.state); all.length < MOST && !c.next().done;) if (c.value.to > c.value.from) all.push({ from: c.value.from, to: c.value.to });
    }
    const s = tr.state.selection.main;
    return { all, now: all.findIndex((m) => m.from === s.from && m.to === s.to) };
  },
});

const above = (node, name) => { while (node && node.name !== name) node = node.parent; return node; };

/** Shows the matches the search itself cannot draw: in the cells of a table, and in an address that is hidden, where the link's words stand for it. */
const extras = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.links(view.state); this.later(view); }
  update(u) {
    if (u.startState.field(found) !== u.state.field(found)) this.decorations = this.links(u.state);
    if (u.docChanged || u.viewportChanged || u.geometryChanged || u.startState.field(found) !== u.state.field(found)) this.later(u.view);
  }
  links(state) {
    const { all, now } = state.field(found), tree = syntaxTree(state), out = [];
    all.forEach((m, i) => {
      const url = above(tree.resolveInner(m.from, 1), "URL");
      if (!url || above(url, "Table")) return;
      const l = url.parent?.name === "Link" ? url.parent : url;
      out.push(Decoration.mark({ class: i === now ? "find-link find-link-now" : "find-link" }).range(l.from, l.to));
    });
    return Decoration.set(out, true);
  }
  later(view) { view.requestMeasure({ key: this, read: () => this.cells(view), write: ([all, now]) => { CSS.highlights.set("found", new Highlight(...all)); CSS.highlights.set("found-now", new Highlight(...now)); } }); }
  cells(view) {
    const { all, now } = view.state.field(found), drawn = new Map(), seen = new Map(), out = [[], []];
    if (!all.length) return out;
    const { doc } = view.state, tree = syntaxTree(view.state);
    for (const d of view.contentDOM.querySelectorAll(".cm-lp-table")) drawn.set(view.posAtDOM(d), d);
    all.forEach((m, i) => {
      const node = drawn.size && above(tree.resolveInner(m.from, 1), "Table");
      if (!node) return;
      const from = doc.lineAt(node.from).from, dom = drawn.get(from);
      if (!dom) return;
      const { row, col } = new TableText(doc.sliceString(from, doc.lineAt(node.to).to)).at(m.from - from);
      const cell = dom.querySelector(`[data-row="${row}"][data-col="${col}"]`), word = doc.sliceString(m.from, m.to).toLowerCase(), key = `${from} ${row} ${col} ${word}`;
      if (!cell) return;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      out[i === now ? 1 : 0].push(inCell(cell, word, nth));
    });
    return out;
  }
  destroy() { CSS.highlights.delete("found"); CSS.highlights.delete("found-now"); }
}, { decorations: (v) => v.decorations });

/** The nth place of a word in a cell, or the whole cell when the word is in a part that is not drawn. */
function inCell(cell, word, nth) {
  const r = document.createRange(), text = cell.textContent.toLowerCase();
  let at = -1;
  for (let i = 0; i <= nth; i++) { at = text.indexOf(word, at + 1); if (at < 0) break; }
  r.selectNodeContents(cell);
  if (at < 0) return r;
  const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let start = false;
  for (let n, p = 0; (n = walk.nextNode()); p += n.data.length) {
    if (!start && at < p + n.data.length) { r.setStart(n, at - p); start = true; }
    if (at + word.length <= p + n.data.length) { r.setEnd(n, at + word.length - p); break; }
  }
  return r;
}

const ICONS = {
  open: "M6 4l4 4-4 4", up: "M8 12.5v-9M4 7.5l4-4 4 4", down: "M8 3.5v9M4 8.5l4 4 4-4", close: "M4 4l8 8M12 4l-8 8",
  one: "M3 4.5h5M3 11.5h10M10.5 2.5l2 2-2 2M12.5 4.5H10", all: "M3 3.5h5M3 8h10M3 12.5h10M10.5 1.5l2 2-2 2M12.5 3.5H10",
};
const key = (k) => (mac ? k.replace("Mod+", "⌘").replace("Shift+", "⇧").replace("Enter", "↩") : k.replace("Mod", "Ctrl"));
function el(tag, props, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
function button(icon, title, run, text) {
  const b = el("button", { type: "button", title });
  b.setAttribute("aria-label", title);
  if (text) b.textContent = text; else b.innerHTML = `<svg viewBox="0 0 16 16"><path d="${ICONS[icon]}"/></svg>`;
  b.addEventListener("mousedown", (e) => e.preventDefault()); // the cursor stays in the field
  b.addEventListener("click", run);
  return b;
}

let withReplace = false;

function panel(view) {
  const field = (placeholder) => { const i = el("input", { type: "text", placeholder, spellcheck: false, autocomplete: "off" }); i.setAttribute("aria-label", placeholder); return i; };
  const find = field("Find"), replace = field("Replace"), count = el("output", {});
  find.setAttribute("main-field", "true");
  let query = getSearchQuery(view.state), said = null;

  const go = (run) => () => { said = null; run(view); };
  const ask = (change) => {
    const q = { search: find.value, replace: replace.value, caseSensitive: query.caseSensitive, regexp: query.regexp, wholeWord: query.wholeWord, literal: true, ...change };
    query = new SearchQuery(q);
    said = null;
    view.dispatch({ effects: setSearchQuery.of(query) });
    // The first match from here on is shown while the word is typed.
    const { all } = view.state.field(found), m = all.find((x) => x.from >= view.state.selection.main.from) ?? all[0];
    if (m) view.dispatch({ selection: { anchor: m.from, head: m.to }, effects: show(m), userEvent: "select.search" });
  };
  const option = (name, text, title) => { const b = button(null, title, () => { ask({ [name]: !query[name] }); find.focus(); }, text); b.className = `find-option find-${name}`; return b; };
  const options = { caseSensitive: option("caseSensitive", "Aa", "Match case"), wholeWord: option("wholeWord", "ab", "Whole word"), regexp: option("regexp", ".*", "Regular expression") };
  const one = () => { said = null; replaceNext(view); };
  const every = () => { const n = view.state.field(found).all.length; if (!n) return; replaceAll(view); said = `${n} replaced`; paint(); };
  const previous = button("up", `Previous (${key("Shift+Enter")})`, go(findPrevious)), next = button("down", "Next (" + key("Enter") + ")", go(findNext));
  const oneButton = button("one", `Replace (${key("Enter")})`, one), allButton = button("all", `Replace all (${key("Mod+Enter")})`, every);
  const fold = button("open", "Replace", () => { expand(!withReplace); (withReplace ? replace : find).focus(); });
  fold.className = "find-fold";
  const second = el("div", { className: "find-row" }, el("div", { className: "find-field" }, replace), oneButton, allButton);
  const dom = el("div", { className: "find" }, fold, el("div", { className: "find-rows" },
    el("div", { className: "find-row" }, el("div", { className: "find-field" }, find, count, options.caseSensitive, options.wholeWord, options.regexp), previous, next, button("close", "Close (Esc)", () => closeSearchPanel(view))),
    second));
  dom.setAttribute("role", "search");
  const expand = (on) => { withReplace = on && !view.state.readOnly; second.hidden = !withReplace; fold.setAttribute("aria-expanded", withReplace); };
  fold.hidden = view.state.readOnly;

  function paint() {
    const { all, now } = view.state.field(found), none = !!query.search && !all.length;
    count.textContent = said ?? (!query.search ? "" : !query.valid ? "Not valid" : none ? "None" : now < 0 ? String(all.length) : `${now + 1} of ${all.length}${all.length === MOST ? "+" : ""}`);
    dom.classList.toggle("find-none", none && !said);
    for (const b of [previous, next, oneButton, allButton]) b.disabled = !all.length;
    for (const [name, b] of Object.entries(options)) b.setAttribute("aria-pressed", query[name]);
  }
  const typed = () => { if (find.value !== query.search || replace.value !== query.replace) ask({}); };
  find.addEventListener("input", typed);
  replace.addEventListener("input", () => { query = new SearchQuery({ ...parts(query), replace: replace.value }); view.dispatch({ effects: setSearchQuery.of(query) }); });
  dom.addEventListener("keydown", (e) => {
    const mod = mac ? e.metaKey : e.ctrlKey;
    if (e.key === "Enter" && e.target === find) (e.shiftKey ? go(findPrevious) : go(findNext))();
    else if (e.key === "Enter" && e.target === replace) (mod ? every : one)();
    else if (!runScopeHandlers(view, e, "search-panel")) return;
    e.preventDefault();
  });

  const fill = () => { find.value = query.search; replace.value = query.replace; };
  fill(); expand(withReplace); paint();
  return {
    dom, top: true,
    mount() { find.select(); },
    update(u) {
      for (const tr of u.transactions) for (const e of tr.effects) if (e.is(setSearchQuery) && !e.value.eq(query)) { query = e.value; fill(); }
      if (wantReplace) { wantReplace = false; expand(true); }
      if (u.startState.field(found) !== u.state.field(found) || u.transactions.length) paint();
      if (u.docChanged && said && u.transactions.some((t) => t.isUserEvent("input.type"))) said = null;
    },
  };
}
const parts = (q) => ({ search: q.search, replace: q.replace, caseSensitive: q.caseSensitive, regexp: q.regexp, wholeWord: q.wholeWord, literal: q.literal });
// A match is never left under the box.
const show = (m) => EditorView.scrollIntoView(m.from, { y: "nearest", yMargin: 120 });

let wantReplace = false;
const openReplace = (view) => { wantReplace = withReplace = true; openSearchPanel(view); view.dispatch({}); return true; }; // a box that is open already learns it from the second

/** What the IDE's own find keys run. */
export const findCommands = { find: openSearchPanel, replace: openReplace, findNext, findPrevious };

export const finder = [
  search({ top: true, literal: true, createPanel: panel, scrollToMatch: show }),
  found, extras,
  keymap.of(searchKeymap.filter((k) => k.key === "Escape" || k.key === "Mod-d")),
];
