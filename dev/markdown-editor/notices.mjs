// The licences of everything inside the built files, read from what esbuild says went in. Their texts must travel with each copy.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

export function writeNotices(results, to) {
  const folders = new Set(results.flatMap((r) => Object.keys(r.metafile.inputs)).map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
  const parts = [...folders].map((dir) => {
    const p = JSON.parse(readFileSync(`${dir}/package.json`, "utf8")), file = readdirSync(dir).find((n) => /^(licen[cs]e|copying)/i.test(n));
    if (!p.license && !file) throw new Error(`${p.name} names no licence`);
    return { name: p.name, text: `## ${p.name} ${p.version} (${p.license ?? "see below"})\n\n${file && existsSync(`${dir}/${file}`) ? readFileSync(`${dir}/${file}`, "utf8").trim() : p.homepage ?? ""}\n` };
  }).sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(to, `# Software inside Lomem Markdown\n\n${parts.map((x) => x.text).join("\n")}`);
}
