// Writes a PDF of a document: a page that draws it (print.js) and a Chrome without a window that prints the page.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { pathToFileURL } from "node:url";

const APPS = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].flatMap((a) => ["/Applications", `${process.env.HOME}/Applications`].map((d) => `${d}/${a}.app/Contents/MacOS/${a}`));
const WINDOWS = ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe", "Chromium/Application/chrome.exe"];
const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"];
export function findBrowser() {
  const all = process.platform === "darwin" ? APPS : process.platform === "win32" ? ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].flatMap((v) => (process.env[v] ? WINDOWS.map((w) => join(process.env[v], w)) : [])) : (process.env.PATH ?? "").split(delimiter).flatMap((d) => NAMES.map((n) => join(d, n)));
  return all.find((p) => existsSync(p)) ?? null;
}

/** Wider text than this would be too small to read on paper. */
const WIDEST = 900;

/** @param {{text:string, dir:string, name:string, out:string, print:string, look:{width:number,size:number,font?:string,mono?:string}}} o
 *  `dir` is the document's folder, for its pictures; `print` is the folder with print.js and print.css. */
export async function toPdf({ text, dir, name, out, print, look }) {
  const browser = findBrowser();
  if (!browser) throw new Error("Saving as PDF needs Google Chrome, Chromium, Edge or Brave on this computer.");
  const tmp = await mkdtemp(join(tmpdir(), "markdown-pdf-"));
  try {
    const at = (p) => pathToFileURL(p).href, job = JSON.stringify({ text, name, look: { ...look, width: Math.min(look.width, WIDEST) } }).replace(/</g, "\\u003c");
    await writeFile(join(tmp, "page.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${at(dir)}/"><link rel="stylesheet" href="${at(join(print, "print.css"))}"></head>
<body><main id="editor"></main><script type="application/json" id="job">${job}</script><script src="${at(join(print, "print.js"))}"></script></body></html>`);
    await writeFile(out, await printPage(browser, join(tmp, "profile"), at(join(tmp, "page.html"))));
  } finally { await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); }
}

/** Drives the browser over a pipe (its DevTools protocol): opens the page, waits until it says it is drawn, and prints it. */
function printPage(browser, profile, url) {
  const p = spawn(browser, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--allow-file-access-from-files", "--window-size=1200,1600", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const asked = new Map();
  let id = 0, rest = [];
  const ask = (method, params = {}, sessionId) => new Promise((done, fail) => {
    asked.set(++id, { done, fail });
    p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
  p.stdio[3].on("error", () => {}); // the browser is gone: "close" reports it
  p.stdio[4].on("data", (d) => {
    for (let end; (end = d.indexOf(0)) >= 0; d = d.subarray(end + 1)) {
      const m = JSON.parse(Buffer.concat([...rest, d.subarray(0, end)]).toString());
      rest = [];
      const a = asked.get(m.id);
      if (a) { asked.delete(m.id); if (m.error) a.fail(new Error(m.error.message)); else a.done(m.result); }
    }
    rest.push(d);
  });
  const closed = new Promise((r) => p.once("close", r));
  let late;
  const stopped = new Promise((_, fail) => {
    late = setTimeout(() => fail(new Error("The browser took longer than a minute.")), 60000);
    p.once("error", fail);
    closed.then(() => fail(new Error("The browser stopped before the PDF was made.")));
  });
  const work = async () => {
    const { targetId } = await ask("Target.createTarget", { url });
    const { sessionId } = await ask("Target.attachToTarget", { targetId, flatten: true });
    const evaluate = (expression) => ask("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    // The page can still be loading, and a question asked too early ends with the empty page it was asked in.
    for (let r; ; await new Promise((x) => setTimeout(x, 20))) {
      r = await evaluate("window.printed").catch(() => null);
      if (r?.result?.value === true) break;
      if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split("\n")[0] ?? "The document could not be drawn.");
    }
    const { data } = await ask("Page.printToPDF", { printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true, generateDocumentOutline: true }, sessionId);
    return Buffer.from(data, "base64");
  };
  return Promise.race([work(), stopped]).finally(async () => { clearTimeout(late); p.kill(); await closed; });
}
