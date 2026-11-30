import fs from 'node:fs';
import path from 'node:path';

/** Error that the CLI prints without a stack trace and exits with `code`. */
export class CliError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

/** Convert an OS path to the forward-slash form used everywhere in the inventory. */
export function toPosix(p) {
  return p.split(path.sep).join('/').replace(/\\/g, '/');
}

/** Normalise a path written by a person or a model: `./a\\b` -> `a/b`. */
export function normalizeRelPath(p) {
  return p.trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/{2,}/g, '/');
}

/** A buffer is treated as binary when its first 8 KiB contain a NUL byte. */
export function isBinaryBuffer(buf) {
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

export function countLines(buf) {
  if (buf.length === 0) return 0;
  let n = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === 10) n++;
  if (buf[buf.length - 1] !== 10) n++;
  return n;
}

/** Split text into lines, without a phantom empty last line. */
export function splitLines(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function readJson(file, what = 'file') {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    throw new CliError(`Cannot read ${what}: ${file}`);
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new CliError(`Invalid JSON in ${what} ${file}: ${e.message}`);
  }
}

export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** List files under `dir` (recursively) whose names match `filter`, as posix paths relative to `dir`. */
export function listFiles(dir, filter = () => true) {
  const out = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) stack.push(r);
      else if (e.isFile() && filter(r)) out.push(r);
    }
  }
  return out.sort(compareStrings);
}

/** Locale-independent string comparison, so output order is the same on every OS. */
export function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function plural(n, word, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
