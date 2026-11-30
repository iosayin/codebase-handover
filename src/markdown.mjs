/**
 * A small, dependency-free Markdown to HTML converter for handover documents.
 * Supports: ATX headings, paragraphs, ordered/unordered (nested) lists, GFM tables,
 * fenced code blocks, inline code, bold, italic, strikethrough, links, blockquotes, rules.
 * Raw HTML is always escaped. Images are rendered as links so the page never loads
 * external resources.
 */

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Allow http(s), mailto, fragment and relative URLs; anything else becomes "#". */
export function safeUrl(url) {
  const u = String(url).trim();
  // strip whitespace and control characters a browser would ignore when reading the scheme
  const probe = u.replace(/[\u0000- \u007f]/g, '').toLowerCase();
  const scheme = probe.match(/^([a-z][a-z0-9+.-]*):/);
  if (scheme && !['http', 'https', 'mailto'].includes(scheme[1])) return '#';
  return u;
}

export function slugify(text) {
  const s = String(text)
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z0-9#]+;/g, '')
    .replace(/[^\p{L}\p{N}_]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'section';
}

export function createSlugger(prefix = '') {
  const seen = new Map();
  return (text) => {
    const base = prefix + slugify(text);
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}-${n}`;
  };
}

// Private-use sentinels for placeholders inside inline text.
const P_OPEN = '\uE000';
const P_CLOSE = '\uE001';

function emphasis(s) {
  return s
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w])__(?=\S)([\s\S]*?\S)__(?![\w])/g, '<strong>$1</strong>')
    .replace(/\*(?=[^\s*])([\s\S]*?[^\s*])\*/g, '<em>$1</em>')
    .replace(/(?<![\w])_(?=[^\s_])([\s\S]*?[^\s_])_(?![\w])/g, '<em>$1</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
}

function findClosingBracket(s, from) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '`') {
      const run = s.slice(i).match(/^`+/)[0];
      const close = s.indexOf(run, i + run.length);
      if (close !== -1) {
        i = close + run.length - 1;
        continue;
      }
    }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Render inline Markdown to HTML. */
export function renderInline(input) {
  const s = String(input).replace(/[\uE000\uE001]/g, '');
  const stash = [];
  const hold = (html) => {
    stash.push(html);
    return `${P_OPEN}${stash.length - 1}${P_CLOSE}`;
  };
  let buf = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\`*_{}[\]()#+\-.!|<>~]/.test(s[i + 1])) {
      buf += hold(escapeHtml(s[i + 1]));
      i += 2;
      continue;
    }
    if (c === '`') {
      const run = s.slice(i).match(/^`+/)[0];
      const close = s.indexOf(run, i + run.length);
      if (close !== -1) {
        let code = s.slice(i + run.length, close);
        if (/^ .* $/.test(code) && code.trim()) code = code.slice(1, -1);
        buf += hold(`<code>${escapeHtml(code)}</code>`);
        i = close + run.length;
        continue;
      }
      buf += run;
      i += run.length;
      continue;
    }
    if (c === '<') {
      const auto = s.slice(i).match(/^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i);
      if (auto) {
        buf += hold(`<a href="${escapeHtml(safeUrl(auto[1]))}">${escapeHtml(auto[1])}</a>`);
        i += auto[0].length;
        continue;
      }
    }
    const isImage = c === '!' && s[i + 1] === '[';
    if (c === '[' || isImage) {
      const open = isImage ? i + 1 : i;
      const close = findClosingBracket(s, open);
      if (close !== -1 && s[close + 1] === '(') {
        const m = s.slice(close + 1).match(/^\(\s*(<[^>]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"([^"]*)")?\s*\)/);
        if (m) {
          const label = s.slice(open + 1, close);
          const url = m[1].replace(/^<|>$/g, '');
          const title = m[2] ? ` title="${escapeHtml(m[2])}"` : '';
          const inner = isImage ? `${escapeHtml(label || url)} (image)` : renderInline(label);
          buf += hold(`<a href="${escapeHtml(safeUrl(url))}"${title}>${inner}</a>`);
          i = close + 1 + m[0].length;
          continue;
        }
      }
    }
    buf += c;
    i++;
  }
  let html = emphasis(escapeHtml(buf));
  const re = new RegExp(`${P_OPEN}(\\d+)${P_CLOSE}`, 'g');
  // stashed fragments may themselves contain placeholders (link labels); resolve until stable
  for (let k = 0; k < 5 && re.test(html); k++) {
    re.lastIndex = 0;
    html = html.replace(re, (_, n) => stash[Number(n)]);
  }
  return html;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const LIST_RE = /^( *)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TABLE_SEP_RE = /^ *\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/;

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (c === '`') inCode = !inCode;
    if (c === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

function startsBlock(line, next) {
  return (
    FENCE_RE.test(line) ||
    (HEADING_RE.test(line) && /^ {0,3}#{1,6}([ \t]|$)/.test(line)) ||
    HR_RE.test(line) ||
    QUOTE_RE.test(line) ||
    LIST_RE.test(line) ||
    (line.includes('|') && next !== undefined && TABLE_SEP_RE.test(next) && next.includes('-'))
  );
}

/**
 * Render a Markdown document to HTML.
 * options: { slugger, onHeading({ level, text, id }), mermaid: boolean }
 */
export function renderMarkdown(src, options = {}) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const opts = { slugger: options.slugger || createSlugger(), onHeading: options.onHeading || (() => {}), mermaid: !!options.mermaid };
  return renderBlocks(lines, opts);
}

function renderBlocks(lines, opts) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
      continue;
    }
    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2] || '';
      const body = [];
      i++;
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[i])) body.push(lines[i++]);
      i++; // closing fence (or end of document)
      const code = escapeHtml(body.join('\n'));
      if (lang === 'mermaid' && opts.mermaid) out.push(`<pre class="mermaid">${code}</pre>`);
      else out.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ''}>${code}</code></pre>`);
      continue;
    }
    const heading = line.match(HEADING_RE);
    if (heading && /^ {0,3}#{1,6}([ \t]|$)/.test(line)) {
      const level = heading[1].length;
      const text = (heading[2] || '').trim();
      const html = renderInline(text);
      const id = opts.slugger(html);
      opts.onHeading({ level, text: html.replace(/<[^>]*>/g, ''), id });
      out.push(`<h${level} id="${escapeHtml(id)}">${html}</h${level}>`);
      i++;
      continue;
    }
    if (HR_RE.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (QUOTE_RE.test(line)) {
      const body = [];
      while (i < lines.length && lines[i].trim() !== '' && (QUOTE_RE.test(lines[i]) || body.length)) {
        body.push(lines[i].replace(QUOTE_RE, ''));
        i++;
      }
      out.push(`<blockquote>\n${renderBlocks(body, opts)}\n</blockquote>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) rows.push(splitRow(lines[i++]));
      const cell = (tag, text, k) => `<${tag}${aligns[k] ? ` style="text-align:${aligns[k]}"` : ''}>${renderInline(text || '')}</${tag}>`;
      const thead = `<thead><tr>${header.map((h, k) => cell('th', h, k)).join('')}</tr></thead>`;
      const tbody = rows.length ? `<tbody>${rows.map((r) => `<tr>${header.map((_, k) => cell('td', r[k], k)).join('')}</tr>`).join('')}</tbody>` : '';
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }
    if (LIST_RE.test(line)) {
      const { html, next } = renderList(lines, i, opts);
      out.push(html);
      i = next;
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++].trim());
    out.push(`<p>${renderInline(para.join('\n'))}</p>`);
  }
  return out.join('\n');
}

function renderList(lines, start, opts) {
  const first = lines[start].match(LIST_RE);
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const startNum = ordered ? parseInt(first[2], 10) : 1;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = lines[i].match(LIST_RE);
    if (!m || m[1].length !== baseIndent || /\d/.test(m[2]) !== ordered) break;
    const contentIndent = m[1].length + m[2].length + 1;
    const head = [m[3]];
    const rest = [];
    i++;
    // continuation lines of the first paragraph
    while (i < lines.length && lines[i].trim() !== '' && !LIST_RE.test(lines[i]) && !startsBlock(lines[i], lines[i + 1]) && rest.length === 0) {
      head.push(lines[i].trim());
      i++;
    }
    // nested content: indented further than the marker
    while (i < lines.length) {
      const l = lines[i];
      if (l.trim() === '') {
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === '') j++;
        if (j < lines.length && leadingSpaces(lines[j]) > baseIndent) {
          rest.push(...lines.slice(i, j));
          i = j;
          continue;
        }
        break;
      }
      if (leadingSpaces(l) > baseIndent) {
        rest.push(l);
        i++;
        continue;
      }
      break;
    }
    const strip = Math.min(contentIndent, ...rest.filter((l) => l.trim()).map(leadingSpaces));
    const nested = rest.length ? '\n' + renderBlocks(rest.map((l) => l.slice(Math.min(strip, leadingSpaces(l)))), opts) : '';
    items.push(`<li>${renderInline(head.join('\n'))}${nested}</li>`);
    // allow one blank line between items of the same list
    if (i < lines.length && lines[i].trim() === '') {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j++;
      const nm = j < lines.length ? lines[j].match(LIST_RE) : null;
      if (nm && nm[1].length === baseIndent && /\d/.test(nm[2]) === ordered) i = j;
    }
  }
  const tag = ordered ? 'ol' : 'ul';
  const startAttr = ordered && startNum !== 1 ? ` start="${startNum}"` : '';
  return { html: `<${tag}${startAttr}>\n${items.join('\n')}\n</${tag}>`, next: i };
}

function leadingSpaces(l) {
  return l.match(/^ */)[0].length;
}
