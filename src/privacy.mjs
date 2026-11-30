/**
 * Pattern scan for secrets and personal data in generated documents.
 * Findings carry file:line and a masked preview; the matched value itself is never printed.
 */

const RESERVED_EMAIL_DOMAIN = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost)$/i;

const DOC_RANGES = [
  [192, 0, 2],
  [198, 51, 100],
  [203, 0, 113],
];
const MASK_OCTETS = new Set([0, 128, 192, 224, 240, 248, 252, 254, 255]);

/** Named secret patterns: well-known key prefixes and formats. */
export const SECRET_PATTERNS = [
  { rule: 'private-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/g },
  { rule: 'aws-access-key-id', re: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|AIPA)[0-9A-Z]{16}\b/g },
  { rule: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/g },
  { rule: 'gitlab-token', re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { rule: 'slack-token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g },
  { rule: 'slack-webhook', re: /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g },
  { rule: 'stripe-key', re: /\b(?:sk|rk|pk)_live_[A-Za-z0-9]{16,}\b/g },
  { rule: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { rule: 'llm-api-key', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { rule: 'npm-token', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { rule: 'sendgrid-key', re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g },
  { rule: 'twilio-key', re: /\bSK[0-9a-f]{32}\b/g },
  { rule: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { rule: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@[^\s/]+/gi },
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const IPV4_RE = /(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?!\.?\d)/g;
const TOKEN_RE = /[A-Za-z0-9+/=_-]{32,}/g;

export function mask(value) {
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.min(value.length - 2, 8))} (${value.length} chars)`;
}

export function shannonEntropy(s) {
  const freq = new Map();
  for (const c of s) freq.set(c, (freq.get(c) || 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

export function isExemptIPv4(octets, { allowDocRanges = true } = {}) {
  const [a, b, c] = octets;
  if (a === 127) return true;
  if (octets.every((o) => o === 0)) return true;
  if (allowDocRanges && DOC_RANGES.some(([x, y, z]) => a === x && b === y && c === z)) return true;
  if (a === 255 && octets.every((o) => MASK_OCTETS.has(o))) return true;
  return false;
}

/** Heuristic for high-entropy tokens that are not secrets: hashes, UUIDs, paths, identifiers. */
export function looksBenign(token) {
  if (/^[0-9a-f]+$/i.test(token)) return true; // hex: commit ids, checksums
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return true;
  if (/^\/?[\w.-]+(\/[\w.-]+)+\/?$/.test(token) && token.split('/').every((s) => s.length <= 40)) return true; // paths
  if (!/[0-9]/.test(token) || !/[A-Za-z]/.test(token)) return true; // long words, snake_case names, digit runs
  if (/^[a-z0-9]+([_-][a-z0-9]+)+$/.test(token) && token.split(/[_-]/).every((s) => s.length <= 12)) return true; // slugs
  return false;
}

/**
 * Scan one text. Returns [{ line, column, rule, masked }].
 * denyTerms: user-supplied terms, matched case-insensitively.
 * allowReserved / allowDocRanges: set to false to also flag example.com-style e-mail domains and
 * documentation IP ranges (used by the tests; the CLI keeps both exemptions).
 */
export function scanText(text, { denyTerms = [], minEntropy = 4.0, allowReserved = true, allowDocRanges = true } = {}) {
  const findings = [];
  const lowerTerms = denyTerms.map((t) => t.toLowerCase());
  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const taken = [];
    const overlaps = (s, e) => taken.some(([a, b]) => s < b && e > a);
    const add = (rule, start, value) => {
      const end = start + value.length;
      if (overlaps(start, end)) return;
      taken.push([start, end]);
      findings.push({ line: idx + 1, column: start + 1, rule, masked: mask(value) });
    };

    lowerTerms.forEach((term, k) => {
      if (!term) return;
      const hay = line.toLowerCase();
      let from = 0;
      for (;;) {
        const at = hay.indexOf(term, from);
        if (at === -1) break;
        add('deny-term', at, line.slice(at, at + denyTerms[k].length));
        from = at + term.length;
      }
    });
    for (const { rule, re } of SECRET_PATTERNS) {
      for (const m of line.matchAll(re)) add(rule, m.index, m[0]);
    }
    for (const m of line.matchAll(EMAIL_RE)) {
      const domain = m[0].split('@')[1];
      if (!allowReserved || !RESERVED_EMAIL_DOMAIN.test(domain)) add('email', m.index, m[0]);
    }
    for (const m of line.matchAll(IPV4_RE)) {
      const octets = m.slice(1, 5).map(Number);
      if (octets.some((o) => o > 255)) continue;
      if (!isExemptIPv4(octets, { allowDocRanges })) add('ipv4', m.index, m[0]);
    }
    for (const m of line.matchAll(TOKEN_RE)) {
      const tok = m[0];
      if (looksBenign(tok)) continue;
      if (shannonEntropy(tok) >= minEntropy) add('high-entropy', m.index, tok);
    }
  });
  findings.sort((a, b) => a.line - b.line || a.column - b.column);
  return findings;
}

export function parseDenyFile(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** docs: [{ file, text }] -> { total, files, findings: [{ file, line, column, rule, masked }] } */
export function scanDocs(docs, options = {}) {
  const findings = [];
  for (const d of docs) for (const f of scanText(d.text, options)) findings.push({ file: d.file, ...f });
  return { total: findings.length, files: docs.length, findings };
}

export function formatPrivacy(r) {
  const out = r.findings.map((f) => `${f.file}:${f.line}:${f.column}  ${f.rule.padEnd(18)} ${f.masked}`);
  if (out.length) out.push('');
  out.push(`Privacy: ${r.total} finding(s) in ${r.files} file(s) scanned`);
  out.push(r.total === 0 ? 'verify privacy: OK' : 'verify privacy: FAILED');
  return out.join('\n');
}
