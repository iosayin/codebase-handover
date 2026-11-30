import { compareStrings, escapeRegExp } from './util.mjs';

/**
 * Decide which section a chapter file belongs to. Accepted names:
 *   <section>.md, <section>-<anything>.md, NN-<section>.md, NN-<section>-<anything>.md
 * When several section names fit (e.g. "orders" and "orders-api"), the longest wins.
 */
export function chapterSection(fileName, sectionNames) {
  const base = fileName.split('/').pop();
  if (!/\.md$/i.test(base)) return null;
  const stem = base.replace(/\.md$/i, '');
  const candidates = [stem];
  const m = stem.match(/^\d+-(.+)$/);
  if (m) candidates.push(m[1]);
  let best = null;
  for (const name of sectionNames) {
    for (const c of candidates) {
      if ((c === name || c.startsWith(`${name}-`)) && (!best || name.length > best.length)) best = name;
    }
  }
  return best;
}

/** True when `text` mentions `filePath` as a whole path, not as part of a longer path. */
export function mentionsPath(text, filePath) {
  const re = new RegExp(`(?<![\\w./-])${escapeRegExp(filePath)}(?![\\w/-]|\\.\\w)`);
  return re.test(text);
}

/**
 * sections: Map(section -> [paths]); chapters: [{ file, text }]
 * Returns { ok, sections: [{ name, chapters, files, missing }], missingChapters, orphanChapters }.
 */
export function checkCoverage(sections, chapters) {
  const names = [...sections.keys()].sort(compareStrings);
  const bySection = new Map(names.map((n) => [n, []]));
  const orphanChapters = [];
  for (const ch of chapters) {
    const s = chapterSection(ch.file, names);
    if (s) bySection.get(s).push(ch);
    else orphanChapters.push(ch.file);
  }
  const result = [];
  const missingChapters = [];
  for (const name of names) {
    const chs = bySection.get(name);
    const files = sections.get(name);
    if (chs.length === 0) {
      missingChapters.push(name);
      result.push({ name, chapters: [], files: files.length, missing: [...files] });
      continue;
    }
    const text = chs.map((c) => c.text).join('\n');
    const missing = files.filter((p) => !mentionsPath(text, p));
    result.push({ name, chapters: chs.map((c) => c.file), files: files.length, missing });
  }
  const ok = missingChapters.length === 0 && result.every((r) => r.missing.length === 0);
  return { ok, sections: result, missingChapters, orphanChapters };
}

export function formatCoverage(r) {
  const out = [];
  for (const s of r.sections) {
    const status = s.chapters.length === 0 ? 'NO CHAPTER' : s.missing.length ? `${s.missing.length} missing` : 'ok';
    out.push(`  ${s.name.padEnd(28)} ${String(s.files - s.missing.length).padStart(4)}/${String(s.files).padEnd(4)} ${status}`);
    if (s.chapters.length) out.push(`    chapters: ${s.chapters.join(', ')}`);
    for (const p of s.missing.slice(0, 100)) out.push(`    missing: ${p}`);
    if (s.missing.length > 100) out.push(`    ... and ${s.missing.length - 100} more`);
  }
  if (r.orphanChapters.length) {
    out.push('', `Chapter files that match no section (warning): ${r.orphanChapters.join(', ')}`);
  }
  out.push('', r.ok ? 'verify coverage: OK' : 'verify coverage: FAILED');
  return out.join('\n');
}
