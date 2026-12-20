// The command `@markdown-pdf`: the PDF of the editor, without VS Code.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { text as readAll } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { lastLook } from "./kept-look.js";
import { LEAST } from "./look.js";
import { toPdf } from "./pdf.js";
import { MARKDOWN } from "./text.js";

const stop = (message) => { console.error(`@markdown-pdf: ${message}`); process.exit(1); };
let args;
try {
  args = parseArgs({ allowPositionals: true, options: { output: { type: "string", short: "o" }, width: { type: "string", short: "w" }, open: { type: "boolean" }, look: { type: "string" } } });
} catch (e) { stop(e.message); }
const { values: o, positionals: files } = args;
if (!files.length) stop("which file? For example: @markdown-pdf report.md");
if (files.length > 1 && o.output) stop("-o names one PDF, so it takes one file");
if (files.includes("-") && !o.output) stop("text from a pipe needs a name for the PDF: -o report.pdf");
if (o.width && !(Number(o.width) >= LEAST)) stop(`--width is a number of pixels, ${LEAST} or more`);
const print = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "print");
if (!existsSync(join(print, "print.js"))) stop("not built on this computer yet: run install.sh in its folder");

const look = { ...(await lastLook()), ...JSON.parse(o.look ?? "{}") }; // --look is how IntelliJ gives its own
if (o.width) look.width = Number(o.width);
let failed = false;
for (const file of files) {
  const piped = file === "-", from = resolve(file), name = piped ? basename(o.output, ".pdf") : basename(from).replace(MARKDOWN, "");
  const out = o.output ? resolve(o.output) : join(dirname(from), `${name}.pdf`);
  try {
    if (out === from) throw new Error("the PDF would replace the document itself");
    const text = piped ? await readAll(process.stdin) : await readFile(from, "utf8");
    await toPdf({ text: text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), dir: piped ? process.cwd() : dirname(from), name, out, print, look });
    console.log(out);
    if (o.open) spawn(process.platform === "darwin" ? "open" : "xdg-open", [out], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } catch (e) { failed = true; console.error(`@markdown-pdf: ${file}: ${e.code === "ENOENT" ? "no such file or folder" : e.code === "EISDIR" ? "is a folder" : e.message}`); }
}
process.exitCode = failed ? 1 : 0;
