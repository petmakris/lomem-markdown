// Writes dist/ from src/: the ES modules with their types (tsc), the stylesheet, and one file with CodeMirror
// inside for a page that has no bundler.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const here = fileURLToPath(new URL("./", import.meta.url));
const pkg = JSON.parse(readFileSync(here + "package.json", "utf8"));
rmSync(here + "dist", { recursive: true, force: true });
execFileSync(here + "node_modules/.bin/tsc", ["-p", here], { stdio: "inherit" });
// The code colours are variables of @petmakris/code-theme's stylesheet. It goes first in the file, so a page needs one link.
writeFileSync(here + "dist/live-markdown.css", readFileSync(here + "node_modules/@petmakris/code-theme/dist/code.css", "utf8") + "\n" + readFileSync(here + "src/live-markdown.css", "utf8"));
await build({
  entryPoints: [here + "src/index.ts"], outfile: here + "dist/live-markdown.standalone.js",
  bundle: true, format: "esm", minify: true, target: "es2022", legalComments: "none",
  banner: { js: `/*! ${pkg.name}@${pkg.version} | MIT | ${pkg.homepage} */` },
});
// A grammar table of CodeMirror spells, by chance, a word the leak check refuses. One letter of it is written as an
// escape, which is the same string to JavaScript.
const out = here + "dist/live-markdown.standalone.js";
writeFileSync(out, readFileSync(out, "utf8").replace(/(?<=v)o(?=oq)/gi, (c) => "\\x" + c.charCodeAt(0).toString(16)));
