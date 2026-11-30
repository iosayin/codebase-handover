import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHtml, orderDocuments, rewriteDocLinks } from '../src/build.mjs';

const docs = [
  { file: '00-scope.md', text: '# Demo guide\n\nRead the [map](01-system-map.md) and [orders](chapters/01-orders.md#data).\n\n![x](https://example.com/x.png)' },
  { file: '01-system-map.md', text: '# System map\n\n```mermaid\nflowchart LR\n a-->b\n```\n' },
  { file: 'chapters/01-orders.md', text: '# Orders\n\n## Data\n\nBack to [scope](../00-scope.md).\n\n<script>alert(1)</script>' },
];

// Tags and CSS that would make the browser fetch something.
const EXTERNAL = [/<script[^>]+src=/i, /<link\b/i, /<img\b/i, /<iframe\b/i, /<object\b/i, /<embed\b/i, /<video\b/i, /<audio\b/i, /<source\b/i, /@import/i, /url\(/i];

test('build output is self-contained', () => {
  const html = buildHtml(docs);
  for (const re of EXTERNAL) assert.doesNotMatch(html, re, `unexpected ${re}`);
  assert.match(html, /<title>Demo guide<\/title>/);
  assert.match(html, /prefers-color-scheme: dark/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /id="q" type="search"/);
});

test('raw HTML from documents is escaped', () => {
  const html = buildHtml(docs);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('links between bundled documents point inside the page', () => {
  const html = buildHtml(docs);
  assert.match(html, /href="#doc-01-system-map"/);
  assert.match(html, /href="#doc-chapters-01-orders"/);
  assert.match(html, /href="#doc-00-scope"/);
  assert.equal(rewriteDocLinks('<a href="missing.md">x</a>', '00-scope.md', new Map()), '<a href="missing.md">x</a>');
});

test('table of contents lists documents and their headings', () => {
  const html = buildHtml(docs);
  assert.match(html, /<a class="doc-link" href="#doc-chapters-01-orders">Orders<\/a><ul><li class="l2"><a href="#doc-chapters-01-orders--data">Data<\/a>/);
});

test('mermaid: code block by default, script only when asked', () => {
  const plain = buildHtml(docs);
  assert.match(plain, /class="language-mermaid"/);
  assert.doesNotMatch(plain, /mermaid\.initialize/);
  const inline = buildHtml(docs, { mermaid: { inline: 'window.mermaid={initialize(){}};</script><b>' } });
  assert.match(inline, /<pre class="mermaid">/);
  assert.match(inline, /<\\\/script><b>/);
  for (const re of EXTERNAL) assert.doesNotMatch(inline, re);
  const remote = buildHtml(docs, { mermaid: { src: 'https://cdn.example.com/mermaid.js' } });
  assert.match(remote, /<script src="https:\/\/cdn\.example\.com\/mermaid\.js"><\/script>/);
});

test('documents are ordered: root files, then chapters, inventory last', () => {
  assert.deepEqual(orderDocuments(['inventory.md', 'chapters/02-b.md', 'questions-for-previous-team.md', '00-scope.md', 'chapters/01-a.md']), [
    '00-scope.md',
    'questions-for-previous-team.md',
    'chapters/01-a.md',
    'chapters/02-b.md',
    'inventory.md',
  ]);
});
