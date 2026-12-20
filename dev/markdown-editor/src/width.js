import { LEAST } from "./look.js";

/** The handle on the text's right edge. The text is centred, so a pointer that moves 40 pixels changes the width by 80.
 *  `editor` gives the editor, `done` gets the new width, and null for a double click, which goes back to the setting. */
export function widthHandle(editor, done) {
  const root = document.documentElement, grip = document.createElement("div"), label = document.createElement("div");
  grip.id = "width-handle"; grip.title = "Drag to change the width. Double-click to reset."; grip.append(document.createElement("span"));
  label.id = "width-label"; label.hidden = true;
  document.body.append(grip, label);

  const text = document.getElementById("editor");
  const inner = () => { const s = getComputedStyle(text); return text.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); };
  const room = () => document.body.clientWidth - (text.clientWidth - inner());
  let hide;
  const say = (w, stay) => {
    clearTimeout(hide);
    label.textContent = `${Math.round(w)} px`; label.hidden = false;
    if (!stay) hide = setTimeout(() => { label.hidden = true; }, 700);
  };
  // The cursor stays where it is in the text.
  grip.addEventListener("mousedown", (e) => e.preventDefault());
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (e.isTrusted) grip.setPointerCapture(e.pointerId);
    document.body.classList.add("is-resizing");
    const view = editor().editorView, x = e.clientX, from = inner();
    // The line beside the pointer stays there while the text above it gets longer or shorter.
    const at = view.posAtCoords({ x: text.getBoundingClientRect().left + 60, y: e.clientY }, false), top = view.coordsAtPos(at)?.top;
    let width = null;
    const move = (m) => {
      width = Math.round(Math.max(LEAST, Math.min(room(), from + 2 * (m.clientX - x))));
      root.style.setProperty("--page-width", `${width}px`);
      const now = view.coordsAtPos(at)?.top;
      if (top !== undefined && now !== undefined) scrollBy(0, now - top);
      say(width, true);
    };
    const end = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
      document.body.classList.remove("is-resizing");
      if (width === null) return;
      say(width);
      done(width);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
  });
  grip.addEventListener("dblclick", () => done(null));
}
