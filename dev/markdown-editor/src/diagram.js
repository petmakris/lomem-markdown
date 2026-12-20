// Draws the code of a ```mermaid block, in the colours and the font of the page. It is large, so it loads only with a document that has one.
import mermaid from "mermaid";

let count = 0;
export async function renderDiagram(code) {
  const page = document.querySelector(".lm"), css = getComputedStyle(page), dark = !!page.closest(".lm-dark"), v = (name) => css.getPropertyValue(name).trim();
  mermaid.initialize({
    startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: "base",
    fontFamily: css.fontFamily, flowchart: { nodeSpacing: 32, rankSpacing: 38, padding: 10 },
    themeVariables: {
      darkMode: dark, fontFamily: css.fontFamily, fontSize: "15px", background: dark ? "#1d2026" : "#ffffff",
      primaryColor: dark ? "#26334d" : "#edf2fe", primaryBorderColor: dark ? "#5b7fc7" : "#a9bff0", primaryTextColor: v("--lm-text"),
      secondaryColor: dark ? "#2b3038" : "#f3f4f6", tertiaryColor: dark ? "#23272e" : "#f8f9fb", lineColor: v("--lm-muted"), textColor: v("--lm-body"),
      edgeLabelBackground: dark ? "#1d2026" : "#ffffff",
    },
  });
  const { svg } = await mermaid.render(`diagram-${++count}`, code.trim());
  const box = document.createElement("div");
  box.innerHTML = svg;
  return box.querySelector("svg");
}
