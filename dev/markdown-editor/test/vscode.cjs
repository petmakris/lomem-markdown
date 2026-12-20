const vscode = require("vscode");
const fs = require("node:fs");
const path = require("node:path");

let last = "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const v = await fn(); if (v) return v; }
  throw new Error(`waited for: ${what} ${last}`);
}

exports.run = async () => {
  const dir = process.env.MDE_DIR, ws = path.join(dir, "ws"), out = [];
  fs.mkdirSync(ws, { recursive: true });
  const file = (name, text) => { const p = path.join(ws, name); fs.writeFileSync(p, text); return vscode.Uri.file(p); };
  const read = (u) => fs.readFileSync(u.fsPath, "utf8");
  const ext = vscode.extensions.getExtension(process.env.MDE_ID);
  const { open } = await ext.activate();
  const live = (uri) => until(`the editor of ${path.basename(uri.fsPath)}`, () => [...open].find((e) => e.doc.uri.toString() === uri.toString()));
  let id = 0;
  /** Runs an expression in the editor's page and gives its value. */
  const inPage = (e, code) => new Promise((done, fail) => {
    const n = ++id;
    const s = e.web.onDidReceiveMessage((m) => { if (m.type === "tested" && m.id === n) { s.dispose(); last = JSON.stringify(m.value)?.slice(0, 120); done(m.value); } });
    setTimeout(() => { s.dispose(); fail(new Error(`no answer to ${code}`)); }, 4000);
    e.web.postMessage({ type: "test", id: n, code });
  });
  const ready = (e) => until("the page", () => inPage(e, "!!editor").catch(() => false));
  const check = async (name, fn) => {
    try { const r = await fn(); if (r !== true) throw new Error(JSON.stringify(r)); out.push(`ok   ${name}`); }
    catch (e) { out.push(`FAIL ${name}: ${e.message}`); }
  };
  const type = (e, text) => inPage(e, `(editor.editorView.dispatch(editor.editorView.state.replaceSelection(${JSON.stringify(text)})), true)`);
  const line = (e, n) => inPage(e, `(editor.scrollToLine(${n}), true)`);

  const doc = "# Harbour\r\n\r\nfirst line\r\nsecond line\r\n\r\n* one\r\n- two\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n";
  const a = file("a.md", doc);
  let e;
  await check("a Markdown file opens in this editor", async () => {
    await vscode.commands.executeCommand("vscode.open", a); e = await live(a); await ready(e);
    return vscode.window.tabGroups.activeTabGroup.activeTab.input.viewType === "markdownEditor.live";
  });
  await check("the document is drawn", () => inPage(e, "!!document.querySelector('.cm-lp-table table') && !!document.querySelector('.cm-lp-h1')"));
  await check("opening and saving leave the bytes as they are", async () => { await e.doc.save(); return read(a) === doc && !e.doc.isDirty; });
  await check("a save right after typing holds the last letters, and only they change", async () => {
    await line(e, 3); await type(e, "NEW"); await vscode.commands.executeCommand("markdownEditor.save");
    return read(a) === doc.replace("first", "NEWfirst") || read(a);
  });
  await check("undo in VS Code reaches the page", async () => {
    await type(e, "x"); await vscode.commands.executeCommand("markdownEditor.undo"); await vscode.commands.executeCommand("markdownEditor.undo");
    return until("the old text", async () => (await inPage(e, "editor.getText()")) === doc.replace(/\r\n/g, "\n"));
  });
  await check("a change on disk reaches the page", async () => {
    await e.doc.save(); fs.writeFileSync(a.fsPath, doc.replace("two", "three"));
    return until("the new text", async () => (await inPage(e, "editor.getText()")).includes("- three"));
  });
  await check("fast typing loses nothing", async () => {
    await line(e, 1);
    for (const c of "quick brown fox ") await type(e, c);
    await e.flush(); await e.doc.save();
    return read(a).startsWith("quick brown fox # Harbour\r\n") || read(a).slice(0, 40);
  });
  await check("letters typed while the host sends its text are kept", async () => {
    const was = await inPage(e, "editor.getText()");
    const both = await inPage(e, `(() => { const was = editor.getText(), v = editor.editorView; v.dispatch({ changes: { from: 2, insert: "TYPED" } });
      dispatchEvent(new MessageEvent("message", { data: { type: "text", text: was.replace("second", "HOST second") } })); return editor.getText(); })()`);
    if (both !== was.replace("second", "HOST second").replace(/^../, "$&TYPED")) return both;
    await until("both in the document", () => e.doc.getText().includes("HOST second") && e.doc.getText().includes("TYPED"));
    await inPage(e, `(() => { const v = editor.editorView; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: ${JSON.stringify(was)} } }); return true; })()`);
    await e.flush(); await e.doc.save(); return true;
  });
  await check("the switch opens the text editor on the same line, and back", async () => {
    await line(e, 6); await until("line 6", () => e.line === 6);
    await vscode.commands.executeCommand("markdownEditor.toggle");
    const t = await until("the text editor", () => vscode.window.activeTextEditor);
    if (t.selection.active.line !== 5) return `text editor on ${t.selection.active.line + 1}`;
    const p = new vscode.Position(3, 0); t.selection = new vscode.Selection(p, p);
    await vscode.commands.executeCommand("markdownEditor.toggle");
    const b = await until("the editor in front", () => [...open].find((x) => x.panel.active && x.doc.uri.toString() === a.toString())); await ready(b); e = b;
    const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input?.uri?.toString() === a.toString()).length; if (tabs !== 1) return `${tabs} tabs`;
    return until("line 4", async () => (await inPage(b, "editor.editorView.state.doc.lineAt(editor.editorView.state.selection.main.head).number")) === 4);
  });
  await check("the switch keeps unsaved text", async () => {
    await type(e, "unsaved "); await vscode.commands.executeCommand("markdownEditor.toggle");
    const t = await until("the text editor", () => vscode.window.activeTextEditor);
    const got = { text: t.document.getText().includes("unsaved "), dirty: t.document.isDirty, disk: read(a).includes("unsaved ") };
    await t.document.save(); return (got.text && got.dirty && !got.disk) || got;
  });
  await check("unsaved text is kept on the way back too", async () => {
    await vscode.commands.executeCommand("vscode.openWith", a, "default");
    const t = await until("the text editor", () => vscode.window.activeTextEditor);
    await t.edit((b) => b.insert(new vscode.Position(0, 0), "again "));
    await vscode.commands.executeCommand("markdownEditor.toggle");
    const b = await until("the editor in front", () => [...open].find((x) => x.panel.active)); await ready(b);
    const ok = b.doc.isDirty && (await inPage(b, "editor.getText()")).startsWith("again ") && !read(a).startsWith("again ");
    await b.doc.save(); return ok && read(a).startsWith("again ");
  });
  if (process.env.MDE_JUMPS) {
  const where = (x) => inPage(x, "(() => { const s = editor.editorView.state.selection.main, l = editor.editorView.state.doc.lineAt(s.head), c = editor.editorView.coordsAtPos(s.head); return { line: l.number, from: s.from - l.from, to: s.to - l.from, seen: !!c && c.top > 0 && c.bottom < innerHeight }; })()");
  const long = file("long.md", Array.from({ length: 400 }, (_, i) => (i % 20 ? `word ${i + 1} here\n` : `\n## Part ${i + 1}\n`)).join("\n"));
  const lines = read(long).split("\n"), target = lines.findIndex((l) => l === "word 303 here");
  const jump = new vscode.Range(target, 5, target, 8);
  await check("a file that is closed opens at the line of a search result", async () => {
    await vscode.commands.executeCommand("vscode.open", long, { selection: jump }); const w = await live(long); await ready(w);
    return until("the line", async () => { const p = await where(w); return p.line === target + 1 && p.from === 5 && p.to === 8 && p.seen; });
  });
  await check("a file that is open goes to the line", async () => {
    await vscode.commands.executeCommand("vscode.open", long, { selection: new vscode.Range(20, 0, 20, 0) }); const w = await live(long);
    return until("line 21", async () => { const p = await where(w); return p.line === 21 && p.seen; });
  });
  await check("a view is kept and given back", async () => {
    const n = (await live(long)).navigation, w = await live(long), none = new vscode.CancellationTokenSource().token;
    const s = await n.captureViewState(); await n.revealRange(jump, { preserveFocus: true }, none);
    await until(`the scroll from ${JSON.stringify(s)}`, async () => (await inPage(w, "[scrollY, document.documentElement.scrollHeight, innerHeight]"))[0] > s.y + 500); await n.restoreViewState(s, none);
    return until("the view", async () => (await inPage(w, "scrollY")) === s.y && (await where(w)).line === 21);
  });
  }
  const own = file("t.md", "# T\n\n- **Ships:** one two (since 23 Oct),\n  three [four](https://example.com/long), five,\n  six.\n- Peers:\n\n  | captain | trips |\n  |---|---|\n  | Northbank | 50 |\n\nend\n"), before = read(own);
  await check("the cursor moves no text", async () => {
    await vscode.commands.executeCommand("vscode.open", own); const w = await live(own); await ready(w);
    return inPage(w, `(() => {
      const v = editor.editorView, spots = () => { const out = [], t = document.createTreeWalker(v.contentDOM, 4); for (let n; (n = t.nextNode()); ) { if (n.parentElement.closest('.cm-lp-hang, .cm-lp-tools')) continue; const r = document.createRange(); r.selectNodeContents(n); out.push([n.data, ...[...r.getClientRects()].map((b) => [b.left, b.top, b.width].map((x) => +x.toFixed(2)))].join()); } return out.join('|'); };
      v.focus(); v.dispatch({ selection: { anchor: 0 } }); const still = spots(), doc = editor.getText(), bad = []; // a rounding difference is not a move
      for (let i = 0; i < doc.indexOf('|'); i++) { if (i > doc.indexOf('](') && i <= doc.indexOf('long')+4) continue; v.dispatch({ selection: { anchor: i } }); const now = spots(); if (now !== still) { const a = still.split('|'), b = now.split('|'), near = (x, y) => { const p = x.split(','), q = (y ?? '').split(','); return p.length === q.length && p.every((v, k) => v === q[k] || Math.abs(v - q[k]) < 0.1); }, d = b.findIndex((x, j) => !near(x, a[j])); if (d >= 0 || a.length !== b.length) bad.push([i, a[d], b[d]]); } }
      return bad.length ? bad.slice(0, 3) : true; })()`);
  });
  await check("a table in a list is drawn, and a cell is edited, saved and undone", async () => {
    const w = await live(own);
    const typed = await inPage(w, `(() => { const c = document.querySelector('.cm-lp-table-in td'); if (!c) return 'no table'; const b = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: b.right - 4, clientY: b.top + 12 })); document.execCommand('insertText', false, ' two'); return document.activeElement === c; })()`);
    if (typed !== true) return typed;
    await vscode.commands.executeCommand("markdownEditor.save");
    if (read(own) !== before.replace("Northbank |", "Northbank two |")) return read(own);
    await vscode.commands.executeCommand("markdownEditor.undo");
    return until("the old cell", async () => (await inPage(w, "editor.getText()")) === before && (await inPage(w, "document.querySelector('td').textContent")) === "Northbank");
  });
  await check("the handle changes the width in every editor, and a double click resets it", async () => {
    const w = await live(own), other = [...open].find((x) => x !== w), wide = (x) => inPage(x, "document.documentElement.style.getPropertyValue('--page-width')");
    const first = await wide(w);
    await inPage(w, `(() => { const g = document.getElementById('width-handle'), p = (t, x) => g.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, clientX: x, clientY: 200 })); p('pointerdown', 500); p('pointermove', 470); p('pointerup', 470); return true; })()`);
    const set = await wide(w);
    if (!(parseInt(set) < parseInt(first))) return [first, set];
    if (other) await until("the width in the other editor", async () => (await wide(other)) === set);
    await inPage(w, "document.getElementById('width-handle').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))");
    return until("the first width", async () => (await wide(w)) === first);
  });
  await check("the search box moves no text, counts the matches and finds one in a table", async () => {
    const w = await live(own), top = "document.querySelector('.cm-lp-h1').getBoundingClientRect().top";
    await inPage(w, "(() => { const v = editor.editorView; v.focus(); v.dispatch({ selection: { anchor: 0 } }); return 1; })()");
    const was = await inPage(w, top);
    await vscode.commands.executeCommand("markdownEditor.find"); await until("the box", () => inPage(w, "!!document.querySelector('.find')"));
    const moved = (await inPage(w, top)) - was;
    const r = await inPage(w, `(() => { const v = editor.editorView, i = document.querySelector('.find input'); i.value = 'NORTHBANK'; i.dispatchEvent(new Event('input')); return [document.querySelector('.find output').textContent, v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)].join(); })()`);
    await vscode.commands.executeCommand("markdownEditor.replace"); await until("the second field", () => inPage(w, "!document.querySelectorAll('.find-row')[1].hidden"));
    await inPage(w, "(() => { const i = document.querySelector('.find input'); i.value = 'e'; i.dispatchEvent(new Event('input')); return 1; })()");
    const first = await inPage(w, "document.querySelector('.find output').textContent");
    await vscode.commands.executeCommand("markdownEditor.findNext"); await until("the next match", async () => (await inPage(w, "document.querySelector('.find output').textContent")) !== first);
    const shut = await inPage(w, "(() => { document.querySelector('.find input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true })); return document.querySelector('.find') === null; })()");
    return (moved === 0 && r === "1 of 1,Northbank" && shut) || [moved, r, shut];
  });
  await check("a document is saved as a PDF, whole", async () => {
    const out2 = vscode.Uri.file(path.join(ws, "own.pdf")), { findBrowser } = ext.exports;
    if (!findBrowser()) return true;
    await vscode.commands.executeCommand("vscode.open", own); await ready(await live(own));
    await vscode.commands.executeCommand("markdownEditor.pdf", undefined, out2);
    const made = fs.readFileSync(out2.fsPath);
    return made.subarray(0, 5).toString() === "%PDF-" && made.length > 5000;
  });
  await check("an image beside the file is loaded", async () => {
    fs.writeFileSync(path.join(ws, "p.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const i = file("i.md", "x\n\n![p](p.png)\n"); await vscode.commands.executeCommand("vscode.open", i); const w = await live(i); await ready(w);
    return until("the image", () => inPage(w, "(document.querySelector('.cm-lp-img')?.naturalWidth ?? 0) === 1"));
  });
  await check("fenced code is coloured", async () => {
    const c = file("c.md", "x\n\n```js\nconst a = 1;\n```\n"); await vscode.commands.executeCommand("vscode.open", c); const w = await live(c); await ready(w);
    return until("colours", () => inPage(w, "[...document.querySelectorAll('.cm-lp-pre span')].some(s => s.textContent === 'const')"));
  });
  await check("a formula, a diagram, footnotes and a fold are drawn and edited", async () => {
    const was = "a $x^2$ b[^n] c\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n<details>\n<summary>More</summary>\n\nInside.\n\n</details>\n\n[^n]: Note.\n";
    const x = file("x.md", was); await vscode.commands.executeCommand("vscode.open", x); const w = await live(x); await ready(w);
    await until("the diagram", () => inPage(w, "!!document.querySelector('.cm-lp-diagram svg')"));
    const r = await inPage(w, `(() => {
      const q = (s) => document.querySelector(s), down = (e) => e.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
      const seen = [!!q('.cm-lp-formula .katex .msupsub'), q('.cm-lp-note')?.dataset.n, q('.cm-lp-note-n')?.dataset.n, q('.cm-content').textContent.includes('Inside')];
      down(q('.cm-lp-turn')); seen.push(q('.cm-content').textContent.includes('Inside'));
      editor.editorView.measure();
      down(q('.cm-lp-formula')); const t = q('.cm-lp-code-field textarea'); seen.push(t?.value);
      for (const v of ['y^3\\\\', 'y^3']) { t.value = v; t.dispatchEvent(new Event('input')); } seen.push(editor.getText().startsWith('a $y^3$ b'), q('.cm-lp-formula .katex').textContent);
      return seen.join(); })()`);
    return r === "true,1,1,false,true,x^2,true,y3" || r;
  });
  await check("a diff of Markdown stays the text diff", async () => {
    const b = file("b.md", "# B\n"); const n = open.size;
    await vscode.commands.executeCommand("vscode.diff", b, a); await until("the diff", () => vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputTextDiff);
    await until("the diff's editor", () => vscode.window.activeTextEditor); return open.size <= n && ![...open].some((x) => x.doc.uri.toString() === b.toString());
  });
  fs.writeFileSync(path.join(dir, "result.txt"), out.join("\n") + "\n");
};
