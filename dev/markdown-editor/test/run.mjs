// Runs the node tests, then test/vscode.cjs inside two separate VS Codes with their own data folders: one with the copy for
// this computer, which may use the trial API for jumping to a line, and one with the copy for the marketplace. The VS Codes
// open on a virtual screen on Linux and not at all on a Mac (screen.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { stageVscode } from "../stage.mjs";
import { noWindowsOnMac, virtualScreen } from "./screen.mjs";

virtualScreen("test/run.mjs");
const unit = spawnSync(process.execPath, ["--test", "test/text.test.mjs", "test/look.test.mjs", "test/cli.test.mjs", "test/chrome-host.test.mjs", "test/chrome.test.mjs"], { stdio: "inherit" });
if (unit.status) process.exit(unit.status);
noWindowsOnMac();
const app = process.env.VSCODE_APP ?? (process.platform === "darwin" ? "/Applications/Visual Studio Code.app/Contents/MacOS/Code" : "/usr/share/code/code");
if (!existsSync(app)) { console.log(`no VS Code at ${app}: name it in VSCODE_APP`); process.exit(1); }

async function run(name, which, id) {
  const jumps = which === "own", copy = resolve(`dist/vscode-${which}`);
  stageVscode(which, copy);
  const dir = mkdtempSync(join(tmpdir(), "mde-"));
  const env = { ...process.env, MDE_DIR: dir, MDE_JUMPS: jumps ? "1" : "", MDE_ID: id };
  delete env.ELECTRON_RUN_AS_NODE;
  const p = spawn(app, [join(dir, "ws"), "--user-data-dir", join(dir, "data"), "--extensions-dir", join(dir, "ext"), "--disable-workspace-trust", "--skip-welcome",
    "--skip-release-notes",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", // a covered window draws no frames, and scrolling waits for one
    ...(jumps ? ["--enable-proposed-api", id] : []),
    `--extensionDevelopmentPath=${copy}`, `--extensionTestsPath=${resolve("test/vscode.cjs")}`], { env });
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { said += d; });
  const late = setTimeout(() => p.kill(), 120000);
  await new Promise((r) => p.on("exit", r));
  clearTimeout(late);
  const out = join(dir, "result.txt");
  const text = existsSync(out) ? readFileSync(out, "utf8") : `no result\n${said}`;
  console.log(`== ${name}\n${text}`);
  if (process.env.MDE_KEEP) console.log(dir); else rmSync(dir, { recursive: true, force: true });
  return /^ok/m.test(text) && !/^FAIL/m.test(text);
}
const good = await Promise.all([run("the copy for this computer", "own", "petros-makris.markdown-editor"), run("the copy for the marketplace", "store", "lomemstudios.lomem-markdown")]);
process.exit(good.every(Boolean) ? 0 : 1);
