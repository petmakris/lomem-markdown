// Builds the public page's script and stylesheet into site/app. They are committed, because a release copies the page from git.
import { build } from "esbuild";
import { cpSync, readFileSync, rmSync } from "node:fs";
import { passLeakCheck, writeNotices } from "../notices.mjs";
process.chdir(new URL("..", import.meta.url).pathname);
rmSync("site/app", { recursive: true, force: true });
const oneFormat = { name: "one-format", setup: (b) => b.onLoad({ filter: /katex\.css$/ }, (a) => ({ contents: readFileSync(a.path, "utf8").replace(/,\s*url\([^)]*\.(woff|ttf)\)\s*format\([^)]*\)/g, ""), loader: "css" })) };
const r = await build({ entryPoints: { page: "site/src/page.js" }, outdir: "site/app", plugins: [oneFormat], loader: { ".woff2": "file", ".md": "text" }, bundle: true, metafile: true, format: "esm", splitting: true, minify: true, target: "es2022", legalComments: "none" });
writeNotices([r], "site/app/NOTICES.md");
passLeakCheck("site/app");
cpSync("icon/icon.svg", "site/media/icon.svg");
cpSync("icon/icon-256.png", "site/media/icon-256.png");
cpSync("demo/pictures/harbour.svg", "site/media/harbour.svg");
