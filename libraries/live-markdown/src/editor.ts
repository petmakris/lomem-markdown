import { Annotation, Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { foldKeymap } from '@codemirror/language';
import { livePreview, setLiveFocus } from './live.js';
import { sourceView } from './source.js';
import { insertLink, minimalChange, toggleMark } from './commands.js';
import type { MarkdownOptions } from './options.js';

export type MarkdownView = 'live' | 'source';

export interface EditorOptions extends MarkdownOptions {
  parent: HTMLElement;
  doc?: string;
  view?: MarkdownView;
  readOnly?: boolean;
  autoFocus?: boolean;
  /** The text after an edit made in the editor. Text set with `setText` does not come back here. */
  onChange?: (text: string) => void;
  /** ⌘S. Without it the key is left to the page. */
  onSave?: () => void;
  /** Escape. Without it the key is left to the page. */
  onDone?: () => void;
  /** ⌘/ was pressed. Without it the editor switches the view itself. */
  onToggleView?: () => void;
  /** Own undo history. Off for a host that keeps one itself. */
  history?: boolean;
  /** Extra CodeMirror extensions, before the editor's own keys. */
  extensions?: Extension;
}

export interface MarkdownEditor {
  readonly editorView: EditorView;
  readonly view: MarkdownView;
  getText(): string;
  /** Replaces the text with the smallest edit, so the cursor and the scroll stay. */
  setText(text: string): void;
  /** Live and source are one editor: the cursor, the selection and undo survive the switch. */
  setView(view: MarkdownView): void;
  setReadOnly(readOnly: boolean): void;
  focus(): void;
  /** Puts the cursor on a line, counted from 1, and scrolls it into view. */
  scrollToLine(line: number): void;
  destroy(): void;
}

const fromOutside = Annotation.define<boolean>();

export function createEditor(o: EditorOptions): MarkdownEditor {
  const mode = new Compartment(), locked = new Compartment();
  let view: MarkdownView = o.view ?? 'live';
  const modeOf = (v: MarkdownView) => (v === 'live' ? livePreview(o) : sourceView(o));
  const lockOf = (on: boolean) => [EditorState.readOnly.of(on), EditorView.editable.of(!on)];
  const classes = () => {
    o.parent.classList.add('lm');
    o.parent.classList.toggle('lm--live', view === 'live');
    o.parent.classList.toggle('lm--source', view === 'source');
  };
  const call = (name: 'onSave' | 'onDone') => () => { if (!o[name]) return false; o[name]!(); return true; };

  classes();
  const cm = new EditorView({
    parent: o.parent,
    state: EditorState.create({
      doc: o.doc ?? '',
      extensions: [
        o.extensions ?? [],
        mode.of(modeOf(view)),
        locked.of(lockOf(o.readOnly ?? false)),
        o.history === false ? [] : [history(), keymap.of(historyKeymap)],
        drawSelection(),
        EditorView.lineWrapping,
        keymap.of([
          { key: 'Mod-b', run: toggleMark('**', 'bold') },
          { key: 'Mod-i', run: toggleMark('*', 'italic') },
          { key: 'Mod-e', run: toggleMark('`', 'code') },
          { key: 'Mod-k', run: insertLink },
          { key: 'Mod-s', run: call('onSave') },
          { key: 'Mod-/', run: () => { if (o.onToggleView) o.onToggleView(); else api.setView(view === 'live' ? 'source' : 'live'); return true; } },
          { key: 'Escape', run: call('onDone') },
          ...foldKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && u.transactions.some((t) => t.docChanged && !t.annotation(fromOutside))) o.onChange?.(u.state.doc.toString());
        }),
      ],
    }),
  });
  // A key the editor handled is the editor's: it does not go on to the page's own shortcuts.
  const keep = (e: KeyboardEvent) => { if (e.defaultPrevented) e.stopPropagation(); };
  o.parent.addEventListener('keydown', keep);

  const api: MarkdownEditor = {
    editorView: cm,
    get view() { return view; },
    getText: () => cm.state.doc.toString(),
    setText(text) {
      const change = minimalChange(cm.state.doc.toString(), text.replace(/\r\n?/g, '\n'));
      if (change) cm.dispatch({ changes: change, annotations: fromOutside.of(true) });
    },
    setView(next) {
      if (next === view) return;
      view = next;
      classes();
      cm.dispatch({ effects: mode.reconfigure(modeOf(view)) });
      if (view === 'live') cm.dispatch({ effects: setLiveFocus.of(cm.hasFocus) });
    },
    setReadOnly(on) { cm.dispatch({ effects: locked.reconfigure(lockOf(on)) }); },
    focus: () => cm.focus(),
    scrollToLine(line) {
      const pos = cm.state.doc.line(Math.min(Math.max(line, 1), cm.state.doc.lines)).from;
      cm.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 160 }) });
      cm.focus();
    },
    destroy() {
      o.parent.removeEventListener('keydown', keep);
      o.parent.classList.remove('lm', 'lm--live', 'lm--source');
      cm.destroy();
    },
  };
  if (o.autoFocus) cm.focus();
  return api;
}
