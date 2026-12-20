// Writes dist/: the extension (runs in VS Code's node) and the page of the editor (runs in a webview). The page is
// split in chunks (IntelliJ shows the same page, with bridge.js before it), so a language for fenced code loads only when a document uses it. The page that is printed is one
// plain script, because Chrome opens it as a file.
import { build } from "esbuild";
import { passLeakCheck, writeNotices } from "./notices.mjs";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
// KaTeX names each font in three formats. Every browser here reads the first.
const oneFormat = { name: "one-format", setup: (b) => b.onLoad({ filter: /katex\.css$/ }, (a) => ({ contents: readFileSync(a.path, "utf8").replace(/,\s*url\([^)]*\.(woff|ttf)\)\s*format\([^)]*\)/g, ""), loader: "css" })) };
// The VS Code tests send code for the page to run. Only a build made for them can run it; what is installed or uploaded cannot.
const first = await Promise.all([
  build({ entryPoints: ["src/extension.js"], outfile: "dist/extension.cjs", bundle: true, metafile: true, platform: "node", format: "cjs", target: "node20", external: ["vscode"] }),
  build({ entryPoints: { bridge: "src/bridge.js" }, outdir: "dist/page", bundle: true, metafile: true, format: "iife", minify: true, target: "es2022" }),
  build({ entryPoints: { page: "src/page.js" }, outdir: "dist/page", define: { TEST_HOOK: String(process.env.MARKDOWN_EDITOR_TEST === "1") }, plugins: [oneFormat], loader: { ".woff2": "file" }, bundle: true, metafile: true, format: "esm", splitting: true, minify: true, target: "es2022", legalComments: "none" }),
  build({ entryPoints: { print: "src/print.js", diagram: "src/print-diagram.js" }, outdir: "dist/print", plugins: [oneFormat], loader: { ".woff2": "file" }, bundle: true, metafile: true, format: "iife", minify: true, target: "es2022", legalComments: "none" }),
]);
for (const dir of ["dist/page", "dist/print"]) passLeakCheck(dir);
// The Chrome extension, in a folder that Chrome loads as it is, and its native host, which install.sh puts beside it. The
// page is the one above, so the look is the same by construction.
cpSync("dist/page", "dist/chrome/page", { recursive: true });
const second = await Promise.all([
  build({ entryPoints: { viewer: "chrome/viewer.js" }, outdir: "dist/chrome", plugins: [oneFormat], loader: { ".woff2": "file" }, bundle: true, metafile: true, format: "iife", minify: true, target: "es2022", legalComments: "none" }),
  build({ entryPoints: { background: "chrome/background.js" }, outdir: "dist/chrome", bundle: true, metafile: true, format: "iife", target: "es2022" }),
  build({ entryPoints: { host: "chrome/host-main.js" }, outdir: "dist/chrome-host", bundle: true, metafile: true, platform: "node", format: "cjs", outExtension: { ".js": ".cjs" }, target: "node20" }),
]);
passLeakCheck("dist/chrome");
cpSync("chrome/viewer.html", "dist/chrome/viewer.html");
for (const n of [16, 32, 48, 128]) cpSync(`icon/icon-${n}.png`, `dist/chrome/icon/icon-${n}.png`);
writeNotices([...first, ...second], "dist/NOTICES.md");
cpSync("dist/NOTICES.md", "dist/chrome/NOTICES.md");
const own = { ...JSON.parse(readFileSync("chrome/manifest.json", "utf8")), version: JSON.parse(readFileSync("package.json", "utf8")).version };
const write = (folder, manifest) => writeFileSync(`${folder}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
write("dist/chrome", own);
// The Chrome Web Store gives an ID of its own and takes no key. Its copy has no native host, because nobody there runs
// install.sh, and it asks for websites only when a person wants them.
cpSync("dist/chrome", "dist/chrome-store", { recursive: true });
const { key: _key, ...store } = own, web = store.host_permissions.filter((h) => h.startsWith("http"));
write("dist/chrome-store", { ...store, permissions: store.permissions.filter((p) => p !== "nativeMessaging"), host_permissions: store.host_permissions.filter((h) => !web.includes(h)), optional_host_permissions: web });
