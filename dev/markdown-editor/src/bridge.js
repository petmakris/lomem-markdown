// Gives the page of the editor the same two ends in IntelliJ that it has in VS Code: a way to send a message, and the
// messages it gets. `toIde` is made by the plugin (Page.kt), which calls `fromIde`.
import { readLink } from "./text.js";

window.acquireVsCodeApi = () => ({ postMessage: (m) => window.toIde(JSON.stringify(m.type === "open" ? { type: "open", ...readLink(m.href) } : m)) });

const does = {
  /** VS Code gives its page the theme as variables and a class. */
  theme({ dark, colors }) {
    for (const [name, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${name}`, value);
    document.body.classList.toggle("vscode-dark", dark);
    document.body.classList.toggle("vscode-light", !dark);
  },
  /** A key the IDE would have taken for itself. */
  key({ key, code, keyCode, meta, ctrl }) {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, code, keyCode, metaKey: meta, ctrlKey: ctrl, bubbles: true, cancelable: true }));
  },
};
window.fromIde = (m) => { if (does[m.type]) does[m.type](m); else window.dispatchEvent(new MessageEvent("message", { data: m })); };
