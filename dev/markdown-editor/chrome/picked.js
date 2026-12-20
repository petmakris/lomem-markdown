// Saving without the native host, for the extension of the Chrome Web Store: Chrome's own file access. A person chooses the
// file once, Chrome asks whether the page may change it, and the choice is kept for the next time the file is opened.
// It answers the same messages as host.js, so viewer.js does not know which of the two it has.
import { bytesOf, readBytes } from "./bytes.js";

const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The chosen files, by path. */
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open("files", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("files");
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const inDb = async (mode, run) => { const s = (await db()).transaction("files", mode).objectStore("files"), r = run(s); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const MAY = { mode: "readwrite" };

/** The file of a path that Chrome already lets this page change, or null. Asks nothing. */
export async function alreadyMine(path) {
  const h = await inDb("readonly", (s) => s.get(path)).catch(() => null);
  return h && (await h.queryPermission(MAY)) === "granted" ? h : null;
}

/** Asks for the file, from a click. Returns null when the person gives up, and "other" for a file that is not this one. */
export async function choose(path, text) {
  const name = path.split("/").pop();
  let h = await inDb("readonly", (s) => s.get(path)).catch(() => null);
  if (!h) {
    try { [h] = await showOpenFilePicker({ id: "markdown", types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }] }); }
    catch { return null; }
    if (h.name !== name || readBytes(await (await h.getFile()).arrayBuffer()).text !== text) return "other";
  }
  if ((await h.requestPermission(MAY)) !== "granted") return null;
  await inDb("readwrite", (s) => s.put(h, path));
  return h;
}

/** The two ends viewer.js knows from the native host, for a chosen file. `tell` gets the messages. */
export async function serveFile(handle, tell) {
  const disk = async () => {
    try { const bytes = await (await handle.getFile()).arrayBuffer(); return { hash: await sha(bytes), ...readBytes(bytes) }; }
    catch (e) { if (e.name === "NotFoundError") return null; throw e; }
  };
  let last;
  const look = async () => {
    const d = await disk().catch(() => undefined);
    if (d === undefined || (d?.hash ?? "gone") === last) return;
    last = d?.hash ?? "gone";
    tell(d ? { type: "changed", text: d.text, hash: d.hash, readOnly: !d.valid } : { type: "gone" });
  };
  async function save(m) {
    const d = await disk();
    if (!d) return tell({ type: "refused", id: m.id, reason: "gone" });
    if (d.hash !== m.baseHash) return tell({ type: "refused", id: m.id, reason: "changed", hash: d.hash, text: d.text });
    if (!d.valid) return tell({ type: "refused", id: m.id, reason: "not utf-8" });
    const bytes = bytesOf(d, m.text);
    last = await sha(bytes); // before the write, whose own event comes back here
    // Chrome writes a file beside it and puts it in place on close.
    const w = await handle.createWritable();
    await w.write(bytes); await w.close();
    tell({ type: "saved", id: m.id, hash: last });
  }
  const d = await disk();
  if (!d) return null;
  last = d.hash;
  // Chrome 133 tells of a change. Before that, a look when the window comes to the front finds it.
  if (globalThis.FileSystemObserver) new FileSystemObserver(look).observe(handle).catch(() => {});
  addEventListener("focus", look);
  let queue = Promise.resolve();
  return { opened: d, port: { postMessage: (m) => { if (m.type === "save") queue = queue.then(() => save(m)).catch((e) => tell({ type: "error", id: m.id, reason: String(e.message ?? e) })); } } };
}
