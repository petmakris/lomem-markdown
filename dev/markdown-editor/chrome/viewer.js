// The page of the Chrome extension. It gives the editor's page (src/page.js) the same two ends it has in VS Code, a way
// to send a message and the messages it gets (like src/bridge.js does for IntelliJ), and does what extension.js does there:
// it holds the file's text, writes it through the native host and follows the file on disk. Without the host the page only reads.
import "../src/fonts.css";
import "./chrome.css";
import { alreadyMine, choose, serveFile } from "./picked.js";
import { LEAST, wholeLook } from "../src/look.js";
import { MARKDOWN, headingLine, readLink } from "../src/text.js";

const HOST = "dev.petmakris.markdown_editor";
const mac = /Mac/.test(navigator.platform);
const fileUrl = new URLSearchParams(location.search).get("file");

// A web page that opened this tab can still send it messages. The editor takes only this side's, which have no source.
addEventListener("message", (e) => { if (e.source) e.stopImmediatePropagation(); }, true);
const toPage = (m) => window.dispatchEvent(new MessageEvent("message", { data: m }));
window.acquireVsCodeApi = () => ({ postMessage: (m) => from[m.type]?.(m) });

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (label, run) => el("button", { type: "button", textContent: label, onclick: run });

// The theme is the browser's until the button in the corner turns it. Turned back to what the browser has, it follows the
// browser again. body carries the editor's light values, and page.js adds the dark ones.
const scheme = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (localStorage.getItem("theme") ?? (scheme.matches ? "dark" : "light")) === "dark";
const turn = el("button", { type: "button", className: "turn" });
turn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 3a7 7 0 0 1 0 14z"/></svg>';
function paint() {
  const dark = isDark();
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  document.body.classList.toggle("vscode-dark", dark);
  document.body.classList.toggle("vscode-light", !dark);
  turn.ariaLabel = turn.title = dark ? "Light" : "Dark";
}
turn.onclick = () => {
  const dark = !isDark();
  if (dark === scheme.matches) localStorage.removeItem("theme"); else localStorage.setItem("theme", dark ? "dark" : "light");
  paint();
};
document.body.classList.add("lm-light");
document.body.append(turn);
scheme.addEventListener("change", paint);
addEventListener("storage", (e) => { if (e.key === "theme") paint(); }); // turned in another tab
paint();

// The look VS Code had last comes with a file on disk, and is kept here for the pages that have no host. The width of the
// handle on this page goes before it.
const kept = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const look = () => {
  const l = wholeLook(kept("look")), width = kept("width");
  return width >= LEAST ? { ...l, width } : l;
};

// What the page holds, as far as this side knows.
let port = null, waiting = null, seq = 0;
const answers = new Map();
let base = null;          // the text and hash the disk had when the page last read or wrote it
let current = "";         // the text in the page
let pending = false;      // a key was typed that the page has not sent yet
/** The copy of the store has no permission for a native host. */
const native = Boolean(chrome.runtime.connectNative);
let tooLarge = false;
let editable = false, conflict = null, flushDone = null;
let name = "";

const dirty = () => pending || (base && current !== base.text);
// The mark in the corner: a dot while an edit is not saved, a tick that fades after a save.
const mark = el("div", { className: "mark", role: "status" });
mark.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4l2.7 2.7L12 5.4"/></svg>';
document.body.append(mark);
const show = (state) => { mark.dataset.state = state; mark.ariaLabel = { unsaved: "Not saved", saved: "Saved" }[state] ?? ""; };
mark.addEventListener("animationend", (e) => { if (e.animationName === "mark-fade") show(""); });
function title() {
  document.title = `${dirty() ? "● " : ""}${name}`;
  if (dirty()) show("unsaved"); else if (mark.dataset.state === "unsaved") show("");
}
function saved() {
  title();
  if (dirty()) return; // typed on while it was being written
  show("");
  void mark.offsetWidth; // a second save in a row starts the tick again
  show("saved");
}
const flush = () => new Promise((done) => { flushDone = done; toPage({ type: "flush" }); setTimeout(done, 500); });

const from = {
  ready: () => ready(),
  edit: ({ text }) => { pending = false; current = text; title(); },
  flushed: ({ text }) => { if (text !== null) { pending = false; current = text; } flushDone?.(); title(); },
  width: ({ width }) => { if (width == null) localStorage.removeItem("width"); else localStorage.setItem("width", width); toPage({ type: "look", look: look() }); },
  open: ({ href }) => openLink(href),
};
let ready = () => {};
const started = new Promise((r) => { ready = r; });

function openLink(href) {
  const l = readLink(href);
  if (l.kind === "web") return chrome.tabs.create({ url: href });
  if (l.kind !== "file") return;
  const to = new URL(l.path.split("/").map(encodeURIComponent).join("/"), fileUrl);
  const hash = l.line ? `#L${l.line}` : href.includes("#") ? href.slice(href.indexOf("#")) : "";
  // On the web only the answer tells what the address holds, so background.js decides.
  if (to.protocol !== "file:") return location.assign(to.href + hash);
  if (MARKDOWN.test(to.pathname)) location.assign(`${chrome.runtime.getURL("viewer.html")}?file=${encodeURIComponent(to.href + hash)}`);
  else chrome.tabs.create({ url: to.href });
}

// A strip at the top says what changed on disk. It never writes anything by itself.
const strip = el("div", { className: "strip", role: "alert", hidden: true });
const note = el("div", { className: "note", hidden: true });
document.body.append(strip, note);
function say(parent, text, ...buttons) {
  parent.replaceChildren(el("span", { textContent: text }), ...buttons);
  parent.hidden = false;
}
const hide = (parent) => { parent.hidden = true; };

function showConflict() {
  if (!conflict) return hide(strip);
  const keep = button("Keep editing", () => hide(strip));
  if (conflict.gone) return say(strip, "The file was deleted or moved. Your text stays here.", keep);
  say(strip, "The file changed on disk, and this page has edits that are not saved.",
    ...(conflict.text === undefined ? [] : [button("Load the disk version", () => adopt(conflict))]),
    button("Overwrite the file with mine", () => { base = { text: conflict.text, hash: conflict.hash }; conflict = null; hide(strip); save(); }),
    keep);
}

function adopt(disk) {
  base = { text: disk.text, hash: disk.hash };
  current = disk.text; pending = false; conflict = null;
  toPage({ type: "text", text: disk.text });
  hide(strip); title();
}

/** The file changed on disk. */
async function changed(m) {
  await flush();
  if (m.type === "gone") { conflict = { gone: true }; return showConflict(); }
  if (m.hash === base.hash) { conflict = null; hide(strip); return title(); } // it is back as it was
  if (m.text !== undefined && m.text === current) { base = { text: m.text, hash: m.hash }; conflict = null; hide(strip); return title(); }
  if (m.text !== undefined && !dirty()) return adopt(m);
  conflict = { text: m.text, hash: m.hash };
  showConflict();
}

async function save() {
  if (!editable || !port) return;
  await flush();
  if (current === base.text && !conflict) return saved();
  // A change that is known is never written over.
  if (conflict) return showConflict();
  const text = current, id = ++seq;
  const r = await new Promise((done) => { answers.set(id, done); port.postMessage({ type: "save", id, text, baseHash: base.hash }); });
  if (r.type === "saved") { base = { text, hash: r.hash }; saved(); }
  else if (r.type === "refused" && r.reason === "changed") {
    if (r.text === text) { base = { text, hash: r.hash }; saved(); } else { conflict = { text: r.text, hash: r.hash }; showConflict(); }
  } else if (r.type === "refused" && r.reason === "gone") { conflict = { gone: true }; showConflict(); }
  else say(strip, `Not saved: ${r.reason}`, button("Close", () => hide(strip)));
}

// Cmd+S saves (Ctrl+S elsewhere). The browser's own save and find would do nothing useful here.
addEventListener("keydown", (e) => {
  if (!fileUrl || !(mac ? e.metaKey : e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  const find = k === "f" && !e.shiftKey ? "find" : k === "g" ? (e.shiftKey ? "findPrevious" : "findNext") : k === "h" && e.shiftKey === mac ? "replace" : null;
  if (k === "s" && !e.shiftKey) { e.preventDefault(); save(); }
  else if (find) { e.preventDefault(); toPage({ type: "find", name: find }); }
}, true);
document.getElementById("editor").addEventListener("beforeinput", () => { pending = true; title(); });
addEventListener("beforeunload", (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

/** A message of the native host or of picked.js, once the file is open. */
function heard(m) {
  if (m.id !== undefined && answers.has(m.id)) { answers.get(m.id)(m); return answers.delete(m.id); }
  if (m.type === "changed" || m.type === "gone") changed(m);
}

// The button that turns a page that only reads into one that edits, where there is no native host.
const pencil = el("button", { type: "button", className: "turn pencil", title: "Edit", ariaLabel: "Edit", hidden: true });
pencil.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 16.5l.8-3.6 9-9a1.6 1.6 0 0 1 2.3 0l.5.5a1.6 1.6 0 0 1 0 2.3l-9 9z"/></svg>';
document.body.append(pencil);
async function editWith(handle) {
  const s = await serveFile(handle, heard);
  if (!s?.opened.valid) return false;
  port = s.port; editable = true; pencil.hidden = true;
  if (s.opened.text !== current) toPage({ type: "text", text: s.opened.text });
  base = { text: s.opened.text, hash: s.opened.hash }; current = s.opened.text;
  toPage({ type: "readonly", on: false });
  title();
  return true;
}
async function offerEditing(path) {
  const mine = await alreadyMine(path);
  if (mine && await editWith(mine)) return;
  pencil.hidden = false;
  pencil.onclick = async () => {
    const h = await choose(path, current).catch(() => null);
    if (h === "other") say(note, `Choose ${name}, the file this page shows.`, button("Close", () => hide(note)));
    else if (h && await editWith(h)) hide(note);
  };
}

/** Opens the connection to the host. Resolves with its answer to `open`, or with `{type: "disconnected"}` when there is none. */
function connect(path) {
  return new Promise((done) => {
    try { port = chrome.runtime.connectNative(HOST); } catch (e) { return done({ type: "disconnected", reason: String(e.message ?? e) }); }
    waiting = done;
    port.onMessage.addListener((m) => {
      if (waiting && (m.type === "opened" || (m.type === "error" && m.id === undefined))) { const w = waiting; waiting = null; return w(m); }
      heard(m);
    });
    port.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message ?? "";
      port = null;
      if (waiting) { const w = waiting; waiting = null; return w({ type: "disconnected", reason }); }
      editable = false; toPage({ type: "readonly", on: true });
      for (const a of answers.values()) a({ type: "error", reason: "the editing helper stopped" });
      say(note, "The editing helper stopped. This page is view only now.", button("Close", () => hide(note)));
    });
    port.postMessage({ type: "open", path });
  });
}

const gist = (text) => text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

async function boot() {
  const url = (() => { try { return new URL(fileUrl); } catch { return null; } })();
  if (!url || !/^(file|https?):$/.test(url.protocol) || !MARKDOWN.test(url.pathname)) return setup();
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch { /* a bare % in an address */ }
  name = path.split("/").pop();
  title();
  if (url.protocol === "file:" ? !(await openFile(url, path)) : !(await openWeb(url))) return;
  current = base.text;
  await started;
  // Pictures are found from the document's folder. Not before the editor is loaded: its own script has a relative address.
  document.head.append(el("base", { href: new URL(".", url).href }));
  const to = url.hash.slice(1);
  const line = /^L(\d+)/.exec(to)?.[1] ?? (to ? headingLine(base.text, to) : null);
  const picks = url.protocol === "file:" && !editable && !native && !tooLarge;
  toPage({ type: "start", text: base.text, line: Number(line) || 1, look: look(), readOnly: !editable, history: true });
  title();
  if (picks) offerEditing(path);
}

/** A file on the web, only to read: the host is never started for it. Cookies go along, for a file behind a sign-in. */
async function openWeb(url) {
  try {
    const r = await fetch(url.href.replace(/#.*/, ""), { credentials: "include" });
    if (!r.ok) return fail(`The site answered ${r.status}.`);
    base = { text: gist(await r.text()), hash: null };
    return true;
  } catch { return fail("Chrome could not load the file."); }
}

/** A file on disk, through the host when there is one. */
async function openFile(url, path) {
  const hasAccess = await chrome.extension.isAllowedFileSchemeAccess();
  const host = native ? await connect(path) : { type: "disconnected" };
  let why = "", once = false;
  if (host.type === "opened") {
    base = { text: host.text, hash: host.hash }; editable = !host.readOnly;
    localStorage.setItem("look", JSON.stringify(host.look));
    if (host.readOnly) why = "This file is not valid UTF-8, so it is view only.";
  } else if (host.type === "error" && host.reason !== "too large") {
    return fail(host.reason === "not found" ? "The file is not there." : `Cannot open the file: ${host.reason}`);
  } else {
    // Reading needs no host: Chrome reads the file itself.
    port = null;
    try { base = { text: gist(await (await fetch(url.href.replace(/#.*/, ""))).text()), hash: null }; }
    catch { return fail(hasAccess ? "Chrome could not read the file." : "Chrome has no access to file URLs for this extension. Open chrome://extensions, choose Details on Lomem Markdown and turn on Allow access to file URLs."); }
    if (host.type === "error") tooLarge = true, why = "This file is too large to edit here, so it is view only.";
    else if (native) { why = "This page is view only. To edit, run install.sh of the markdown-editor tool, then reload the page."; once = true; }
  }
  // Without the host the note comes once, the first time, and not again.
  if (why && (!once || localStorage.getItem("noted") !== "1")) {
    say(note, why, button("Close", () => hide(note)));
    if (once) localStorage.setItem("noted", "1");
  }
  return true;
}

function fail(text) {
  document.getElementById("editor").hidden = true;
  document.body.append(el("section", { className: "setup" }, el("h1", { textContent: name || "Lomem Markdown" }), el("p", { textContent: text })));
  return false;
}

/** The page without a file: what this extension needs from Chrome and from the computer, each with the button that gives it. */
async function setup() {
  document.title = "Lomem Markdown";
  document.getElementById("editor").hidden = true;
  const rows = [el("p"), el("p"), el("p")], [files, editing, web] = rows;
  document.body.append(el("section", { className: "setup" }, el("img", { src: "icon/icon-128.png", alt: "", width: 64 }), el("h1", { textContent: "Lomem Markdown" }), ...rows));
  const line = (p, on, text, ...more) => { p.className = on ? "on" : ""; p.replaceChildren(el("span", {}, text), ...more); };
  if (await chrome.extension.isAllowedFileSchemeAccess()) line(files, true, "Files on this computer");
  else line(files, false, "Files on this computer: turn on Allow access to file URLs", button("Open the settings", () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })));
  const hello = !native || await new Promise((done) => {
    const p = chrome.runtime.connectNative(HOST);
    p.onMessage.addListener((m) => { done(m); p.disconnect(); });
    p.onDisconnect.addListener(() => { void chrome.runtime.lastError; done(null); });
    p.postMessage({ type: "hello" });
  });
  line(editing, Boolean(hello), hello ? (native ? "Editing and saving" : "Editing and saving: press the pencil on a page") : "Editing and saving: run install.sh of the markdown-editor tool, then reload this page");
  const origins = { origins: ["http://*/*", "https://*/*"] };
  const websites = async () => {
    if (await chrome.permissions.contains(origins)) line(web, true, "Markdown files on websites");
    else line(web, false, "Markdown files on websites", button("Allow", () => chrome.permissions.request(origins).then(websites)));
  };
  await websites();
}

boot();
