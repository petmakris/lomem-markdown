// The only thing that runs without a page: it sends a navigation to a Markdown file to the editor, and opens the setup
// page when the extension is installed or its button is clicked. Chrome starts it for these events and stops it after.
import { MARKDOWN } from "../src/text.js";

const VIEWER = chrome.runtime.getURL("viewer.html");
const viewerOf = (url) => `${VIEWER}?file=${encodeURIComponent(url)}`;

async function show(tabId, url) {
  // The tab already shows this file in the editor, so this is the Back button reaching the plain file: it stays plain, and
  // the next Back goes on. Sending it to the editor again would hold the reader here.
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || tab.url?.split("#")[0] === viewerOf(url)) return;
  chrome.tabs.update(tabId, { url: viewerOf(url) });
}

chrome.webNavigation.onBeforeNavigate.addListener(
  ({ tabId, frameId, url }) => { if (frameId === 0) show(tabId, url); },
  { url: [{ schemes: ["file"], urlMatches: "(?i)\\.(md|markdown)([?#].*)?$" }] },
);
// On the web the name is not enough: GitHub's page about a file ends in .md too. The answer says whether it is the text itself.
chrome.webRequest.onHeadersReceived.addListener(
  ({ tabId, url, method, statusCode, responseHeaders }) => {
    const header = (name) => responseHeaders.find((h) => h.name.toLowerCase() === name)?.value ?? "";
    if (tabId < 0 || method !== "GET" || statusCode !== 200 || !MARKDOWN.test(new URL(url).pathname)) return;
    if (!/^text\/(plain|markdown|x-markdown)\s*(;|$)/i.test(header("content-type")) || /^\s*attachment/i.test(header("content-disposition"))) return;
    show(tabId, url);
  },
  { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] },
  ["responseHeaders"],
);
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") chrome.tabs.create({ url: VIEWER }); });
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: VIEWER }));
