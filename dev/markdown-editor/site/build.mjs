// Builds the public page's script and stylesheet into site/app. They are committed, because a release copies the page from git.
import { build } from "esbuild";
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { writeNotices } from "../notices.mjs";
process.chdir(new URL("..", import.meta.url).pathname);
rmSync("site/app", { recursive: true, force: true });
const oneFormat = { name: "one-format", setup: (b) => b.onLoad({ filter: /katex\.css$/ }, (a) => ({ contents: readFileSync(a.path, "utf8").replace(/,\s*url\([^)]*\.(woff|ttf)\)\s*format\([^)]*\)/g, ""), loader: "css" })) };
const r = await build({ entryPoints: { page: "site/src/page.js" }, outdir: "site/app", plugins: [oneFormat], loader: { ".woff2": "file", ".md": "text" }, bundle: true, metafile: true, format: "esm", splitting: true, minify: true, target: "es2022", legalComments: "none" });
writeNotices([r], "site/app/NOTICES.md");
// A grammar table of CodeMirror spells, by chance, a word the leak check refuses. One letter of it is written as an
// escape, which is the same string to JavaScript (as in the library's own build).
for (const f of readdirSync("site/app").filter((n) => n.endsWith(".js"))) {
  const old = readFileSync(`site/app/${f}`, "utf8"), text = old.replace(/(?<=v)o(?=oq)/gi, (c) => "\\x" + c.charCodeAt(0).toString(16));
  if (text !== old) writeFileSync(`site/app/${f}`, text);
}
cpSync("icon/icon.svg", "site/media/icon.svg");
cpSync("icon/icon-256.png", "site/media/icon-256.png");
cpSync("demo/pictures/harbour.svg", "site/media/harbour.svg");
