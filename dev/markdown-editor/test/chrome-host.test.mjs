import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { splice } from "../chrome/bytes.js";

const host = fileURLToPath(new URL("../dist/chrome-host/host.cjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "mde-host-"));

const started = [];
/** The host as Chrome runs it: one process, messages with a 4-byte length in front. */
function start() {
  const p = spawn(process.execPath, [host], { stdio: ["pipe", "pipe", "inherit"] });
  started.push(p);
  const got = [], waiters = [];
  let buf = Buffer.alloc(0);
  p.stdout.on("data", (c) => {
    buf = Buffer.concat([buf, c]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0);
      got.push(JSON.parse(buf.subarray(4, 4 + n).toString()));
      buf = buf.subarray(4 + n);
    }
    while (waiters.length && got.length) waiters.shift()(got.shift());
  });
  return {
    send(m) { const b = Buffer.from(JSON.stringify(m)), h = Buffer.alloc(4); h.writeUInt32LE(b.length); p.stdin.write(Buffer.concat([h, b])); },
    next(ms = 3000) { return new Promise((ok, no) => { const t = setTimeout(() => no(new Error("no message from the host")), ms); const w = (m) => { clearTimeout(t); ok(m); }; got.length ? w(got.shift()) : waiters.push(w); }); },
    exited: new Promise((r) => p.on("exit", r)),
    close() { p.stdin.end(); },
  };
}
const file = (name, content) => { const p = join(dir, name); writeFileSync(p, content); return p; };

describe("the Chrome host", () => {
  afterEach(() => started.splice(0).forEach((p) => p.kill())); // a test that failed leaves its host open
  after(() => rmSync(dir, { recursive: true, force: true }));
  it("splices an edit and keeps every other byte", () => {
    assert.equal(splice("a\r\nb\r\nc\r\n", true, "a\nB\nc\n"), "a\r\nB\r\nc\r\n");
    assert.equal(splice("a\r\nb\nc\r\n", true, "a\nb\nc!\n"), "a\r\nb\nc!\r\n");
    assert.equal(splice("a\nb\n", false, "a\nb\nc\n"), "a\nb\nc\n");
    assert.equal(splice("x\r\n\r\ny", false, "x\n\ny"), "x\r\n\r\ny");
    assert.equal(splice("x\ry\n", false, "x\ry\nz"), "x\ry\nz");
  });

  it("opens one file, and only a plain absolute Markdown path", async () => {
    const h = start();
    for (const path of ["notes.md", "/tmp/../etc/x.md", `${dir}/../x.md`, join(dir, "a.txt"), "", `${dir}//a.md`]) {
      h.send({ type: "open", path });
      assert.equal((await h.next()).type, "error", path);
    }
    h.send({ type: "open", path: join(dir, "missing.md") });
    assert.equal((await h.next()).reason, "not found");
    const p = file("one.md", "# One\n");
    h.send({ type: "open", path: p });
    const m = await h.next();
    assert.equal(m.type, "opened"); assert.equal(m.text, "# One\n");
    h.send({ type: "open", path: file("two.md", "x") });
    assert.equal((await h.next()).reason, "a page opens one file");
    h.close();
    assert.equal(await h.exited, 0);
  });

  it("refuses a link to a file that is not Markdown", async () => {
    symlinkSync("/etc/hosts", join(dir, "link.md"));
    const h = start();
    h.send({ type: "open", path: join(dir, "link.md") });
    assert.match((await h.next()).reason, /not a Markdown/);
    h.close();
  });

  it("writes exactly the edit, atomically, and keeps the mode", async () => {
    const before = Buffer.from("\uFEFF# Title\r\n\r\nSome text\r\nmore\r\n", "utf8");
    const p = file("crlf.md", before);
    chmodSync(p, 0o640);
    const h = start();
    h.send({ type: "open", path: p });
    const o = await h.next();
    assert.equal(o.text, "# Title\n\nSome text\nmore\n");
    h.send({ type: "save", id: 1, text: "# Title\n\nSome words\nmore\n", baseHash: o.hash });
    const s = await h.next();
    assert.equal(s.type, "saved");
    assert.equal(readFileSync(p).toString("utf8"), "\uFEFF# Title\r\n\r\nSome words\r\nmore\r\n");
    assert.equal(statSync(p).mode & 0o777, 0o640);
    assert.deepEqual(readdirSync(dir).filter((n) => n.endsWith(".tmp")), []);
    // Its own write is not reported back as a change.
    h.send({ type: "hello" });
    assert.equal((await h.next()).type, "hello");
    h.close();
  });

  it("refuses a write when the file is not the one the page read", async () => {
    const p = file("stale.md", "one\n");
    const h = start();
    h.send({ type: "open", path: p });
    const o = await h.next();
    writeFileSync(p, "two\n");
    const changed = await h.next();
    assert.equal(changed.type, "changed"); assert.equal(changed.text, "two\n");
    h.send({ type: "save", id: 2, text: "mine\n", baseHash: o.hash });
    const r = await h.next();
    assert.equal(r.type, "refused"); assert.equal(r.reason, "changed"); assert.equal(r.text, "two\n");
    assert.equal(readFileSync(p, "utf8"), "two\n");
    h.close();
  });

  it("tells the page when the file is deleted", async () => {
    const p = file("gone.md", "x\n");
    const h = start();
    h.send({ type: "open", path: p });
    await h.next();
    rmSync(p);
    assert.equal((await h.next()).type, "gone");
    h.close();
  });
});
