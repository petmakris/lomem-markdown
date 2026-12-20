// Draws a formula in the letters of LaTeX (Computer Modern), which KaTeX brings with it.
import katex from "katex";
import "katex/dist/katex.css";
import "./formula.css";

export function renderFormula(tex, block) {
  const box = document.createElement("span");
  katex.render(tex.trim(), box, { displayMode: block, output: "html", throwOnError: true, trust: false, maxExpand: 500 });
  const drawn = box.firstElementChild;
  drawn.setAttribute("role", "img");
  drawn.setAttribute("aria-label", tex.trim());
  return drawn;
}
