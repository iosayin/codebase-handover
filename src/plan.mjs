import { compareStrings, normalizeRelPath } from './util.mjs';

export const SECTIONS_FILE = 'sections.tsv';
export const SECTION_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Empty sections.tsv skeleton: one row per inventoried file, section column blank. */
export function planSkeleton(inventory) {
  const lines = [
    '# Assign every file to exactly one section. Section names: lowercase letters, digits and dashes.',
    '# Columns are separated by a single TAB. Lines starting with # are ignored.',
    'section\tpath',
    ...inventory.files.map((f) => `\t${f.path}`),
  ];
  return lines.join('\n') + '\n';
}

/** Parse sections.tsv. Returns { rows: [{section, path, line}], malformed: [{line, text}] }. */
export function parseSections(text) {
  const rows = [];
  const malformed = [];
  const lines = text.split(/\r?\n/);
  let headerSeen = false;
  lines.forEach((raw, idx) => {
    const line = idx + 1;
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) return;
    const cells = raw.split('\t');
    if (!headerSeen && cells.length >= 2 && cells[0].trim().toLowerCase() === 'section' && cells[1].trim().toLowerCase() === 'path') {
      headerSeen = true;
      return;
    }
    headerSeen = true;
    if (cells.length < 2 || cells.slice(2).some((c) => c.trim() !== '')) {
      malformed.push({ line, text: raw, reason: 'expected two TAB-separated columns: section, path' });
      return;
    }
    const section = cells[0].trim();
    const path = normalizeRelPath(cells[1]);
    if (!path) {
      malformed.push({ line, text: raw, reason: 'empty path' });
      return;
    }
    if (section && !SECTION_NAME.test(section)) {
      malformed.push({ line, text: raw, reason: `invalid section name "${section}" (use lowercase letters, digits and dashes)` });
      return;
    }
    rows.push({ section, path, line });
  });
  return { rows, malformed };
}

/**
 * Compare a parsed plan with the inventory.
 * Returns { ok, unassigned, multiple, unknown, duplicates, malformed, sections, oversized }.
 */
export function checkPlan(inventory, parsed, { maxFiles } = {}) {
  const known = new Set(inventory.files.map((f) => f.path));
  const byPath = new Map();
  const unknown = [];
  const duplicates = [];
  for (const row of parsed.rows) {
    if (!known.has(row.path)) {
      unknown.push({ path: row.path, line: row.line });
      continue;
    }
    if (!row.section) continue;
    const set = byPath.get(row.path) || new Map();
    if (set.has(row.section)) duplicates.push({ path: row.path, section: row.section, line: row.line });
    else set.set(row.section, row.line);
    byPath.set(row.path, set);
  }
  const unassigned = inventory.files.map((f) => f.path).filter((p) => !byPath.has(p));
  const multiple = [];
  const counts = new Map();
  for (const [p, set] of byPath) {
    const names = [...set.keys()].sort(compareStrings);
    if (names.length > 1) multiple.push({ path: p, sections: names });
    for (const n of names) counts.set(n, (counts.get(n) || 0) + 1);
  }
  multiple.sort((a, b) => compareStrings(a.path, b.path));
  const sections = [...counts.entries()]
    .map(([name, files]) => ({ name, files }))
    .sort((a, b) => compareStrings(a.name, b.name));
  const oversized = maxFiles ? sections.filter((s) => s.files > maxFiles) : [];
  const ok = unassigned.length === 0 && multiple.length === 0 && unknown.length === 0 && parsed.malformed.length === 0;
  return { ok, unassigned, multiple, unknown, duplicates, malformed: parsed.malformed, sections, oversized, maxFiles: maxFiles || null };
}

/** Map of section -> [paths]. Only rows with a section and a known path are used. */
export function sectionFiles(inventory, parsed) {
  const known = new Set(inventory.files.map((f) => f.path));
  const map = new Map();
  for (const row of parsed.rows) {
    if (!row.section || !known.has(row.path)) continue;
    const list = map.get(row.section) || [];
    if (!list.includes(row.path)) list.push(row.path);
    map.set(row.section, list);
  }
  return map;
}

export function formatPlanCheck(r) {
  const out = [];
  out.push(`Sections: ${r.sections.length}`);
  for (const s of r.sections) {
    const big = r.maxFiles && s.files > r.maxFiles ? `  <- more than ${r.maxFiles} files` : '';
    out.push(`  ${s.name.padEnd(28)} ${String(s.files).padStart(5)} files${big}`);
  }
  const list = (title, items, fmt) => {
    if (!items.length) return;
    out.push('', `${title} (${items.length}):`);
    for (const it of items.slice(0, 200)) out.push(`  ${fmt(it)}`);
    if (items.length > 200) out.push(`  ... and ${items.length - 200} more`);
  };
  list('Malformed lines', r.malformed, (m) => `line ${m.line}: ${m.reason}`);
  list('Unassigned files', r.unassigned, (p) => p);
  list('Files in more than one section', r.multiple, (m) => `${m.path}  [${m.sections.join(', ')}]`);
  list('Paths not in the inventory', r.unknown, (u) => `line ${u.line}: ${u.path}`);
  list('Duplicate rows (warning)', r.duplicates, (d) => `line ${d.line}: ${d.path} in ${d.section}`);
  out.push('', r.ok ? 'plan check: OK' : 'plan check: FAILED');
  if (r.ok && r.oversized.length) out.push(`warning: ${r.oversized.length} section(s) exceed --max-files ${r.maxFiles}`);
  return out.join('\n');
}
