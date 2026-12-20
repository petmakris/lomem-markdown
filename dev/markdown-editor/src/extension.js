import * as vscode from "vscode";
import { basename } from "node:path";
import { keepLook } from "./kept-look.js";
import { findBrowser, toPdf } from "./pdf.js";
import { MARKDOWN, minimalChange, readLink } from "./text.js";

const VIEW = "markdownEditor.live";
/** Every open editor, to find the one in front and the line it shows. */
const open = new Set();
/** Holds the width set with the handle. It lasts until a double click on the handle or a change of the setting. */
let memory;
/** Gives the look to the command `@markdown-pdf`. Not from a test, whose look is not the person's. */
let tellLook = () => {};
async function setWidth(width) {
  await memory.update("width", width ?? undefined);
  for (const e of open) e.web.postMessage({ type: "look", look: look() });
  tellLook();
}

export function activate(context) {
  memory = context.globalState;
  if (context.extensionMode === vscode.ExtensionMode.Production) tellLook = () => keepLook(look()).catch(() => {});
  tellLook();
  // VS Code hides its own preview's buttons and menu entries while this is set.
  vscode.commands.executeCommand("setContext", "hasCustomMarkdownPreview", true);
  context.subscriptions.push(
    register({ resolveCustomTextEditor: (doc, panel) => show(context, doc, panel) }),
    vscode.commands.registerCommand("markdownEditor.toggle", () => swap(vscode.ViewColumn.Active)),
    vscode.commands.registerCommand("markdownEditor.beside", () => swap(vscode.ViewColumn.Beside)),
    vscode.commands.registerCommand("markdownEditor.pdf", (_from, out) => savePdf(context, out)),
    vscode.commands.registerCommand("markdownEditor.handled", () => {}),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("markdownEditor.width")) setWidth(null); else if (LOOK.some((k) => e.affectsConfiguration(k))) tellLook(); }),
    // The page has no keys for these: VS Code has them, so they follow a person's own shortcuts.
    ...["find", "replace", "findNext", "findPrevious"].map((name) => vscode.commands.registerCommand(`markdownEditor.${name}`, () => [...open].find((e) => e.panel.active)?.web.postMessage({ type: "find", name }))),
    ...["undo", "redo", "save"].map((name) => vscode.commands.registerCommand(`markdownEditor.${name}`, () => after(name))),
  );
  return { open, findBrowser }; // read by the test
}

/** With the trial API `customTextEditorNavigation` VS Code sends this editor the line of a search result and shows the
 *  outline and the cursor's line. It is allowed per extension in argv.json (install.sh); without it the editor works
 *  and a file opens at its top. */
function register(provider) {
  const add = (p) => vscode.window.registerCustomEditorProvider(VIEW, p, { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: true });
  const resolveCustomTextEditorNavigation = (_doc, panel) => [...open].find((e) => e.panel === panel).navigation;
  try { return add({ ...provider, resolveCustomTextEditorNavigation }); } catch { return add(provider); }
}

export function deactivate() {
  return vscode.commands.executeCommand("setContext", "hasCustomMarkdownPreview", undefined);
}

/** Runs VS Code's own undo, redo or save once the last typed letters are in the file. */
async function after(name) {
  await [...open].find((e) => e.panel.active)?.flush();
  return vscode.commands.executeCommand(name === "save" ? "workbench.action.files.save" : name);
}

/** Saves the document in front as a PDF that looks as it does here. `out` is given by the test; a person picks the place. */
async function savePdf(context, out) {
  const live = [...open].find((e) => e.panel.active);
  await live?.flush();
  const doc = live?.doc ?? vscode.window.activeTextEditor?.document;
  if (doc?.languageId !== "markdown") return;
  const file = vscode.Uri.file(doc.uri.fsPath), dir = vscode.Uri.joinPath(file, ".."), name = basename(file.fsPath).replace(MARKDOWN, "");
  const to = out instanceof vscode.Uri ? out : await vscode.window.showSaveDialog({ title: "Save as PDF", defaultUri: vscode.Uri.joinPath(dir, `${name}.pdf`), filters: { PDF: ["pdf"] } });
  if (!to) return;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Saving ${basename(to.fsPath)}` }, () =>
      toPdf({ text: doc.getText().replace(/\r\n/g, "\n"), dir: dir.fsPath, name, out: to.fsPath, print: vscode.Uri.joinPath(context.extensionUri, "dist", "print").fsPath, look: look() }));
  } catch (e) { vscode.window.showErrorMessage(e.message); if (out) throw e; return; }
  if (out) return;
  const pick = await vscode.window.showInformationMessage(`Saved ${basename(to.fsPath)}`, "Open", "Show in Folder");
  if (pick === "Open") vscode.env.openExternal(to);
  else if (pick) vscode.commands.executeCommand("revealFileInOS", to);
}

/** Opens the file in the other editor at the same line: in this tab, or beside it. */
async function swap(column) {
  const here = column === vscode.ViewColumn.Active;
  const live = [...open].find((e) => e.panel.active);
  if (live) {
    await live.flush();
    const at = new vscode.Position(Math.max(0, live.line - 1), 0), range = new vscode.Range(at, at);
    if (!here) return vscode.commands.executeCommand("vscode.openWith", live.doc.uri, "default", { viewColumn: column, selection: range });
    // Closing the tab instead would throw unsaved text away.
    await vscode.commands.executeCommand("reopenActiveEditorWith", "default");
    const text = vscode.window.activeTextEditor;
    if (text?.document.uri.toString() !== live.doc.uri.toString()) return;
    text.selection = new vscode.Selection(at, at);
    text.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    return;
  }
  const text = vscode.window.activeTextEditor;
  if (text?.document.languageId !== "markdown") return;
  const key = text.document.uri.toString(), line = text.selection.active.line + 1;
  startLine.set(key, line);
  if (here) await vscode.commands.executeCommand("reopenActiveEditorWith", VIEW);
  else await vscode.commands.executeCommand("vscode.openWith", text.document.uri, VIEW, column);
  // An editor that was open already does not start again: it is told the line.
  const there = [...open].find((e) => e.panel.active && e.doc.uri.toString() === key);
  if (there?.started && startLine.delete(key)) there.web.postMessage({ type: "line", line });
}
/** The line an editor that is about to open starts on. */
const startLine = new Map();

const LOOK = ["markdownEditor", "markdown.preview", "editor.fontFamily"];
function look() {
  const c = vscode.workspace.getConfiguration(undefined, null);
  return {
    width: memory.get("width") ?? c.get("markdownEditor.width"),
    font: c.get("markdown.preview.fontFamily"),
    size: c.get("markdownEditor.fontSize"),
    mono: c.get("editor.fontFamily"),
  };
}

function show(context, doc, panel) {
  const web = panel.webview;
  const dir = vscode.Uri.joinPath(doc.uri, "..");
  const page = vscode.Uri.joinPath(context.extensionUri, "dist", "page");
  web.options = { enableScripts: true, localResourceRoots: [page, dir, ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri)] };

  const lf = () => doc.getText().replace(/\r\n/g, "\n");
  /** The text the page holds, as far as this side knows. */
  let shown = lf();
  /** Edits run one after another, each on the text the one before it left. */
  let queue = Promise.resolve();
  let flushed = null;
  const key = doc.uri.toString();
  const selected = new vscode.EventEmitter();
  let begun;
  const ready = new Promise((r) => { begun = r; });
  const asked = new Map();
  const ask = async (type) => { await ready; const id = Math.random(); return new Promise((r) => { asked.set(id, r); web.postMessage({ type, id }); }); };
  const place = (p) => ({ line: p.line, ch: p.character });
  const me = { doc, panel, line: startLine.get(key) ?? 1, web, started: false, flush, navigation: {
    selection: undefined,
    onDidChangeSelection: selected.event,
    async revealRange(range, o, token) {
      await ready;
      if (token.isCancellationRequested) return;
      const s = o.selection;
      web.postMessage({ type: "reveal", from: place(range.start), selection: s && { anchor: place(s.anchor), head: place(s.active) }, focus: !o.preserveFocus });
    },
    captureViewState: () => ask("capture"),
    async restoreViewState(state, token) { await ready; if (!token.isCancellationRequested) web.postMessage({ type: "restore", state }); },
    dispose: () => selected.dispose(),
  } };
  open.add(me);

  const write = (text) => {
    queue = queue.then(async () => {
      shown = text;
      const crlf = doc.eol === vscode.EndOfLine.CRLF;
      const change = minimalChange(doc.getText(), crlf ? text.replace(/\n/g, "\r\n") : text);
      if (!change) return;
      const edit = new vscode.WorkspaceEdit();
      edit.replace(doc.uri, new vscode.Range(doc.positionAt(change.from), doc.positionAt(change.to)), change.insert);
      if (!(await vscode.workspace.applyEdit(edit))) send();
    }, () => {});
    return queue;
  };
  const send = () => { shown = lf(); web.postMessage({ type: "text", text: shown }); };

  /** Takes over what was typed in the last moments, which the page has not sent yet. */
  function flush() {
    if (flushed) return flushed.promise;
    flushed = {};
    flushed.promise = new Promise((done) => { flushed.done = done; setTimeout(done, 500); }).then(() => { flushed = null; return queue; });
    web.postMessage({ type: "flush" });
    return flushed.promise;
  }

  const subs = [
    web.onDidReceiveMessage(async (m) => {
      if (m.type === "ready") {
        me.line = startLine.get(key) ?? me.line;
        startLine.delete(key);
        me.started = true;
        begun();
        web.postMessage({ type: "start", text: (shown = lf()), line: me.line, look: look(), readOnly: vscode.workspace.fs.isWritableFileSystem(doc.uri.scheme) === false });
      } else if (m.type === "edit") write(m.text);
      else if (m.type === "flushed") { if (m.text !== null) write(m.text); flushed?.done(); }
      else if (m.type === "selection") {
        me.line = m.head.line + 1;
        me.navigation.selection = new vscode.Selection(m.anchor.line, m.anchor.ch, m.head.line, m.head.ch);
        selected.fire(me.navigation.selection);
      } else if (m.type === "captured") { asked.get(m.id)?.(m.state); asked.delete(m.id); }
      else if (m.type === "focus") vscode.commands.executeCommand("setContext", "markdownEditor.focus", m.on);
      else if (m.type === "width") setWidth(m.width);
      else if (m.type === "open") openLink(m.href, dir);
    }),
    vscode.workspace.onDidChangeTextDocument((e) => { if (e.document === doc && e.contentChanges.length && lf() !== shown) send(); }),
    vscode.workspace.onWillSaveTextDocument((e) => { if (e.document === doc && panel.visible) e.waitUntil(flush()); }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (LOOK.some((k) => e.affectsConfiguration(k))) web.postMessage({ type: "look", look: look() });
    }),
  ];
  panel.onDidDispose(() => {
    open.delete(me);
    subs.forEach((s) => s.dispose());
    vscode.commands.executeCommand("setContext", "markdownEditor.focus", false);
  });

  // The test asks the page questions written as code, which the page refuses anywhere else.
  const probe = context.extensionMode === vscode.ExtensionMode.Test ? " 'unsafe-eval'" : "";
  const at = (name) => web.asWebviewUri(vscode.Uri.joinPath(page, name));
  web.html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${web.cspSource}${probe}; style-src ${web.cspSource} 'unsafe-inline'; font-src ${web.cspSource}; img-src ${web.cspSource} https: data:">
<base href="${web.asWebviewUri(dir)}/">
<link rel="stylesheet" href="${at("page.css")}"></head>
<body><main id="editor"></main><script type="module" src="${at("page.js")}"></script></body></html>`;
}

async function openLink(href, dir) {
  const l = readLink(href);
  if (l.kind === "web") return vscode.env.openExternal(vscode.Uri.parse(href));
  if (l.kind !== "file") return;
  const root = vscode.workspace.getWorkspaceFolder(dir)?.uri ?? dir;
  const uri = l.path.startsWith("/") ? await firstThere([vscode.Uri.joinPath(root, l.path), dir.with({ path: l.path })]) : vscode.Uri.joinPath(dir, l.path);
  if (l.line && MARKDOWN.test(uri.path)) startLine.set(uri.toString(), l.line);
  const at = l.line && new vscode.Position(l.line - 1, 0);
  try { await vscode.commands.executeCommand("vscode.open", uri, at ? { selection: new vscode.Range(at, at) } : undefined); }
  catch { vscode.window.showWarningMessage(`${l.path} is not there.`); }
}

async function firstThere(uris) {
  for (const u of uris) try { await vscode.workspace.fs.stat(u); return u; } catch { /* the next one */ }
  return uris[0];
}
