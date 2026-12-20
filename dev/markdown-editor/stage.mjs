// Puts together what is installed or uploaded, from the one build in dist/:
//   node stage.mjs vscode own|store FOLDER     a folder vsce packs
// `own` is the copy for this computer: it has the trial API for jumping to a line, which a marketplace does not take, and
// an ID of its own, so the store's copy never replaces it. Chrome's two folders are written by build.mjs.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SITE = "https://petmakris.github.io/lomem-markdown/", SOURCE = "https://github.com/petmakris/lomem-markdown";

export function vscodeManifest(which) {
  const p = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));
  delete p.scripts; delete p.devDependencies;
  if (which === "own") return p;
  const { private: _p, enabledApiProposals: _a, ...rest } = p;
  return {
    ...rest, name: "lomem-markdown", publisher: "lomemstudios", homepage: SITE,
    repository: { type: "git", url: `${SOURCE}.git` }, bugs: { url: `${SOURCE}/issues` },
    keywords: ["markdown", "editor", "wysiwyg", "preview", "mermaid", "katex", "pdf"],
    galleryBanner: { color: "#F3EEE6", theme: "light" },
  };
}

export function stageVscode(which, out) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const x of ["dist/extension.cjs", "dist/page", "dist/print", "LICENSE", "dist/NOTICES.md", "icon/icon-256.png"]) cpSync(new URL(x, import.meta.url), `${out}/${x}`, { recursive: true });
  cpSync(new URL(which === "own" ? "README.md" : "store/vscode.md", import.meta.url), `${out}/README.md`);
  writeFileSync(`${out}/package.json`, `${JSON.stringify(vscodeManifest(which), null, 2)}\n`);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , host, which, out] = process.argv;
  if (host !== "vscode" || !["own", "store"].includes(which) || !out) { console.error("node stage.mjs vscode own|store FOLDER"); process.exit(1); }
  stageVscode(which, out);
}
