import fs from 'node:fs';
import path from 'node:path';
import { compareStrings, escapeRegExp, isBinaryBuffer, normalizeRelPath, splitLines } from './util.mjs';

export const DEFAULT_WINDOW = 3;
export const DEFAULT_DRIFT = 15;

// A path followed by `:` and a digit. The line list after the colon is parsed by parseLineList.
// The path must not be glued to a longer token.
const CITATION_RE = /(?<![\w./@+~-])((?:\.\/)?[\w@+~.-][\w@+~./-]*):(?=\d)/g;
export const DEFAULT_ADJACENT = 60;
const CODE_SPAN_RE = /`([^`\n]+)`/g;
const IDENT_RE = /^[A-Za-z_$][\w$]*$/;
const FILE_EXT = 'py|pyi|js|mjs|cjs|jsx|ts|tsx|rb|go|rs|java|kt|php|sql|css|scss|html|md|json|ya?ml|toml|sh|txt|cfg|ini|c|h|cc|cpp|hpp|cs|swift|vue|svelte|lock|env|xml|csv|tsv';
const FILE_NAME_RE = new RegExp(`\\.(${FILE_EXT})$`, 'i');
const ENV_VAR_RE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;
const MIN_IDENTIFIER_LENGTH = 3;
/** Words too generic to tell whether a citation points at the right place. Compared case-insensitively. */
export const STOP_WORDS = new Set([
  'string', 'data', 'id', 'name', 'type', 'value', 'values', 'key', 'keys', 'true', 'false', 'null', 'none', 'nil',
  'undefined', 'self', 'this', 'list', 'dict', 'map', 'set', 'str', 'int', 'bool', 'boolean', 'number', 'object',
  'array', 'error', 'result', 'response', 'request', 'config', 'index', 'item', 'items', 'get', 'post', 'put', 'delete',
]);

/**
 * Turn the text of an inline code span into an identifier worth searching for, or null.
 * `Order.cancel()` -> `cancel`, `cancel_order` -> `cancel_order`.
 * Rejected: paths and file names (`a/b.py`), ENV_VAR_NAMES, names shorter than 3 characters
 * and generic words from STOP_WORDS.
 */
export function identifierFrom(span) {
  let s = span.trim();
  if (!s || /\s/.test(s) || s.includes('/') || s.includes('\\')) return null;
  s = s.replace(/\(.*\)$/, '').replace(/[;,:]+$/, '');
  // `foo.py` style names are file names, not identifiers
  if (FILE_NAME_RE.test(s)) return null;
  const parts = s.split(/::|->|\.|#/).filter(Boolean);
  if (parts.length === 0) return null;
  const last = parts[parts.length - 1];
  if (!IDENT_RE.test(last) || last.length < MIN_IDENTIFIER_LENGTH) return null;
  // ENVIRONMENT_VARIABLE style names usually live in config files, not next to the cited code
  if (ENV_VAR_RE.test(last) && /^[A-Z0-9_]+$/.test(s.replace(/[.:#>-]/g, ''))) return null;
  if (STOP_WORDS.has(last.toLowerCase())) return null;
  return last;
}

/**
 * Parse the line list that follows `path:` starting at `pos`.
 * Accepts `12`, `12-20`, `12<en dash>20`, `84,94-127`, `84, 94-127`. A part must be a number or
 * number-number; the list ends at the first thing that is not. `183-` (nothing after the dash)
 * is recorded as an open-ended range.
 * Returns { ranges: [{ start, end, openEnded }], end: index after the list }.
 */
export function parseLineList(text, pos) {
  const ranges = [];
  let i = pos;
  for (;;) {
    const m = /^(\d+)(?:[ \t]*[-\u2013][ \t]*(\d+)|([-\u2013])(?![\w]))?/.exec(text.slice(i));
    if (!m) break;
    const start = Number(m[1]);
    if (m[2] !== undefined) ranges.push({ start, end: Number(m[2]), openEnded: false });
    else if (m[3] !== undefined) ranges.push({ start, end: null, openEnded: true });
    else ranges.push({ start, end: start, openEnded: false });
    i += m[0].length;
    const sep = /^[ \t]*,[ \t]*(?=\d)/.exec(text.slice(i));
    if (!sep || ranges[ranges.length - 1].openEnded) break;
    i += sep[0].length;
  }
  return { ranges, end: i };
}

/**
 * Is the code span `sp` close enough to a citation starting at `citeStart` to be about it?
 * (a) no other citation in between (the caller passes only spans after the previous citation),
 * (b) at most `adjacent` characters of text in between,
 * (c) no sentence or clause break in between (". ", "! ", "? ", "; ", " - ", " <em dash> "),
 * (d) no table cell boundary "|" in between.
 */
function isAdjacent(line, sp, citeStart, adjacent) {
  const between = line.slice(sp.end, citeStart).replace(/`[^`]*`/g, '``');
  if (between.length > adjacent) return false;
  if (/[.!?;](\s|$)/.test(between) || /\s[-\u2013\u2014]\s/.test(between)) return false;
  if (between.includes('|')) return false;
  return true;
}

/**
 * Extract citations from one Markdown document. Only paths present in `knownPaths` count,
 * so things like `http://host:8080` or `10:30` are ignored.
 * Each citation carries `ranges` and `candidates`: identifiers from inline code spans that are
 * adjacent to the citation (see isAdjacent), nearest first, as { name, gap }.
 */
export function extractCitations(markdown, knownPaths, { adjacent = DEFAULT_ADJACENT } = {}) {
  const out = [];
  const lines = markdown.split(/\r?\n/);
  lines.forEach((text, idx) => {
    const spans = [];
    for (const m of text.matchAll(CODE_SPAN_RE)) spans.push({ start: m.index, end: m.index + m[0].length, inner: m[1] });
    let prevEnd = 0;
    for (const m of text.matchAll(CITATION_RE)) {
      const p = normalizeRelPath(m[1]);
      if (!knownPaths.has(p)) continue;
      const list = parseLineList(text, m.index + m[0].length);
      if (list.ranges.length === 0) continue;
      const rawEnd = list.end;
      // a citation written inside backticks: look for names before that code span
      const holder = spans.find((sp) => sp.start <= m.index && sp.end >= rawEnd);
      const citeStart = holder ? holder.start : m.index;
      const candidates = [];
      for (let k = spans.length - 1; k >= 0; k--) {
        const sp = spans[k];
        if (sp === holder || sp.end > citeStart || sp.start < prevEnd) continue;
        if (!isAdjacent(text, sp, citeStart, adjacent)) continue;
        const name = identifierFrom(sp.inner);
        if (name && !candidates.some((c) => c.name === name)) candidates.push({ name, gap: citeStart - sp.end });
      }
      const closed = list.ranges.filter((r) => !r.openEnded);
      out.push({
        path: p,
        ranges: list.ranges,
        start: Math.min(...list.ranges.map((r) => r.start)),
        end: closed.length ? Math.max(...closed.map((r) => r.end)) : null,
        line: idx + 1,
        column: m.index + 1,
        raw: text.slice(m.index, rawEnd),
        context: excerpt(text, m.index, rawEnd),
        candidates,
      });
      prevEnd = holder ? holder.end : rawEnd;
    }
  });
  return out;
}

/** About 80 characters of the guide around a citation, for humans deciding on a warning. */
export function excerpt(line, from, to, width = 80) {
  const room = Math.max(0, width - (to - from));
  let a = Math.max(0, from - Math.ceil(room / 2));
  let b = Math.min(line.length, to + Math.floor(room / 2));
  if (a === 0) b = Math.min(line.length, Math.max(b, width));
  if (b === line.length) a = Math.max(0, Math.min(a, line.length - width));
  return `${a > 0 ? '...' : ''}${line.slice(a, b).trim()}${b < line.length ? '...' : ''}`;
}

/** Case-sensitive whole-word match: `connect` does not match inside `disconnect`. */
export function wordRegExp(identifier) {
  return new RegExp(`(?<![\\w$])${escapeRegExp(identifier)}(?![\\w$])`);
}

/** Distance from line `n` to the range start..end (0 inside the range). */
function distanceTo(n, start, end) {
  return n < start ? start - n : n > end ? n - end : 0;
}

/**
 * Check citations against the files under `repoRoot`.
 * docs: [{ file, text }]; knownPaths: Set of inventory paths.
 *
 * Status per citation:
 *   broken      file missing, binary, or lines outside the file
 *   drift       identifier found, but more than `window` and at most `drift` lines from the range
 *   suspicious  identifier found, but further away than `drift` lines
 *   ok          everything else; `checked` says whether an identifier was compared at all
 *
 * The identifier is the first adjacent inline-code candidate (nearest to the citation first) that
 * occurs anywhere in the cited file; the distance is to the nearest of the cited ranges. If none does, the citation is `ok` but `checked: false`.
 */
export function verifyCitations(docs, repoRoot, knownPaths, { window = DEFAULT_WINDOW, drift = DEFAULT_DRIFT, adjacent = DEFAULT_ADJACENT } = {}) {
  const cache = new Map();
  const load = (p) => {
    if (cache.has(p)) return cache.get(p);
    let entry;
    try {
      const buf = fs.readFileSync(path.join(repoRoot, ...p.split('/')));
      entry = isBinaryBuffer(buf) ? { error: 'binary file' } : { lines: splitLines(buf.toString('utf8')) };
    } catch {
      entry = { error: 'file not found in repository' };
    }
    cache.set(p, entry);
    return entry;
  };
  const maxDrift = Math.max(drift, window);

  const results = [];
  for (const doc of docs) {
    for (const c of extractCitations(doc.text, knownPaths, { adjacent })) {
      const r = { doc: doc.file, ...c, identifier: null, checked: false, distance: null, status: 'ok', reason: null, suggestions: null, why: null };
      const f = load(c.path);
      const rangeText = (x) => (x.openEnded ? `${x.start}-` : x.end !== x.start ? `${x.start}-${x.end}` : `${x.start}`);
      let problem = f.error || null;
      if (!problem) {
        for (const x of c.ranges) {
          if (x.openEnded) problem = `open-ended range ${rangeText(x)}`;
          else if (x.start < 1 || x.end < 1) problem = 'line numbers start at 1';
          else if (x.end < x.start) problem = `reversed range ${rangeText(x)}`;
          else if (x.end > f.lines.length) problem = `line ${x.end} is past the end of the file (${f.lines.length} lines)`;
          if (problem) break;
        }
      }
      if (problem) {
        r.status = 'broken';
        r.reason = problem;
      } else {
        for (const cand of c.candidates) {
          const re = wordRegExp(cand.name);
          const hits = [];
          f.lines.forEach((l, i) => {
            if (re.test(l)) hits.push(i + 1);
          });
          if (hits.length === 0) continue;
          const dist = (n) => Math.min(...c.ranges.map((x) => distanceTo(n, x.start, x.end)));
          hits.sort((x, y) => dist(x) - dist(y) || x - y);
          const distance = dist(hits[0]);
          r.identifier = cand.name;
          r.checked = true;
          r.distance = distance;
          const skipped = c.candidates.slice(0, c.candidates.indexOf(cand)).map((x) => `\`${x.name}\``);
          r.why = `\`${cand.name}\` is the nearest adjacent code span that occurs in the file (${cand.gap} characters before the citation${skipped.length ? `; skipped ${skipped.join(', ')}: not in the file` : ''})`;
          if (distance > window) {
            r.status = distance <= maxDrift ? 'drift' : 'suspicious';
            r.reason = `\`${cand.name}\` is ${distance} lines from ${c.ranges.map(rangeText).join(',')} (window ${window})`;
            r.suggestions = hits.slice(0, 10);
            r.occurrences = hits.length;
          }
          break;
        }
      }
      results.push(r);
    }
  }
  results.sort((a, b) => compareStrings(a.doc, b.doc) || a.line - b.line || a.column - b.column);
  const count = (s) => results.filter((r) => r.status === s).length;
  return {
    total: results.length,
    valid: count('ok'),
    broken: count('broken'),
    drift: count('drift'),
    suspicious: count('suspicious'),
    unchecked: results.filter((r) => r.status === 'ok' && !r.checked).length,
    window,
    driftLimit: maxDrift,
    results,
  };
}

/** Exit status for verify citations. strict: false | true (broken + drift) | 'all' (also suspicious). */
export function citationsFailed(r, strict = false) {
  if (r.broken > 0) return true;
  if (strict && r.drift > 0) return true;
  if (strict === 'all' && r.suspicious > 0) return true;
  return false;
}

export function formatCitations(r, { verbose = false } = {}) {
  const out = [];
  const pad = '           ';
  for (const x of r.results) {
    if (x.status === 'ok' && !verbose) continue;
    const label = { ok: 'ok        ', broken: 'BROKEN    ', drift: 'DRIFT     ', suspicious: 'SUSPICIOUS' }[x.status];
    out.push(`${label} ${x.doc}:${x.line}  ${x.raw}${x.reason ? `  - ${x.reason}` : ''}`);
    if (x.status === 'drift' || x.status === 'suspicious') {
      out.push(`${pad}text: ${x.context}`);
      out.push(`${pad}why:  ${x.why}`);
    }
    if (x.suggestions && x.suggestions.length) {
      const more = x.occurrences > x.suggestions.length ? ` (+${x.occurrences - x.suggestions.length} more)` : '';
      const what = x.status === 'drift' ? 'probably meant' : 'appears at';
      out.push(`${pad}\`${x.identifier}\` ${what} ${x.path}:${x.suggestions[0]}${x.suggestions.length > 1 ? ` (also ${x.suggestions.slice(1).join(', ')}${more})` : ''}`);
    }
  }
  if (out.length) out.push('');
  out.push(`Citations: ${r.total} total, ${r.valid} valid, ${r.broken} broken, ${r.drift} drift, ${r.suspicious} suspicious (window +/-${r.window}, drift up to ${r.driftLimit})`);
  out.push(`${r.unchecked} of the valid citations had no identifier to check (only file and line range were checked)`);
  return out.join('\n');
}
