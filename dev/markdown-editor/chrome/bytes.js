// A Markdown file's bytes and the text the editor holds: LF line ends, no byte order mark. Used by the native host and by the page.
import { minimalChange } from "../src/text.js";

/** Everything the page needs of the bytes, and how to put an edit back. `valid` is false for bytes that are not UTF-8. */
export function readBytes(bytes) {
  let raw, valid = true;
  try { raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { valid = false; raw = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes); }
  const bom = raw.startsWith("\uFEFF"), body = bom ? raw.slice(1) : raw;
  return { valid, bom, body, text: body.replace(/\r\n/g, "\n"), crlf: (body.match(/\r\n/g)?.length ?? 0) * 2 > (body.match(/\n/g)?.length ?? 0) };
}

/** The file's text with the page's text put in, changing only the characters that differ: every other byte stays, whatever
 *  its line endings. */
export function splice(body, crlf, text) {
  // Where each character of the page's text (LF) stands in the file's text.
  const at = [];
  for (let i = 0; i < body.length; i++) { at.push(i); if (body[i] === "\r" && body[i + 1] === "\n") i++; }
  at.push(body.length);
  const change = minimalChange(body.replace(/\r\n/g, "\n"), text);
  if (!change) return body;
  const insert = crlf ? change.insert.replace(/\n/g, "\r\n") : change.insert;
  return body.slice(0, at[change.from]) + insert + body.slice(at[change.to]);
}

/** The bytes to write for the page's text. */
export const bytesOf = (d, text) => new TextEncoder().encode((d.bom ? "\uFEFF" : "") + splice(d.body, d.crlf, text));
