import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderInline, renderMarkdown, safeUrl } from '../src/markdown.mjs';

test('escapes raw HTML in text, code spans and code blocks', () => {
  assert.equal(renderInline('<script>alert(1)</script> & "q"'), '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;');
  assert.equal(renderInline('`<b>` x'), '<code>&lt;b&gt;</code> x');
  const html = renderMarkdown('```html\n<img src=x onerror=alert(1)>\n```');
  assert.equal(html, '<pre><code class="language-html">&lt;img src=x onerror=alert(1)&gt;</code></pre>');
});

test('emphasis, strike, code and links', () => {
  assert.equal(renderInline('**bold** and *it* and _it2_ and ~~old~~'), '<strong>bold</strong> and <em>it</em> and <em>it2</em> and <del>old</del>');
  assert.equal(renderInline('snake_case_name stays'), 'snake_case_name stays');
  assert.equal(renderInline('[docs](https://example.com/a?b=1&c=2)'), '<a href="https://example.com/a?b=1&amp;c=2">docs</a>');
  assert.equal(renderInline('[**x** `y`](a.md)'), '<a href="a.md"><strong>x</strong> <code>y</code></a>');
  assert.equal(renderInline('\\*not em\\*'), '*not em*');
  assert.equal(renderInline('`a*b*c` *d*'), '<code>a*b*c</code> <em>d</em>');
});

test('unsafe link schemes are neutralised, attributes cannot be broken out of', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl(' JaVa\tScRiPt:alert(1)'), '#');
  assert.equal(safeUrl('data:text/html,x'), '#');
  assert.equal(safeUrl('https://example.com'), 'https://example.com');
  assert.equal(safeUrl('../a.md#x'), '../a.md#x');
  assert.equal(renderInline('[x](javascript:alert(1))'), '<a href="#">x</a>');
  assert.equal(renderInline('[x](a"onmouseover="b)'), '<a href="a&quot;onmouseover=&quot;b">x</a>');
});

test('images become links, so nothing external is loaded', () => {
  assert.equal(renderInline('![diagram](https://example.com/d.png)'), '<a href="https://example.com/d.png">diagram (image)</a>');
});

test('headings get unique ids and are reported', () => {
  const seen = [];
  const html = renderMarkdown('# Title\n## Data\n## Data\n### `cancel_order` <x>', { onHeading: (h) => seen.push(h) });
  assert.match(html, /<h1 id="title">Title<\/h1>/);
  assert.match(html, /<h2 id="data">Data<\/h2>\n<h2 id="data-1">Data<\/h2>/);
  assert.match(html, /<h3 id="cancel_order-x"><code>cancel_order<\/code> &lt;x&gt;<\/h3>/);
  assert.deepEqual(seen.map((h) => h.level), [1, 2, 2, 3]);
});

test('lists: unordered, ordered with start, nested', () => {
  const html = renderMarkdown('- a\n- b\n  - b1\n  - b2\n- c\n\n3. x\n4. y');
  assert.equal(
    html,
    '<ul>\n<li>a</li>\n<li>b\n<ul>\n<li>b1</li>\n<li>b2</li>\n</ul></li>\n<li>c</li>\n</ul>\n<ol start="3">\n<li>x</li>\n<li>y</li>\n</ol>',
  );
});

test('tables with alignment, escaped pipes and pipes inside code', () => {
  const html = renderMarkdown('| A | B |\n| :-- | --: |\n| `a|b` | c \\| d |');
  assert.match(html, /<th style="text-align:left">A<\/th><th style="text-align:right">B<\/th>/);
  assert.match(html, /<td style="text-align:left"><code>a\|b<\/code><\/td><td style="text-align:right">c \| d<\/td>/);
});

test('blockquotes, rules and paragraphs', () => {
  assert.equal(renderMarkdown('> quoted *text*\n\n---\n\nline one\nline two'), '<blockquote>\n<p>quoted <em>text</em></p>\n</blockquote>\n<hr>\n<p>line one\nline two</p>');
});

test('mermaid blocks stay code unless mermaid rendering is on', () => {
  const src = '```mermaid\nflowchart LR\n  a-->b\n```';
  assert.equal(renderMarkdown(src), '<pre><code class="language-mermaid">flowchart LR\n  a--&gt;b</code></pre>');
  assert.equal(renderMarkdown(src, { mermaid: true }), '<pre class="mermaid">flowchart LR\n  a--&gt;b</pre>');
});
