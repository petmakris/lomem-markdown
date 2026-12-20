import type { StateCommand } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';

/**
 * Markdown formatting as plain text edits. Nothing here parses: bold puts `**`
 * either side of the selection and leaves the words selected, as typing it would.
 */
export function wrapSelection(marker: string, placeholder: string): StateCommand {
  return ({ state, dispatch }) => {
    const r = state.selection.main;
    const text = state.sliceDoc(r.from, r.to) || placeholder;
    const start = r.from + marker.length;
    dispatch(state.update({
      changes: { from: r.from, to: r.to, insert: marker + text + marker },
      selection: { anchor: start, head: start + text.length },
      userEvent: 'input.format',
    }));
    return true;
  };
}

const NODES: Record<string, string> = { '**': 'StrongEmphasis', '*': 'Emphasis', '`': 'InlineCode', '~~': 'Strikethrough' };

/** Puts the marker round the selection, or takes it away when the selection is already inside one. */
export function toggleMark(marker: string, placeholder: string): StateCommand {
  const wrap = wrapSelection(marker, placeholder);
  return (target) => {
    const { state, dispatch } = target, r = state.selection.main;
    for (const side of [1, -1] as const) {
      for (let n: SyntaxNode | null = syntaxTree(state).resolveInner(side > 0 ? r.from : r.to, side); n; n = n.parent) {
        if (n.name !== NODES[marker] || n.from > r.from || n.to < r.to) continue;
        const a = n.firstChild!, b = n.lastChild!;
        dispatch(state.update({ changes: [{ from: a.from, to: a.to }, { from: b.from, to: b.to }], userEvent: 'input.format' }));
        return true;
      }
    }
    return wrap(target);
  };
}

/** `[selection](https://)`, with the url selected so the next keystrokes replace it. */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  const r = state.selection.main;
  const text = state.sliceDoc(r.from, r.to) || 'text';
  const url = 'https://';
  const at = r.from + text.length + 3;
  dispatch(state.update({
    changes: { from: r.from, to: r.to, insert: `[${text}](${url})` },
    selection: { anchor: at, head: at + url.length },
    userEvent: 'input.format',
  }));
  return true;
};

export interface TextChange { from: number; to: number; insert: string }

/**
 * The smallest single edit that turns `from` into `to`. Text that arrives from
 * outside the editor lands where it changed, and the cursor elsewhere stays put.
 */
export function minimalChange(from: string, to: string): TextChange | null {
  if (from === to) return null;
  let start = 0;
  const max = Math.min(from.length, to.length);
  while (start < max && from[start] === to[start]) start++;
  let endA = from.length, endB = to.length;
  while (endA > start && endB > start && from[endA - 1] === to[endB - 1]) { endA--; endB--; }
  return { from: start, to: endA, insert: to.slice(start, endB) };
}
