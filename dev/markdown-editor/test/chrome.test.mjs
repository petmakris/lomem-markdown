// The Chrome extension in a real Chromium with its own profile: the built folder is loaded as Chrome loads it, and
// chrome/install.sh puts the native host into that profile. The Chrome that is open is never touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

/** MDE_CHROMIUM, or the newest Chromium that Playwright keeps on this computer. Chrome itself ignores --load-extension. */
function browser() {
  if (process.env.MDE_CHROMIUM) return process.env.MDE_CHROMIUM;
  const cache = join(homedir(), process.platform === "darwin" ? "Library/Caches" : ".cache", "ms-playwright");
  const inside = ["chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-linux64/chrome", "chrome-linux/chrome"];
  const folders = existsSync(cache) ? readdirSync(cache).filter((n) => /^chromium-\d+$/.test(n)).sort((a, b) => b.split("-")[1] - a.split("-")[1]) : [];
  return folders.flatMap((f) => inside.map((i) => join(cache, f, i))).find(existsSync);
}
const executablePath = browser();
const dir = realpathSync(mkdtempSync(join(tmpdir(), "mde-chrome-")));
const ws = join(dir, "my notes"); // a space, as in a real folder
const file = (name, text) => { const p = join(ws, name); writeFileSync(p, text); return p; };
const read = (p) => readFileSync(p, "utf8");

async function start(name, withHost, folder = "dist/chrome") {
  const profile = join(dir, name);
  mkdirSync(profile, { recursive: true });
  let extension = folder;
  if (withHost) {
    const home = join(dir, `${name}-home`);
    execFileSync("chrome/install.sh", { env: { ...process.env, MDE_CHROME_HOME: home, MDE_NATIVE_DIRS: join(profile, "NativeMessagingHosts") } });
    extension = join(home, "chrome");
  }
  const context = await chromium.launchPersistentContext(profile, {
    executablePath, headless: false, env: { ...process.env, XDG_STATE_HOME: join(dir, "state") },
    args: ["--headless=new", `--load-extension=${realpathSync(extension)}`, `--disable-extensions-except=${realpathSync(extension)}`],
  });
  context.setDefaultTimeout(8000);
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  await until("the extension listens", () => worker.evaluate(() => Boolean(globalThis.chrome?.webNavigation?.onBeforeNavigate.hasListeners())));
  await until("the setup page of a new install", () => context.pages().some((p) => p.url().endsWith("/viewer.html")));
  return context;
}
async function open(context, path, hash = "") {
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.goto(pathToFileURL(path).href + hash).catch(() => {}); // the extension replaces this navigation
  await until(`the editor takes the tab, which is at ${page.url()}`, () => /^chrome-extension:.*viewer\.html/.test(page.url()));
  await page.waitForFunction(() => window.editor?.getText); // before the editor is there, the name is the element's
  return page;
}
const text = (page) => page.evaluate(() => window.editor.getText());
const typeAtEnd = async (page, words) => {
  await page.evaluate(() => { const v = window.editor.editorView; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await page.keyboard.type(words);
};
const hosts = () => execFileSync("ps", ["-axo", "command="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(join(dir, "with-host-home")) && l.includes("host.cjs")).length;
const until = async (what, test) => { const end = Date.now() + 5000; while (!(await test())) { assert.ok(Date.now() < end, what); await new Promise((r) => setTimeout(r, 25)); } };

// A Mac without the browser skips these tests; elsewhere they fail, so that a computer that runs all the tests runs these too.
describe("the Chrome extension", { skip: executablePath || process.platform !== "darwin" ? false : "no Playwright Chromium on this computer" }, () => {
  let chrome;
  before(async () => { assert.ok(executablePath, "no Chromium here: run `npx playwright install chromium`, or name one in MDE_CHROMIUM"); mkdirSync(ws); chrome = await start("with-host", true); });
  after(async () => { await chrome?.close(); rmSync(dir, { recursive: true, force: true }); });

  it("draws a file with the theme of the editor, pictures, formulas and diagrams included", async () => {
    cpSync("demo", join(ws, "demo"), { recursive: true });
    const page = await open(chrome, join(ws, "demo/tour.md"));
    assert.equal(await page.title(), "tour.md");
    await page.waitForFunction(() => [...document.images].some((i) => i.src.startsWith("file:") && i.naturalWidth > 0));
    const look = await page.evaluate(() => ({ font: getComputedStyle(document.querySelector(".cm-content")).fontFamily, loaded: document.fonts.check("18px Inter"), accent: getComputedStyle(document.body).getPropertyValue("--lm-accent").trim() }));
    assert.match(look.font, /^"?Inter/); assert.ok(look.loaded); assert.ok(look.accent);
    const p = file("drawn.md", "# T\n\n$$x^2$$\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nend\n");
    const drawn = await open(chrome, p);
    await drawn.waitForSelector(".katex"); await drawn.waitForSelector(".cm-lp-diagram svg");
    assert.deepEqual([...page.errors, ...drawn.errors], []);
    await page.close(); await drawn.close();
  });

  it("writes an edit with Cmd+S, shows the unsaved mark until then, and undoes it", async () => {
    const p = file("edit.md", "# Title\r\n\r\n*  odd   spacing\r\n");
    const page = await open(chrome, p);
    await typeAtEnd(page, "more words");
    await until("the mark of an unsaved edit", async () => (await page.title()) === "● edit.md");
    assert.equal(await page.locator(".mark").getAttribute("data-state"), "unsaved");
    assert.equal(read(p), "# Title\r\n\r\n*  odd   spacing\r\n");
    await page.keyboard.press("ControlOrMeta+s");
    await until("the mark goes away", async () => (await page.title()) === "edit.md");
    assert.equal(read(p), "# Title\r\n\r\n*  odd   spacing\r\nmore words");
    const mark = page.locator(".mark");
    assert.equal(await mark.getAttribute("data-state"), "saved");
    await until("the tick fades", async () => (await mark.getAttribute("data-state")) === "");
    await page.keyboard.press("ControlOrMeta+s");
    await until("a tick also when there was nothing to write", async () => (await mark.getAttribute("data-state")) === "saved");
    await page.keyboard.press("ControlOrMeta+z");
    await until("undo", async () => !(await text(page)).includes("more words"));
    await page.close();
  });

  it("follows a change on disk", async () => {
    const p = file("follow.md", "one\n");
    const page = await open(chrome, p);
    writeFileSync(p, "two\n");
    await until("the new text", async () => (await text(page)) === "two\n");
    assert.equal(await page.title(), "follow.md");
    await page.close();
  });

  it("never writes over a change on disk by itself, and each button of the conflict does what it says", async () => {
    const p = file("conflict.md", "one\n");
    const page = await open(chrome, p);
    const strip = page.locator(".strip");
    await typeAtEnd(page, "mine");
    writeFileSync(p, "theirs\n");
    await strip.waitFor();
    await page.locator(".cm-content").focus();
    await page.keyboard.press("ControlOrMeta+s");
    await page.waitForTimeout(300); // a write that must not come has no event to wait for
    assert.equal(await page.locator(".mark").getAttribute("data-state"), "unsaved");
    assert.equal(read(p), "theirs\n"); assert.equal(await text(page), "one\nmine");
    await strip.getByText("Load the disk version").click();
    await until("the text of the disk", async () => (await text(page)) === "theirs\n");
    await typeAtEnd(page, "mine");
    writeFileSync(p, "theirs again\n");
    await strip.waitFor();
    await strip.getByText("Overwrite the file with mine").click();
    await until("my text on disk", () => read(p) === "theirs\nmine");
    await page.close();
  });

  it("saves again after the file was away and came back", async () => {
    const p = file("away.md", "one\n");
    const page = await open(chrome, p);
    rmSync(p);
    await page.locator(".strip").waitFor();
    writeFileSync(p, "one\n");
    await page.locator(".strip").waitFor({ state: "hidden" });
    await typeAtEnd(page, "two");
    await page.keyboard.press("ControlOrMeta+s");
    await until("the save", () => read(p) === "one\ntwo");
    await page.close();
  });

  it("opens a link to another Markdown file in the editor, at its heading", async () => {
    file("b file.md", `${"line\n\n".repeat(80)}## The end\n`);
    const page = await open(chrome, file("a.md", "[go](b%20file.md#the-end)\n\ntext\n"));
    await page.locator(".cm-content a, .cm-content .cm-lp-link").first().click({ modifiers: ["ControlOrMeta"] });
    await page.waitForFunction(() => document.title === "b file.md" && window.editor?.getText && scrollY > 500);
    await page.close();
  });

  it("is dark when the browser is", async () => {
    const page = await open(chrome, file("dark.md", "# Dark\n"));
    const colour = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.emulateMedia({ colorScheme: "light" });
    const light = await colour();
    await page.emulateMedia({ colorScheme: "dark" });
    await until("other colours", async () => (await colour()) !== light);
    await page.close();
  });

  it("turns light and dark with the button, keeps it, and goes back to the browser's", async () => {
    const p = file("turn.md", "# Turn\n"), page = await open(chrome, p);
    const dark = () => page.evaluate(() => document.body.classList.contains("lm-dark"));
    const ready = () => page.waitForFunction(() => Boolean(window.editor?.getText));
    await page.emulateMedia({ colorScheme: "dark" });
    await until("dark as the browser", dark);
    await page.click(".turn");
    await until("light by the button", async () => !(await dark()));
    await page.reload(); await ready();
    assert.equal(await dark(), false);
    await page.click(".turn");
    await until("dark again", dark);
    await page.emulateMedia({ colorScheme: "light" });
    await until("the browser's again", async () => !(await dark()));
    await page.close();
  });

  it("has the size and the font VS Code had last, and the width of its own handle", async () => {
    const state = join(dir, "state/markdown-editor");
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "look.json"), JSON.stringify({ width: 900, size: 21, font: "Georgia", mono: "Courier" }));
    const page = await open(chrome, file("look.md", "text\n"));
    const look = () => page.evaluate(() => { const s = getComputedStyle(document.querySelector("#editor")); return [s.fontSize, s.fontFamily, s.maxWidth]; });
    assert.deepEqual(await look(), ["21px", "Georgia", "900px"]);
    await page.evaluate(() => localStorage.setItem("width", "640"));
    await page.reload(); await page.waitForFunction(() => Boolean(window.editor?.getText));
    assert.deepEqual(await look(), ["21px", "Georgia", "640px"]);
    await page.evaluate(() => localStorage.removeItem("width"));
    rmSync(join(state, "look.json"));
    await page.close();
  });

  it("draws HTML that lays out text, runs nothing of it, and keeps the rest as code", async () => {
    writeFileSync(join(ws, "dot.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>');
    const html = '<p align="center" onclick="window.bad=1" style="position:fixed"><a href="javascript:window.bad=1"><img src="dot.svg" width="80" onerror="window.bad=1" onload="window.bad=1"></a><b>bold</b></p>';
    const p = file("html.md", `# T\n\n${html}\n\n<script>window.bad=1</script>\n\nend\n`), page = await open(chrome, p);
    await page.waitForFunction(() => document.querySelector(".cm-lp-html img")?.naturalWidth === 40);
    const got = await page.evaluate(() => ({ names: [...document.querySelectorAll(".cm-lp-html *")].flatMap((e) => e.getAttributeNames()), align: getComputedStyle(document.querySelector(".cm-lp-html p")).textAlign, width: document.querySelector(".cm-lp-html img").width, scripts: document.querySelectorAll("#editor script").length, text: document.querySelector("#editor").innerText }));
    assert.ok(!got.names.some((n) => /^on|^style$/.test(n)), got.names.join());
    assert.match(got.align, /center/); assert.equal(got.width, 80); assert.equal(got.scripts, 0); assert.match(got.text, /<script>/);
    await page.click(".cm-lp-html img", { modifiers: ["ControlOrMeta"] });
    assert.equal(await page.evaluate(() => window.bad), undefined);
    await page.click(".cm-lp-html b");
    const field = page.locator(".cm-lp-code-field textarea");
    assert.equal(await field.inputValue(), html);
    await field.fill("<p>new <b>words</b></p>");
    await until("the block follows the field", async () => (await page.locator(".cm-lp-html").innerText()).trim() === "new words");
    await field.fill("<p>new <script>x</script></p>"); // what would not be drawn is not written
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+s");
    await until("the save", () => read(p) === "# T\n\n<p>new <b>words</b></p>\n\n<script>window.bad=1</script>\n\nend\n");
    await page.close();
  });

  it("only reads without the host, and says once how to edit", async () => {
    const alone = await start("no-host", false);
    try {
      const p = file("read.md", "# Read\n");
      const page = await open(alone, p);
      await page.locator(".note").waitFor();
      await typeAtEnd(page, "x");
      assert.equal(await text(page), "# Read\n");
      const again = await open(alone, p);
      assert.equal(await again.locator(".note").isVisible(), false);
    } finally { await alone.close(); }
  });

  describe("the copy of the store", () => {
    let store;
    before(async () => { store = await start("store", false, "dist/chrome-store"); });
    after(() => store.close());
    /** Chrome's own window for choosing a file cannot be driven, so the choice is a real file of the page's private folder. */
    const pick = (page, name, content) => page.evaluate(async ([n, c]) => {
      const h = await (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }), w = await h.createWritable();
      await w.write(c); await w.close();
      window.showOpenFilePicker = async () => [h]; window.chosen = h;
    }, [name, content]);
    const onDisk = (page) => page.evaluate(async () => (await window.chosen.getFile()).text());

    it("asks for nothing it does not need", () => {
      const m = JSON.parse(read("dist/chrome-store/manifest.json"));
      assert.ok(!m.key); assert.deepEqual(m.permissions, ["webNavigation", "webRequest"]); assert.deepEqual(m.host_permissions, ["file:///*"]);
    });

    it("reads, then edits after the file is chosen once, and follows it on disk", async () => {
      const p = file("picked.md", "# One\r\n\r\ntext\r\n"), page = await open(store, p), pencil = page.locator(".pencil");
      await pencil.waitFor();
      await typeAtEnd(page, "x"); assert.equal(await text(page), "# One\n\ntext\n");
      await pick(page, "other.md", "no"); await pencil.click();
      await page.locator(".note").getByText("Choose picked.md").waitFor();
      await pick(page, "picked.md", "# One\r\n\r\ntext\r\n"); await pencil.click();
      await pencil.waitFor({ state: "hidden" });
      await typeAtEnd(page, "more"); await page.keyboard.press("ControlOrMeta+s");
      await until("the save", async () => (await onDisk(page)) === "# One\r\n\r\ntext\r\nmore");
      assert.equal(await page.locator(".mark").getAttribute("data-state"), "saved");
      await typeAtEnd(page, "mine");
      await page.evaluate(async () => { const w = await window.chosen.createWritable(); await w.write("theirs"); await w.close(); dispatchEvent(new Event("focus")); });
      await page.locator(".strip").waitFor();
      await page.keyboard.press("ControlOrMeta+s"); assert.equal(await onDisk(page), "theirs");
      await page.locator(".strip").getByText("Load the disk version").click();
      await until("the text of the disk", async () => (await text(page)) === "theirs");
      assert.deepEqual(page.errors, []);
      await page.close();
    });

    it("offers no editing for a file it could not open whole, and shows what it needs on its first page", async () => {
      const page = store.pages().find((x) => x.url().endsWith("/viewer.html"));
      await page.locator(".setup").getByText("Markdown files on websites").waitFor();
      assert.equal(await page.locator(".setup p.on").count(), 2);
      await page.locator(".setup button").getByText("Allow").waitFor();
    });
  });

  describe("on the web", () => {
    const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const answers = {
      "/start.html": ["text/html", "<title>start</title><a href='docs/a.md?x=1'>a</a>"],
      "/docs/a.md": ["text/plain; charset=utf-8", "# Away\r\n\r\n![p](p.png)\r\n\r\n[next](b.md#the-end)\r\n"],
      "/docs/b.md": ["text/markdown", `${"line\n\n".repeat(80)}## The end\n`],
      "/docs/p.png": ["image/png", pixel],
      "/blob/page.md": ["text/html", "<title>a page about a file</title>"],
    };
    let server, site;
    before(async () => {
      server = createServer((q, r) => {
        const { pathname } = new URL(q.url, "http://x");
        if (pathname === "/private.md") {
          const signedIn = q.headers.cookie?.includes("who=me");
          r.writeHead(signedIn ? 200 : 403, { "content-type": "text/plain" }); return r.end(signedIn ? "# Private\n" : "no");
        }
        const a = answers[pathname];
        r.writeHead(a ? 200 : 404, { "content-type": a?.[0] ?? "text/plain" }); r.end(a?.[1] ?? "nothing here");
      });
      await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
      site = `http://127.0.0.1:${server.address().port}`;
    });
    after(() => { server.closeAllConnections(); server.close(); });
    const inEditor = (page, name) => page.waitForFunction((n) => document.title === n && Boolean(window.editor?.getText), name);

    it("draws a file to read, without the host, and follows its link to the next file", async () => {
      const page = await chrome.newPage();
      await page.goto(`${site}/start.html`);
      await page.click("a");
      await until("the editor", () => page.url().startsWith("chrome-extension:"));
      await inEditor(page, "a.md");
      await page.waitForFunction(() => [...document.images].some((i) => i.src.endsWith("/docs/p.png") && i.naturalWidth > 0));
      const was = await text(page);
      await typeAtEnd(page, "x");
      assert.equal(await text(page), was);
      assert.equal(hosts(), 0);
      await page.locator(".cm-lp-link").first().click({ modifiers: ["ControlOrMeta"] });
      await inEditor(page, "b.md");
      await page.waitForFunction(() => scrollY > 500);
      await page.close();
    });

    it("lets Back leave the file", async () => {
      const page = await chrome.newPage();
      await page.goto(`${site}/start.html`);
      await page.click("a");
      await until("the editor", () => page.url().startsWith("chrome-extension:"));
      await inEditor(page, "a.md");
      for (let i = 0; i < 2 && !page.url().endsWith("/start.html"); i++) await page.goBack();
      assert.equal(page.url(), `${site}/start.html`);
      await page.close();
    });

    it("leaves a web page whose address ends in .md, and an answer that is an error", async () => {
      const page = await chrome.newPage();
      for (const path of ["/blob/page.md", "/missing.md"]) {
        await page.goto(site + path);
        await page.waitForTimeout(200); // nothing must happen, so there is no event to wait for
        assert.equal(page.url(), site + path);
      }
      await page.close();
    });

    it("opens a file behind a sign-in", async () => {
      await chrome.addCookies([{ name: "who", value: "me", url: site, sameSite: "Lax" }]);
      const page = await chrome.newPage();
      await page.goto(`${site}/private.md`).catch(() => {});
      await until("the editor", () => page.url().startsWith("chrome-extension:"));
      await inEditor(page, "private.md");
      assert.equal(await text(page), "# Private\n");
      await page.close();
    });

    it("takes no message from another window", async () => {
      const page = await open(chrome, file("quiet.md", "mine\n"));
      await page.evaluate(() => new Promise((ok) => { postMessage({ type: "text", text: "theirs" }, "*"); setTimeout(ok, 100); }));
      assert.equal(await text(page), "mine\n");
      await page.close();
    });
  });

  it("ends the host when the page closes", async () => {
    const page = await open(chrome, file("end.md", "x\n"));
    assert.equal(hosts(), 1);
    await page.close();
    await until("no host left", () => hosts() === 0);
  });
});
