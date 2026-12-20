import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { headingLine, keepTyped, minimalChange, readLink } from "../src/text.js";

const apply = (a, c) => (c ? a.slice(0, c.from) + c.insert + a.slice(c.to) : a);
describe("minimalChange", () => {
  it("gives the new text", () => {
    for (const [a, b] of [["abc", "abXc"], ["aaa", "aa"], ["", "x"], ["x", ""], ["a\r\nb", "a\r\n\r\nb"], ["a\r\nb", "ab"], ["a\r\n\r\nb", "a\r\nb"], ["a\r\nb", "a\r\nXb"]]) {
      const c = minimalChange(a, b);
      assert.equal(apply(a, c), b);
      for (const p of [c.from, c.to]) assert.ok(!(a[p - 1] === "\r" && a[p] === "\n"), `splits a line end in ${JSON.stringify(a)}`);
    }
    assert.equal(minimalChange("a", "a"), null);
  });
});
describe("keepTyped", () => {
  it("keeps what both sides changed, and the host's text where they meet", () => {
    for (const [base, typed, host, want] of [
      ["quick brown", "quick xbrown", "so quick brown", "so quick xbrown"],
      ["quick brown", "xquick brown", "quick brown fox", "xquick brown fox"],
      ["a b c", "a c", "a b c d", "a c d"],
      ["one", "one!", "one", "one!"], ["one", "one", "two", "two"],
      ["one", "onex", "oney", "onexy"], ["abc", "aXc", "aYc", "aYc"],
    ]) assert.equal(keepTyped(base, typed, host), want, JSON.stringify([base, typed, host]));
  });
});
describe("links", () => {
  it("reads what an address means", () => {
    assert.deepEqual(readLink("https://example.com"), { kind: "web", href: "https://example.com" });
    assert.deepEqual(readLink("javascript:alert(1)"), { kind: "none" });
    assert.deepEqual(readLink("command:foo"), { kind: "none" });
    assert.deepEqual(readLink("#top"), { kind: "heading", hash: "top" });
    assert.deepEqual(readLink("a%20b.md#L12"), { kind: "file", path: "a b.md", line: 12 });
    assert.deepEqual(readLink("src/x.ts:7"), { kind: "file", path: "src/x.ts", line: 7 });
  });
  it("finds a heading by GitHub's name, and not in code", () => {
    const t = "# One\n```\n# Two words\n```\n## Two words!\n## Two words\n";
    assert.equal(headingLine(t, "two-words"), 5);
    assert.equal(headingLine(t, "two-words-1"), 6);
    assert.equal(headingLine(t, "none"), null);
  });
});
