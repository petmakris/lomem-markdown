import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { buildLiveDecorations, buildSourceDecorations, calloutTone, insertLink, livePreview, markdownSupport, minimalChange, setLiveFocus, TableText, tableCells, toggleMark, wrapSelection } from '../dist/index.js';

const st = (doc, cursor = doc.length) => EditorState.create({ doc, selection: { anchor: cursor }, extensions: [markdownSupport()] });
const spans = (set) => {
  const out = [];
  set.between(0, 1e9, (from, to, d) => { out.push({ from, to, cls: d.spec.class ?? '', widget: d.spec.widget, block: !!d.spec.block, href: d.spec.attributes?.['data-href'] }); });
  return out;
};
const live = (doc, cursor, focused = true, o) => spans(buildLiveDecorations(st(doc, cursor), focused, o));
const hidden = (s) => s.filter((x) => !x.cls && x.to > x.from).map((x) => `${x.from}-${x.to}`);
const REF = { references: [{ pattern: /\b[A-Z]{2,}-\d+\b/, href: (k) => `https://example.com/${k}` }] };

describe('live view', () => {
  it('hangs a heading marker in the margin on the cursor line and hides it elsewhere', () => {
    const doc = '# Title\n\ntext';
    assert.ok(hidden(live(doc, doc.length)).includes('0-2'));
    assert.ok(live(doc, 3).some((x) => x.from === 0 && x.to === 2 && x.cls === 'cm-lp-hang'));
  });
  it('draws everything rendered without focus', () => assert.ok(hidden(live('# Title', 3, false)).includes('0-2')));
  it('styles strong text and hides its markers', () => {
    const s = live('x\n\n**bold** y', 0);
    assert.ok(s.some((x) => x.from === 3 && x.to === 11 && x.cls === 'cm-lp-strong'));
    assert.ok(hidden(s).includes('3-5') && hidden(s).includes('9-11'));
  });
  it('draws the same thing wherever the cursor is, but for a heading and a rule', () => {
    const doc = 'a **b** `c` [d](https://e.x) ~~f~~\nwrapped *line*\n\n- one\n  two\n  - [ ] t\n\n> q\n> r\n\n| A |\n|---|\n| 1 |\n\nend';
    const shape = (s) => JSON.stringify(s.filter((x) => !x.block).map((x) => [x.from, x.to, x.cls]));
    const still = shape(live(doc, 0, false));
    const under = doc.indexOf('|---|'); // the line under a header shows while it is typed
    for (let i = 0; i <= doc.length; i++) if (!(i >= under && i <= under + 5) && !(i > doc.indexOf('](') && i < doc.indexOf(') ~~') + 1)) assert.equal(shape(live(doc, i)), still, `cursor at ${i}`);
  });
  it('draws a table wherever the cursor is, also in a quote and a list item', () => {
    for (const doc of ['| A | B |\n|---|---|\n| 1 | 2 |', '> | A |\n> |---|\n> | 1 |', '- x\n\n  | A |\n  |---|\n  | 1 |', '> - x\n>\n>   | A |\n>   |---|\n>   | 1 |']) {
      for (const at of [0, doc.indexOf('|') + 2, doc.length]) {
        const t = live(doc, at).filter((x) => x.block);
        assert.equal(t.length, 1, doc);
        assert.equal(t[0].from, doc.lastIndexOf('\n', doc.indexOf('|')) + 1);
        assert.equal(t[0].widget.table.rows, 2);
      }
    }
  });
  it('draws a bare address as its site, and a link definition whole', () => {
    const s = live('see https://e.x.com/a/b?c now\n\n[r]: https://e.x.com/a', 0, false);
    assert.deepEqual(hidden(s), ['4-12', '19-25']);
    assert.ok(s.some((x) => x.cls === 'cm-lp-site' && x.from === 12 && x.to === 19));
  });
  it('gives a list item air, but not after a blank line', () => {
    const cls = (c) => live('a\n- b\n  - c\n- d\n\n- e', 0, false).filter((x) => x.cls === c).map((x) => x.from);
    assert.deepEqual([cls('cm-lp-li-gap'), cls('cm-lp-li-in')], [[2, 12], [6]]);
  });
  it('draws an indented code block as code, its lines kept and its indent hidden', () => {
    const doc = 'a\n\n    x\n    y\n\n    z\n\nb';
    for (const at of [0, doc.indexOf('y'), doc.length]) {
      const s = live(doc, at);
      assert.deepEqual(s.filter((x) => x.cls.startsWith('cm-lp-pre')).map((x) => [x.from, x.cls]),
        [[3, 'cm-lp-pre cm-lp-pre-first'], [9, 'cm-lp-pre'], [15, 'cm-lp-pre'], [16, 'cm-lp-pre cm-lp-pre-last']]);
      assert.deepEqual(hidden(s), ['3-7', '9-13', '16-20']);
      assert.ok(!s.some((x) => x.cls.startsWith('cm-lp-gap') && x.from === 15));
    }
  });
  it('draws a blank line as a gap, but in code', () => {
    const gaps = live('# T\n\na\n\n```\nx\n\ny\n```\n>\n', 0, false).filter((x) => x.cls.startsWith('cm-lp-gap')).map((x) => x.cls);
    assert.deepEqual(gaps, ['cm-lp-gap cm-lp-gap-title', 'cm-lp-gap', 'cm-lp-gap', 'cm-lp-gap']);
  });
  it('shows the language and backticks of a code block only while the cursor is in it', () => {
    const doc = 'a\n\n```js\nx\n```\n\nb', on = (at, f) => live(doc, at, f).filter((x) => /-on\b/.test(x.cls)).length;
    assert.deepEqual([on(0), on(doc.indexOf('x')), on(doc.indexOf('x'), false), on(doc.length)], [0, 3, 0, 0]);
  });
  it('labels the date or short link an item starts with, and marks its source', () => {
    const of = (doc, c) => live(doc, 0, false).filter((x) => x.cls === c).map((x) => doc.slice(x.from, x.to));
    const doc = '- [14 Sep](a.md): back. *log, radio*\n- **[15 Sep](b.md)**: x\n- About 1–3 Oct: y *z* w\n- Note: n\n- [Office](c.md)\n- see [9 Oct](d.md): q\n- at 10:30 we left\n\n14 Sep: no item. *e*';
    assert.deepEqual(of(doc, 'cm-lp-label'), ['14 Sep', '15 Sep', 'About 1–3 Oct']);
    assert.deepEqual(of(doc, 'cm-lp-source'), ['*log, radio*']);
  });
  it('marks quoted words, also in a link and over a wrapped line, but not in code or an address', () => {
    const doc = 'He said "not\nnow" and [a "way too" b](https://e.x "t"), `"c"`, 5" wide, “so”, «là», the "**big** one". No "open', s = live(doc, 0, false);
    assert.deepEqual(s.filter((x) => x.cls === 'cm-lp-quote').map((x) => doc.slice(x.from, x.to)), ['"not\nnow"', '"way too"', '“so”', '«là»', '"**big** one"']);
  });
  const F = { renderFormula: () => null, renderDiagram: () => null };
  const codes = (doc, at = 0, focused = false) => live(doc, at, focused, F).filter((x) => x.widget?.code !== undefined).map((x) => [x.widget.kind, x.widget.code]);
  it('draws formulas, and leaves prices and code alone', () => {
    assert.deepEqual(codes('so $a_1 \\cdot b_1$ is, `$x$` costs $5 and $6, $ no $, a $$y$$ in it'), [['formula', 'a_1 \\cdot b_1'], ['formula', 'y']]);
    assert.deepEqual(codes('a\n\n$$\nx = 1\n+ 2\n$$\n\nb'), [['block', '\nx = 1\n+ 2\n']]);
    assert.deepEqual(codes('so $ab$ is', 5, true), []); // typed in
    assert.equal(live('so $ab$ is', 0, false).filter((x) => x.widget).length, 0); // no renderer
  });
  it('draws a diagram from a finished block only', () => {
    assert.deepEqual(codes('```mermaid\na-->b\n```\n'), [['diagram', 'a-->b']]);
    assert.deepEqual([codes('```mermaid\na-->b'), codes('```mermaid\n\n```'), codes('```js\na\n```')], [[], [], []]);
  });
  it('numbers footnotes by their place in the text, and leaves one without a note as it is', () => {
    const doc = 'One[^b], two[^a], none[^c], one[^b].\n\n[^a]: The "first"\nline.\n[^b]: Second.\n', s = live(doc, 0, false);
    assert.deepEqual(s.filter((x) => x.cls === 'cm-lp-note').map((x) => doc.slice(x.from, x.to)), ['[^b]', '[^a]', '[^b]']);
    assert.deepEqual(s.filter((x) => x.cls === 'cm-lp-note-n').map((x) => doc.slice(x.from, x.to)), ['[^a]: ', '[^b]: ']);
    assert.ok(hidden(s).length); // the note's wrapped line is joined
  });
  it('folds a details part, and opens it in print', () => {
    const doc = 'x\n\n<details>\n<summary>Rules</summary>\n\n- **a**\n\n</details>\n\ny', shut = live(doc, 0, false), name = doc.indexOf('Rules') + 5, end = doc.indexOf('\n\ny');
    assert.ok(hidden(shut).includes(`${name}-${end}`) && !shut.some((x) => x.cls === 'cm-lp-strong'));
    const open = live(doc, 0, false, { unfold: true });
    assert.ok(open.some((x) => x.cls === 'cm-lp-strong') && !hidden(open).includes(`${name}-${end}`));
  });
  it('gives every line of a quote its tone', () => {
    assert.equal(live('> ## ⛔ Blocked\n>\n> body', 0, false).filter((x) => x.cls.includes('cm-lp-bq--stop')).length, 3);
  });
  it('closes a quote on the line that is drawn last', () => {
    const end = (doc, at, focused) => live(doc, at, focused).filter((x) => x.cls === 'cm-lp-bq-last').map((x) => x.from);
    assert.deepEqual(end('> a\n> b\n> c', 0, false), [0]);
  });
  it('draws the name of a GitHub alert on its own line', () => {
    const s = live('> [!WARNING]\n> text', 0, false);
    assert.equal(s.find((x) => x.widget?.cls === 'cm-lp-alert').widget.text, 'Warning');
    assert.ok(!hidden(s).includes('12-15'));
  });
  it('joins a hard-wrapped paragraph, also through quote markers', () => {
    assert.ok(hidden(live('first line\nsecond line', 0, false)).includes('10-11'));
    assert.ok(hidden(live('> first\n> second', 0, false)).includes('7-10'));
  });
  it('keeps a hard break of the document', () => {
    assert.ok(!hidden(live('first  \nsecond', 0, false)).includes('7-8'));
    assert.ok(!hidden(live('first\\\nsecond', 0, false)).includes('6-7'));
  });
  it('keeps a wrapped paragraph joined under the cursor, and shows a break that was just typed', () => {
    for (const at of [3, 14]) assert.ok(hidden(live('first line\nsecond line', at)).includes('10-11'));
    let s = EditorState.create({ doc: 'one two\nthree', extensions: [livePreview()] });
    s = s.update({ changes: { from: 3, insert: '\n' }, selection: { anchor: 4 }, userEvent: 'input' }).state;
    s = s.update({ selection: { anchor: 12 } }).state;
    const h = hidden(s.facet(EditorView.decorations).filter((d) => typeof d !== 'function').flatMap(spans));
    assert.ok(!h.includes('3-4') && h.includes('8-9'), String(h));
  });
  it('marks references with their address', () => {
    assert.ok(live('see ABC-278 now', 0, false, REF).some((x) => x.from === 4 && x.to === 11 && x.cls === 'cm-lp-ref' && x.href === 'https://example.com/ABC-278'));
    assert.ok(!live('see ABC-278 now', 0, false).some((x) => x.cls === 'cm-lp-ref'));
  });
  it('reads front matter as front matter, not as a rule and a heading', () => {
    const s = live('---\nname: x\n---\n\n# T\n', 0, false);
    assert.equal(s.filter((x) => x.cls.includes('cm-lp-fm')).length, 3);
    assert.equal(s.filter((x) => x.cls.includes('cm-lp-h1')).length, 1);
    assert.ok(!s.some((x) => x.cls.includes('cm-lp-h2')));
  });
  it('draws a checkbox for a task and no bullet', () => {
    const s = live('- [x] done\n- [ ] open\n\nx', 23);
    assert.deepEqual(s.filter((x) => x.widget && 'on' in x.widget).map((x) => [x.from, x.widget.on]), [[2, true], [13, false]]);
    assert.ok(!s.some((x) => x.widget?.text === '•'));
  });
  it('draws an image only when the host resolves it', () => {
    const o = { resolveImage: (s) => (s.startsWith('a') ? `x:${s}` : null) };
    assert.equal(live('![alt](a.png)\n\nx', 16, true, o).find((x) => x.widget).widget.src, 'x:a.png');
    assert.ok(!live('![alt](b.png)\n\nx', 16, true, o).some((x) => x.widget));
  });
  it('draws a block of HTML that only lays out text, and leaves any other as code', () => {
    const html = '<p align="center">\n  <img src="a.png" width="80%">\n</p>';
    assert.deepEqual(codes(`a\n\n${html}\n\nb`), [['html', html]]);
    for (const no of ['<script>x</script>', '<p><style>p{}</style>a</p>', '<iframe src="x"></iframe>', '<form><input></form>', '<p><!-- x -->a</p>', '<p>a <b', '<svg><a>x</a></svg>', '<div align="center">'])
      assert.deepEqual(codes(`a\n\n${no}\n\nb`), [], no);
    assert.deepEqual(codes(`> ${html.replaceAll('\n', '\n> ')}\n`), []); // in a quote the marks are between its lines
    assert.deepEqual(codes(`a\n\n${html}\n\nb`, 12, true), []); // typed in
  });
  it('hides a tag that only wraps what follows from a reader, and shows it to a writer', () => {
    const doc = '<div align="center">\n\n# T\n\n</div>';
    const of = (readOnly) => EditorState.create({ doc, extensions: [livePreview(), EditorState.readOnly.of(readOnly)] }).facet(EditorView.decorations).filter((d) => typeof d !== 'function').flatMap(spans).filter((x) => x.block).length;
    assert.deepEqual([of(true), of(false)], [2, 0]);
  });
  it('draws an img tag in a sentence', () => {
    const w = live("a <img alt='x y' src='a.png' width=20> b", 0, false, { resolveImage: (s) => s }).find((x) => x.widget).widget;
    assert.deepEqual([w.src, w.alt, w.width], ['a.png', 'x y', '20']);
  });
  it('never changes the document, and never fails, wherever the cursor is', () => {
    const doc = '---\na: 1\n---\n# T\n\nS\n===\n\n> ⛔ x\n> y\n> - z\n>\n> | q |\n> |---|\n\n| a \\| b |\n|---|\n| b |\n\n- **k** AB-1 [l\nm](https://e.x)\n  - [ ] t\n    more\n1. n ~~o~~ ![i](a.png)\n\n```js\nlet a = 1\n```\n[r]: https://e.x\n***\n<b>h</b> <img src=a.png>\n\n<p>\n<img src="a.png">\n</p>\n\n<div>\n\nx';
    let s = EditorState.create({ doc, extensions: [livePreview({ ...REF, resolveImage: (x) => x })] });
    s = s.update({ effects: setLiveFocus.of(true) }).state;
    for (let pos = 0; pos <= doc.length; pos++) s = s.update({ selection: { anchor: pos } }).state;
    assert.equal(s.doc.toString(), doc);
  });
  it('hangs the marker when focus is announced after a switch', () => {
    const mode = new Compartment();
    let s = EditorState.create({ doc: '# Title\n\ntext', selection: { anchor: 3 }, extensions: [mode.of([])] });
    s = s.update({ effects: mode.reconfigure(livePreview()) }).state;
    s = s.update({ effects: setLiveFocus.of(true) }).state;
    const all = s.facet(EditorView.decorations).filter((d) => typeof d !== 'function').flatMap(spans);
    assert.ok(all.some((x) => x.cls === 'cm-lp-hang'));
  });
});

describe('source view', () => {
  const classes = (doc, o) => spans(buildSourceDecorations(st(doc), o)).map((x) => x.cls);
  it('tints every line of a callout', () => assert.equal(classes('> ⚠️ careful\n> more').filter((c) => c.includes('--warn')).length, 2));
  it('leaves a quotation plain', () => assert.ok(classes('> just a quote').includes('cm-src-bq cm-src-bq--plain')));
  it('bands h1 and h2', () => assert.equal(classes('# A\n\n## B\n\n### C').filter((c) => c === 'cm-src-hline').length, 2));
  it('marks table lines and references', () => {
    assert.equal(classes('| a |\n|---|\n| b |').filter((c) => c === 'cm-src-table').length, 3);
    assert.ok(classes('see ABC-688.', REF).includes('cm-src-ref'));
  });
});

describe('text', () => {
  const run = (cmd, doc, from, to) => {
    let state = EditorState.create({ doc, selection: { anchor: from, head: to } });
    cmd({ state, dispatch: (tr) => { state = tr.state; } });
    const r = state.selection.main;
    return [state.doc.toString(), state.sliceDoc(r.from, r.to)];
  };
  it('wraps the selection and keeps it selected', () => assert.deepEqual(run(wrapSelection('**', 'bold'), 'make this loud', 5, 9), ['make **this** loud', 'this']));
  it('inserts a selected placeholder', () => assert.deepEqual(run(wrapSelection('`', 'code'), 'a  b', 2, 2), ['a `code` b', 'code']));
  it('makes a link and selects its url', () => assert.deepEqual(run(insertLink, 'see docs here', 4, 8), ['see [docs](https://) here', 'https://']));
  it('finds the smallest change', () => {
    assert.deepEqual(minimalChange('abc', 'abcdef'), { from: 3, to: 3, insert: 'def' });
    assert.deepEqual(minimalChange('one two three', 'one 2 three'), { from: 4, to: 7, insert: '2' });
    assert.equal(minimalChange('same', 'same'), null);
  });
  it('splits table cells at every pipe that is not escaped', () => {
    assert.deepEqual(tableCells('| a \\| b | `c` | |'), ['a | b', '`c`', '']);
    assert.deepEqual(tableCells('> a | b'), ['a', 'b']);
  });
  it('takes a mark away when the selection is in it', () => {
    const t = (doc, from, to) => { let state = EditorState.create({ doc, selection: { anchor: from, head: to }, extensions: [markdownSupport()] }); toggleMark('**', 'bold')({ state, dispatch: (tr) => { state = tr.state; } }); return state.doc.toString(); };
    assert.equal(t('a **b c** d', 5, 5), 'a b c d');
    assert.equal(t('a **b c** d', 4, 7), 'a b c d');
    assert.equal(t('a b c d', 2, 5), 'a **b c** d');
  });
  it('reads GitHub alerts and markers', () => {
    assert.equal(calloutTone('> [!WARNING]\n> x'), 'warn');
    assert.equal(calloutTone('> ✅ done'), 'ok');
    assert.equal(calloutTone('> plain'), null);
  });
});

describe('table edits', () => {
  const apply = (src, f) => EditorState.create({ doc: src }).update({ changes: f(new TableText(src)) }).state.doc.toString();
  const T = '| a | b |\n|---|:-:|\n| 1 | 2 |';
  it('writes one cell and leaves the rest of the line', () => {
    assert.equal(apply('|  a|b |\n|---|---|\n|  1|2 |', (t) => t.write(1, 0, 'x | y')), '|  a|b |\n|---|---|\n|  x \\| y|2 |');
    assert.equal(apply('| a | b |\n|---|---|\n|  | 2 |', (t) => t.write(1, 0, 'x')), '| a | b |\n|---|---|\n| x | 2 |');
    assert.equal(apply('| a | b | c |\n|---|---|---|\n| 1 |', (t) => t.write(1, 2, 'x')), '| a | b | c |\n|---|---|---|\n| 1 |  | x |');
    assert.equal(apply(T, (t) => t.write(1, 1, '')), '| a | b |\n|---|:-:|\n| 1 |  |');
  });
  it('adds and removes rows, with what stands before them', () => {
    const q = '>   | a |\n>   |---|\n>   | 1 |';
    assert.equal(apply(q, (t) => t.addRow(0)), '>   | a |\n>   |---|\n>   |  |\n>   | 1 |');
    assert.equal(apply(T, (t) => t.addRow(1)), `${T}\n|  |  |`);
    assert.equal(apply(T, (t) => t.removeRow(1)), '| a | b |\n|---|:-:|');
    assert.equal(apply(T, (t) => t.removeRow(0)), T);
  });
  it('adds and removes columns, and the result is still a table', () => {
    for (const src of [T, 'a | b\n---|---\n1 | 2', '  | a | b\n  |---|---\n  | 1 | 2']) {
      const cells = (d) => { const s = spans(buildLiveDecorations(st(d), false)).find((x) => x.block); assert.ok(s, d); const t = s.widget.table; return [0, 1].map((r) => Array.from({ length: t.columns }, (_, c) => t.text(r, c))); };
      assert.deepEqual(cells(apply(src, (t) => t.addColumn(0))), [['a', '', 'b'], ['1', '', '2']]);
      assert.deepEqual(cells(apply(src, (t) => t.addColumn(1))), [['a', 'b', ''], ['1', '2', '']]);
      assert.deepEqual(cells(apply(src, (t) => t.removeColumn(0))), [['b'], ['2']]);
      assert.deepEqual(cells(apply(src, (t) => t.removeColumn(1))), [['a'], ['1']]);
    }
  });
  it('finds the cell of a place in the text', () => {
    assert.deepEqual(new TableText(T).at(T.indexOf('2')), { row: 1, col: 1, offset: 0 });
    assert.deepEqual(new TableText(T).at(T.indexOf('---')), { row: 1, col: 0, offset: 0 });
  });
});
