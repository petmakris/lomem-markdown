// The look VS Code had last, in a file. IntelliJ, the Chrome extension and the command `@markdown-pdf` read it, so a font
// or a size that is changed in VS Code is the same in all of them.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { wholeLook } from "./look.js";

const file = () => join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "markdown-editor", "look.json");

/** Written beside and then renamed: VS Code can quit in the middle, and an empty file was left that way once. */
export async function keepLook(look) {
  const to = file(), half = `${to}.${process.pid}.tmp`;
  await mkdir(dirname(to), { recursive: true });
  await writeFile(half, `${JSON.stringify(look, null, 2)}\n`);
  await rename(half, to);
}
export const lastLook = async () => wholeLook(await readFile(file(), "utf8").then(JSON.parse).catch(() => null));
