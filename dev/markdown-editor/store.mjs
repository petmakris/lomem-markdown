// Writes the three files that are uploaded to the stores into out/:
//   VS Code Marketplace    lomem-markdown-<version>.vsix
//   JetBrains Marketplace  lomem-markdown-intellij-<version>.zip
//   Chrome Web Store       lomem-markdown-chrome-<version>.zip
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { stageVscode } from "./stage.mjs";

const { version } = JSON.parse(readFileSync("package.json", "utf8")), out = resolve("out");
const run = (cmd, args, cwd = ".") => execFileSync(cmd, args, { cwd, stdio: ["ignore", "ignore", "inherit"] });
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
run(process.execPath, ["build.mjs"]);
stageVscode("store", "dist/vscode-store");
run(resolve("node_modules/.bin/vsce"), ["package", "--no-dependencies", "--out", `${out}/lomem-markdown-${version}.vsix`], "dist/vscode-store");
run("zip", ["-qr", `${out}/lomem-markdown-chrome-${version}.zip`, "."], "dist/chrome-store");
rmSync("intellij/build/distributions", { recursive: true, force: true });
run("./gradlew", ["--console=plain", "-q", "buildPlugin"], "intellij");
copyFileSync(`intellij/build/distributions/${readdirSync("intellij/build/distributions").find((n) => n.endsWith(".zip"))}`, `${out}/lomem-markdown-intellij-${version}.zip`);
for (const n of readdirSync(out)) console.log(`out/${n}`);
