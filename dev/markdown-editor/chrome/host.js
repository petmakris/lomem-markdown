// The native messaging host of the Chrome extension. Chrome starts it when a page connects and closes its input when the
// page goes away, which ends it. It serves one Markdown file, the one the page asked for first: reads it, writes it, and
// tells the page when it changes on disk. Messages are JSON with a 4-byte length in front (Chrome's native messaging).
import { createHash, randomBytes } from "node:crypto";
import { watch } from "node:fs";
import { chmod, lstat, open, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
import { lastLook } from "../src/kept-look.js";
import { MARKDOWN } from "../src/text.js";
import { bytesOf, readBytes } from "./bytes.js";

export const VERSION = "1";
/** Chrome refuses a message from the host that is longer than 1 MB. */
const REPLY_LIMIT = 900_000;
/** A larger file is not edited here. */
const FILE_LIMIT = 8_000_000;

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The path the page may open: absolute, plain, Markdown. Returns the reason it is not, or null. */
export function refusal(path) {
  if (typeof path !== "string" || !path) return "no path";
  if (path.includes("\0")) return "not a path";
  if (!isAbsolute(path) || path.split("/").includes("..") || normalize(path) !== path) return "the path must be absolute and plain";
  if (!MARKDOWN.test(path)) return "only Markdown files (.md, .markdown)";
  return null;
}

export function serve(input, output) {
  let path = null, real = null, closed = false, lastSent = null, stopWatching = () => {};
  const send = (m) => {
    const body = Buffer.from(JSON.stringify(m)), head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    if (!closed) output.write(Buffer.concat([head, body]));
  };
  const fits = (m) => Buffer.byteLength(JSON.stringify(m)) <= REPLY_LIMIT;

  /** The file on disk, or null when it is gone. */
  async function disk() {
    try {
      const bytes = await readFile(real);
      return { bytes, hash: sha(bytes), ...readBytes(bytes) };
    } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  }
  const state = (d) => ({ text: d.text, hash: d.hash });

  async function open_(m) {
    if (path) return send({ type: "error", reason: "a page opens one file" });
    const why = refusal(m.path);
    if (why) return send({ type: "error", reason: why });
    try {
      real = await realpath(m.path);
      if (!MARKDOWN.test(real)) return send({ type: "error", reason: "the file is not a Markdown file" });
      const s = await stat(real);
      if (!s.isFile()) return send({ type: "error", reason: "not a file" });
      if (s.size > FILE_LIMIT) return send({ type: "error", reason: "too large" });
    } catch (e) { return send({ type: "error", reason: e.code === "ENOENT" ? "not found" : e.message }); }
    path = m.path;
    const d = await disk();
    if (!d) return send({ type: "error", reason: "not found" });
    const reply = { type: "opened", ...state(d), readOnly: !d.valid, look: await lastLook() };
    if (!fits(reply)) { path = null; return send({ type: "error", reason: "too large" }); }
    lastSent = d.hash;
    send(reply);
    watchFile();
  }

  function watchFile() {
    let timer = null;
    const check = async () => {
      timer = null;
      let d;
      try { d = await disk(); } catch { return; }
      if (!d) { if (lastSent !== "gone") { lastSent = "gone"; send({ type: "gone" }); } return; }
      if (d.hash === lastSent) return;
      lastSent = d.hash;
      const m = { type: "changed", ...state(d), readOnly: !d.valid };
      send(fits(m) ? m : { type: "changed", hash: d.hash, large: true });
    };
    // The folder is watched, because most editors save by writing a new file and renaming it over the old one.
    try {
      const w = watch(dirname(real), { persistent: false }, (_e, name) => {
        if (name && name !== basename(real)) return;
        clearTimeout(timer);
        timer = setTimeout(check, 40); // one change arrives as several events
      });
      w.on("error", () => send({ type: "watch-failed" }));
      // The system begins to watch a moment after it is asked. This one look finds what changed before that.
      timer = setTimeout(check, 400);
      stopWatching = () => { clearTimeout(timer); w.close(); };
    } catch { send({ type: "watch-failed" }); }
  }

  async function save(m) {
    const fail = (reason, extra) => send({ type: "refused", id: m.id, reason, ...extra });
    if (!path) return send({ type: "error", id: m.id, reason: "no file is open" });
    if (typeof m.text !== "string" || typeof m.baseHash !== "string") return send({ type: "error", id: m.id, reason: "bad request" });
    const d = await disk();
    if (!d) return fail("gone");
    if (d.hash !== m.baseHash) {
      const extra = { hash: d.hash, ...(fits({ text: d.text }) ? { text: d.text } : { large: true }) };
      return fail("changed", extra);
    }
    if (!d.valid) return fail("not utf-8");
    const bytes = bytesOf(d, m.text);
    // A temporary file beside it, then a rename: a crash leaves the old file or the new one, never half.
    const tmp = join(dirname(real), `.${basename(real)}.${randomBytes(4).toString("hex")}.tmp`);
    try {
      const mode = (await lstat(real)).mode & 0o7777;
      const f = await open(tmp, "wx", mode);
      try { await f.writeFile(bytes); await f.sync(); } finally { await f.close(); }
      await chmod(tmp, mode);
      await rename(tmp, real);
    } catch (e) { await rm(tmp, { force: true }); return send({ type: "error", id: m.id, reason: e.message }); }
    lastSent = sha(bytes);
    send({ type: "saved", id: m.id, hash: lastSent });
  }

  const handlers = {
    hello: () => send({ type: "hello", version: VERSION }),
    open: open_,
    save,
  };
  let queue = Promise.resolve();
  const handle = (m) => {
    // One request at a time, in the order they came.
    queue = queue.then(() => handlers[m?.type]?.(m)).catch((e) => send({ type: "error", id: m?.id, reason: String(e.message ?? e) }));
  };

  let buf = Buffer.alloc(0);
  input.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0);
      let m = null;
      try { m = JSON.parse(buf.subarray(4, 4 + n).toString("utf8")); } catch { /* ignored */ }
      buf = buf.subarray(4 + n);
      handle(m);
    }
  });
  const end = () => { closed = true; stopWatching(); };
  input.on("end", end);
  input.on("close", end);
  return end;
}
