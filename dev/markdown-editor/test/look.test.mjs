import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { keepLook, lastLook } from "../src/kept-look.js";
import { LEAST, wholeLook } from "../src/look.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const first = read("../src/look.json"), dir = mkdtempSync(join(tmpdir(), "mde-look-"));
describe("the look", () => {
  after(() => rmSync(dir, { recursive: true, force: true }));
  it("starts in VS Code's settings with the values of look.json", () => {
    const p = read("../package.json").contributes.configuration.properties;
    assert.equal(p["markdownEditor.width"].default, first.width);
    assert.equal(p["markdownEditor.fontSize"].default, first.size);
    assert.equal(p["markdownEditor.width"].minimum, LEAST);
  });
  it("has nothing missing", () => {
    for (const bad of [null, undefined, "x", {}, { width: 10, size: 900, font: " ", mono: 3 }]) assert.deepEqual(wholeLook(bad), first);
    assert.equal(wholeLook({ width: 900 }).width, 900);
  });
  it("is kept in a file, and an empty or broken file is no look", async () => {
    process.env.XDG_STATE_HOME = dir;
    assert.deepEqual(await lastLook(), first);
    await keepLook({ ...first, size: 22 });
    assert.equal((await lastLook()).size, 22);
    assert.deepEqual(readdirSync(join(dir, "markdown-editor")), ["look.json"]);
    for (const broken of ["", "{", "[]"]) { mkdirSync(join(dir, "markdown-editor"), { recursive: true }); writeFileSync(join(dir, "markdown-editor/look.json"), broken); assert.deepEqual(await lastLook(), first); }
  });
});
