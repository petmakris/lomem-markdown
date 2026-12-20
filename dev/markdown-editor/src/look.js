// The look of the text: width, size and fonts. The values it starts with are in look.json, which IntelliJ reads too.
// package.json repeats two of them, because VS Code reads its settings there, and a test compares them.
import DEFAULTS from "./look.json" with { type: "json" };

/** Narrower than this the text cannot get. */
export const LEAST = 400;

/** A look with nothing missing: what is absent, empty or out of range gets the value it starts with. */
export function wholeLook(look) {
  const l = look && typeof look === "object" ? look : {};
  const number = (v, least, most, other) => (Number(v) >= least && Number(v) <= most ? Number(v) : other);
  const font = (v, other) => (typeof v === "string" && v.trim() ? v : other);
  return { width: number(l.width, LEAST, 10000, DEFAULTS.width), size: number(l.size, 8, 40, DEFAULTS.size), font: font(l.font, DEFAULTS.font), mono: font(l.mono, DEFAULTS.mono) };
}

/** Gives the look to the stylesheet, on the screen and on paper. */
export function showLook(look) {
  const l = wholeLook(look), s = document.documentElement.style;
  s.setProperty("--page-width", `${l.width}px`);
  s.setProperty("--page-size", `${l.size}px`);
  s.setProperty("--page-font", l.font);
  s.setProperty("--page-mono", l.mono);
  return l;
}
