import type { Extension } from '@codemirror/state';
import type { LanguageDescription } from '@codemirror/language';

/** The tone of a callout: a blockquote that starts with a marker. */
export type CalloutTone = 'stop' | 'warn' | 'ok' | 'info';

/** A piece of text that reads as a reference, such as a ticket key. */
export interface Reference {
  /** Every match is marked. */
  pattern: RegExp;
  /** Where a match goes on ⌘-click. Without it the match is only coloured. */
  href?: (match: string) => string | null;
}

export interface MarkdownOptions {
  /** The tone of a blockquote from its text, or null for a plain quotation. */
  calloutTone?: (text: string) => CalloutTone | null;
  references?: Reference[];
  /** Languages for fenced code, e.g. `languages` of `@codemirror/language-data`. */
  codeLanguages?: readonly LanguageDescription[];
  /** The address an image is loaded from. Images are drawn only when this is given. */
  resolveImage?: (src: string) => string | null;
  /** Draws a formula written in TeX between `$` or `$$`. Without it a formula stays text. An error it throws is shown on the formula. */
  renderFormula?: (tex: string, block: boolean) => Element;
  /** Draws the code of a ```mermaid block. Without it the block stays code. */
  renderDiagram?: (code: string) => Promise<Element>;
  /** Draws every `<details>` part open, for a page that is printed. */
  unfold?: boolean;
  /** Opens a link. The default opens web and mail addresses in a new tab. */
  openLink?: (href: string) => void;
}

/** ⛔ or 🔴 stop, ⚠️ warn, ✅ ok, ℹ️ info, and GitHub's `[!NOTE]` family, read from the first 120 characters. */
export function calloutTone(text: string): CalloutTone | null {
  const head = text.slice(0, 120);
  const named = /^\s*>\s*\[!(\w+)\]/.exec(head)?.[1].toUpperCase();
  if (named === 'CAUTION') return 'stop';
  if (named === 'WARNING' || named === 'IMPORTANT') return 'warn';
  if (named === 'TIP') return 'ok';
  if (named === 'NOTE') return 'info';
  if (head.includes('⛔') || head.includes('🔴')) return 'stop';
  if (head.includes('⚠')) return 'warn';
  if (head.includes('✅')) return 'ok';
  if (head.includes('ℹ')) return 'info';
  return null;
}

const QUOTE = /(?<![\p{L}\p{N}"])"(?=[^\s"])[^"]{0,600}?[^\s"]"(?![\p{L}\p{N}"])|“[^“”]{1,600}”|„[^„“”]{1,600}[“”]|«[^«»]{1,600}»/gu;
/** The places of quoted words in a text, with their quotation marks. A lone mark, as in 5" wide, is none. */
export function quotes(text: string): [from: number, to: number][] {
  return [...text.matchAll(QUOTE)].map((m) => [m.index, m.index + m[0].length]);
}

/** Only web and mail addresses open: a document can hold a `javascript:` link. */
export function openInNewTab(href: string) {
  if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank', 'noopener');
}

/** Calls `fn` for each match, on a copy of the pattern so the caller's `lastIndex` is untouched. */
export function eachReference(text: string, refs: Reference[] | undefined, fn: (from: number, to: number, href: string | null) => void) {
  for (const r of refs ?? []) {
    const re = new RegExp(r.pattern.source, r.pattern.flags.replace(/[gy]/g, '') + 'g');
    for (const m of text.matchAll(re)) if (m[0]) fn(m.index, m.index + m[0].length, r.href?.(m[0]) ?? null);
  }
}

export type { Extension };
