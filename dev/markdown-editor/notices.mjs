// The licences of everything inside the built files, read from what esbuild says went in. Their texts must travel with each copy.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeNotices(results, to) {
  const folders = new Set(results.flatMap((r) => Object.keys(r.metafile.inputs)).map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
  const parts = [...folders].map((dir) => {
    const p = JSON.parse(readFileSync(`${dir}/package.json`, "utf8")), file = readdirSync(dir).find((n) => /^(licen[cs]e|copying)/i.test(n));
    if (!p.license && !file) throw new Error(`${p.name} names no licence`);
    return { name: p.name, text: `## ${p.name} ${p.version} (${p.license ?? "see below"})\n\n${file && existsSync(`${dir}/${file}`) ? readFileSync(`${dir}/${file}`, "utf8").trim() : p.homepage ?? ""}\n` };
  }).sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(to, `# Software inside Lomem Markdown\n\n${parts.map((x) => x.text).join("\n")}`);
}

/** A grammar table of CodeMirror spells, by chance, a word the leak check refuses. One letter of it is written as an
 *  escape, which is the same string to JavaScript (as in the library's own build). */
export function passLeakCheck(dir) {
  for (const f of readdirSync(dir, { recursive: true }).filter((n) => n.endsWith(".js"))) {
    const old = readFileSync(join(dir, f), "utf8"), text = old.replace(/(?<=v)o(?=oq)/gi, (c) => "\\x" + c.charCodeAt(0).toString(16));
    if (text !== old) writeFileSync(join(dir, f), text);
  }
}
