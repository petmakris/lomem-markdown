// The smallest edit that turns one text into another, and where a relative address in a document points.
// Both run in node as well as in VS Code, so they are tested without it.

/** @returns {{from:number,to:number,insert:string}|null} */
export function minimalChange(a, b) {
  if (a === b) return null;
  let s = 0;
  const max = Math.min(a.length, b.length);
  while (s < max && a[s] === b[s]) s++;
  let x = a.length, y = b.length;
  while (x > s && y > s && a[x - 1] === b[y - 1]) { x--; y--; }
  // Never between the two halves of a \r\n: VS Code would see a lone \r.
  while (s > 0 && a[s - 1] === "\r" && (a[s] === "\n" || b[s] === "\n")) s--;
  while (x < a.length && a[x] === "\n" && a[x - 1] === "\r") { x++; y++; }
  return { from: s, to: x, insert: b.slice(s, y) };
}

/** The host's text with what was typed here since `base`, the last text both sides had. Where both changed the same place, the host's text stays. */
export function keepTyped(base, typed, host) {
  const mine = minimalChange(base, typed), theirs = minimalChange(base, host);
  if (!mine || !theirs) return theirs ? host : typed;
  if (mine.to <= theirs.from) return host.slice(0, mine.from) + mine.insert + host.slice(mine.to);
  const moved = host.length - base.length;
  return mine.from >= theirs.to ? host.slice(0, mine.from + moved) + mine.insert + host.slice(mine.to + moved) : host;
}

/** An address in a document: a web address, a place in the same document, or a file with an optional line. */
export function readLink(href) {
  if (/^(https?|mailto):/i.test(href)) return { kind: "web", href };
  if (/^[a-z][a-z0-9+.-]+:/i.test(href)) return { kind: "none" };
  const [path, hash = ""] = href.split("#", 2);
  if (!path) return { kind: "heading", hash };
  let file = path;
  try { file = decodeURIComponent(path); } catch { /* a bare % in a file name */ }
  const line = /^L(\d+)/.exec(hash) ?? /:(\d+)$/.exec(file);
  return { kind: "file", path: file.replace(/:\d+$/, ""), line: line ? Number(line[1]) : null };
}

/** The name of a Markdown file ends like this. */
export const MARKDOWN = /\.(md|markdown)$/i;

/** Where a picture is loaded from, or null for an address that is not one. `web` says which web addresses are taken. */
export function pictureAddress(src, web = /^https:/i) {
  if (web.test(src) || /^data:image\//i.test(src)) return src;
  return /^[a-z][a-z0-9+.-]+:|^\//i.test(src) ? null : new URL(src, document.baseURI).href;
}

/** GitHub's name for a heading: lower case, no punctuation, dashes for spaces. */
export const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

/** The line of the heading a `#name` points at, counted from 1, or null. */
export function headingLine(text, hash) {
  let name = hash;
  try { name = decodeURIComponent(hash); } catch { /* keep it as written */ }
  const seen = new Map();
  let fence = null;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const f = /^\s*(```+|~~~+)/.exec(lines[i]);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    const h = !fence && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (!h) continue;
    const base = slug(h[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"));
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if ((n ? `${base}-${n}` : base) === name.toLowerCase()) return i + 1;
  }
  return null;
}
