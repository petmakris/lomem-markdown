import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { findBrowser } from "../src/pdf.js";

const command = fileURLToPath(new URL("../bin/@markdown-pdf", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "markdown-pdf-test-"));
const env = { ...process.env, XDG_STATE_HOME: dir }, isPdf = (p) => readFileSync(p).subarray(0, 5).toString() === "%PDF-";
describe("@markdown-pdf", { skip: !findBrowser() && "no browser" }, () => {
  it("writes the PDF beside each file", () => {
    for (const n of ["a b.md", "c.markdown"]) writeFileSync(join(dir, n), "# One\n\n$x^2$\n");
    const out = execFileSync(command, ["a b.md", "c.markdown"], { cwd: dir, env, encoding: "utf8" });
    assert.ok(isPdf(join(dir, "a b.pdf")) && isPdf(join(dir, "c.pdf")));
    assert.equal(out.trim().split("\n").length, 2);
  });
  it("reads a pipe", () => { execFileSync(command, ["-", "-o", "p.pdf"], { cwd: dir, env, input: "# P\n" }); assert.ok(isPdf(join(dir, "p.pdf"))); });
  it("says what is wrong, and makes the others", () => {
    writeFileSync(join(dir, "d.md"), "d\n");
    const r = spawnSync(command, ["none.md", "d.md"], { cwd: dir, env, encoding: "utf8" });
    assert.equal(r.status, 1); assert.match(r.stderr, /none\.md: no such file/); assert.ok(isPdf(join(dir, "d.pdf")));
    assert.equal(spawnSync(command, ["-"], { cwd: dir, env, input: "x" }).status, 1);
    assert.ok(!existsSync(join(dir, "none.pdf")));
  });
});
