import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CliError, compareStrings, countLines, isBinaryBuffer, toPosix } from './util.mjs';

export const INVENTORY_FILE = 'inventory.json';
export const INVENTORY_SUMMARY_FILE = 'inventory.md';

/** Directories skipped when walking a directory that is not a git work tree. */
export const DEFAULT_IGNORED_DIRS = [
  '.git', '.hg', '.svn', 'node_modules', 'bower_components', 'vendor', 'dist', 'build', 'out-tsc',
  '.venv', 'venv', 'env', '__pycache__', '.tox', '.mypy_cache', '.pytest_cache', '.ruff_cache',
  '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache', '.cache', 'coverage', '.nyc_output',
  'target', '.gradle', '.idea', '.terraform', 'Pods', 'DerivedData',
];

/** Files larger than this are listed but not read (no line count). */
const MAX_READ_BYTES = 20 * 1024 * 1024;

const LANGUAGES = {
  '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JavaScript',
  '.ts': 'TypeScript', '.mts': 'TypeScript', '.cts': 'TypeScript', '.tsx': 'TypeScript',
  '.py': 'Python', '.pyi': 'Python', '.rb': 'Ruby', '.go': 'Go', '.rs': 'Rust', '.java': 'Java',
  '.kt': 'Kotlin', '.kts': 'Kotlin', '.swift': 'Swift', '.m': 'Objective-C', '.mm': 'Objective-C',
  '.c': 'C', '.h': 'C', '.cc': 'C++', '.cpp': 'C++', '.cxx': 'C++', '.hpp': 'C++', '.cs': 'C#',
  '.fs': 'F#', '.php': 'PHP', '.scala': 'Scala', '.groovy': 'Groovy', '.sh': 'Shell', '.bash': 'Shell',
  '.zsh': 'Shell', '.fish': 'Shell', '.ps1': 'PowerShell', '.bat': 'Batch', '.cmd': 'Batch', '.sql': 'SQL',
  '.html': 'HTML', '.htm': 'HTML', '.css': 'CSS', '.scss': 'SCSS', '.sass': 'Sass', '.less': 'Less',
  '.vue': 'Vue', '.svelte': 'Svelte', '.astro': 'Astro', '.dart': 'Dart', '.lua': 'Lua', '.r': 'R',
  '.jl': 'Julia', '.ex': 'Elixir', '.exs': 'Elixir', '.erl': 'Erlang', '.hs': 'Haskell', '.clj': 'Clojure',
  '.ml': 'OCaml', '.zig': 'Zig', '.nim': 'Nim', '.pl': 'Perl', '.pm': 'Perl', '.tf': 'HCL', '.hcl': 'HCL',
  '.proto': 'Protocol Buffers', '.graphql': 'GraphQL', '.gql': 'GraphQL', '.prisma': 'Prisma',
  '.sol': 'Solidity', '.json': 'JSON', '.jsonc': 'JSON', '.yaml': 'YAML', '.yml': 'YAML', '.toml': 'TOML',
  '.ini': 'INI', '.cfg': 'INI', '.conf': 'Config', '.properties': 'Properties', '.xml': 'XML',
  '.md': 'Markdown', '.mdx': 'MDX', '.rst': 'reStructuredText', '.adoc': 'AsciiDoc', '.txt': 'Text',
  '.csv': 'CSV', '.tsv': 'TSV', '.svg': 'SVG',
};

const NAME_LANGUAGES = {
  dockerfile: 'Dockerfile', makefile: 'Makefile', gnumakefile: 'Makefile', gemfile: 'Ruby',
  rakefile: 'Ruby', procfile: 'Procfile', jenkinsfile: 'Groovy', crontab: 'Crontab', vagrantfile: 'Ruby',
};

const CODE_EXT = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.py', '.pyi', '.rb', '.go', '.rs', '.java',
  '.kt', '.kts', '.swift', '.m', '.mm', '.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.cs', '.fs', '.php',
  '.scala', '.groovy', '.sh', '.bash', '.zsh', '.fish', '.ps1', '.bat', '.cmd', '.sql', '.html', '.htm',
  '.css', '.scss', '.sass', '.less', '.vue', '.svelte', '.astro', '.dart', '.lua', '.r', '.jl', '.ex', '.exs',
  '.erl', '.hs', '.clj', '.ml', '.zig', '.nim', '.pl', '.pm', '.tf', '.hcl', '.proto', '.graphql', '.gql',
  '.prisma', '.sol',
]);
const CONFIG_EXT = new Set([
  '.json', '.jsonc', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.properties', '.xml', '.lock', '.env',
]);
const CONFIG_NAMES = new Set([
  'dockerfile', 'makefile', 'gnumakefile', 'procfile', 'crontab', 'jenkinsfile', 'vagrantfile', 'gemfile',
  'rakefile', 'pipfile', 'go.mod', 'go.sum', 'requirements.txt', '.gitignore', '.gitattributes',
  '.dockerignore', '.npmrc', '.nvmrc', '.node-version', '.python-version', '.ruby-version', '.tool-versions',
  '.editorconfig', '.prettierrc', '.eslintrc', '.babelrc', '.browserslistrc', 'codeowners',
]);
const DOCS_EXT = new Set(['.md', '.mdx', '.markdown', '.rst', '.adoc', '.txt']);
const DOCS_NAMES = /^(readme|license|licence|copying|changelog|changes|history|contributing|authors|notice|security|code_of_conduct)(\..*)?$/i;
const ASSET_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.tif', '.tiff', '.ico', '.icns', '.svg', '.psd',
  '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.wav', '.ogg', '.flac', '.mp4', '.webm', '.mov', '.avi',
  '.pdf', '.zip', '.gz', '.tgz', '.tar', '.bz2', '.xz', '.7z', '.rar', '.jar', '.war', '.wasm', '.bin', '.exe',
  '.dll', '.so', '.dylib', '.sqlite', '.db', '.mo',
]);
const TEST_DIRS = new Set(['test', 'tests', '__tests__', '__test__', 'spec', 'specs', 'e2e', 'testing', 'cypress', 'playwright']);
const TEST_FILE = /(^test_.+\.py$)|(_test\.(go|py|rb|exs|dart|cc|cpp)$)|([._-](test|spec|e2e)\.[a-z0-9]+$)|(^test\.[a-z0-9]+$)|(Tests?\.(java|kt|cs|swift|php|scala)$)/i;
const DOCS_DIRS = new Set(['docs', 'doc', 'documentation']);

function extOf(name) {
  const lower = name.toLowerCase();
  if (lower.startsWith('.env')) return '.env';
  const i = lower.lastIndexOf('.');
  return i > 0 ? lower.slice(i) : '';
}

export function detectLanguage(relPath) {
  const name = relPath.split('/').pop();
  const lower = name.toLowerCase();
  if (NAME_LANGUAGES[lower]) return NAME_LANGUAGES[lower];
  if (lower.startsWith('dockerfile') || lower.endsWith('.dockerfile')) return 'Dockerfile';
  if (lower.startsWith('.env')) return 'Env';
  return LANGUAGES[extOf(name)] || null;
}

/** Classify a repository-relative path as code / config / docs / test / asset / other. */
export function classify(relPath) {
  const segments = relPath.split('/');
  const name = segments[segments.length - 1];
  const lower = name.toLowerCase();
  const dirs = segments.slice(0, -1).map((s) => s.toLowerCase());
  const ext = extOf(name);

  if (ASSET_EXT.has(ext)) return 'asset';
  if (dirs.some((d) => TEST_DIRS.has(d)) || TEST_FILE.test(name)) return 'test';
  if (DOCS_NAMES.test(name) && (DOCS_EXT.has(ext) || ext === '')) return 'docs';
  if (dirs.some((d) => DOCS_DIRS.has(d))) return 'docs';
  if (dirs[0] === '.github' || dirs[0] === '.circleci' || dirs[0] === '.gitlab') return 'config';
  if (CONFIG_NAMES.has(lower) || CONFIG_EXT.has(ext)) return 'config';
  if (lower.startsWith('dockerfile') || lower.startsWith('docker-compose') || lower.startsWith('compose.')) return 'config';
  if (/\.config\.[cm]?[jt]s$/.test(lower) || /^\.[a-z]+rc(\.[a-z]+)?$/.test(lower)) return 'config';
  if (DOCS_EXT.has(ext)) return 'docs';
  if (CODE_EXT.has(ext)) return 'code';
  return 'other';
}

/** Turn a gitignore-like glob into a RegExp. `*` stays inside a segment, `**` crosses segments. */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/**
 * Build a predicate for --ignore patterns. A pattern without `/` matches any single path
 * segment (so `fixtures` drops a whole directory); a pattern with `/` matches the path from
 * the repository root, or any leading directory of it.
 */
export function makeIgnore(patterns) {
  const compiled = patterns
    .map((p) => p.trim().replace(/\\/g, '/'))
    .filter(Boolean)
    .map((p) => {
      const clean = p.replace(/^\/+/, '').replace(/\/+$/, '');
      return { anchored: clean.includes('/') || p.startsWith('/'), re: globToRegExp(clean) };
    });
  return (relPath) => {
    if (compiled.length === 0) return false;
    const segs = relPath.split('/');
    for (const { anchored, re } of compiled) {
      if (anchored) {
        for (let k = 1; k <= segs.length; k++) if (re.test(segs.slice(0, k).join('/'))) return true;
      } else if (segs.some((s) => re.test(s))) return true;
    }
    return false;
  };
}

function git(dir, args) {
  return execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 256 * 1024 * 1024,
  });
}

function gitInfo(dir) {
  try {
    if (git(dir, ['rev-parse', '--is-inside-work-tree']).trim() !== 'true') return null;
  } catch {
    return null;
  }
  let commit = null;
  let branch = null;
  try {
    commit = git(dir, ['rev-parse', 'HEAD']).trim() || null;
  } catch {}
  try {
    branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() || null;
    if (branch === 'HEAD') branch = null;
  } catch {}
  return { commit, branch };
}

function gitFiles(dir) {
  const out = git(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  return [...new Set(out.split('\0').filter(Boolean))];
}

function walkFiles(root) {
  const ignoredDirs = new Set(DEFAULT_IGNORED_DIRS);
  const out = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!ignoredDirs.has(e.name)) stack.push(r);
      } else if (e.isFile()) out.push(r);
    }
  }
  return out;
}

function describeFile(root, relPath) {
  const abs = path.join(root, ...relPath.split('/'));
  let st;
  try {
    st = fs.lstatSync(abs);
  } catch {
    return null;
  }
  if (!st.isFile()) return null;
  const entry = {
    path: relPath,
    bytes: st.size,
    lines: null,
    kind: classify(relPath),
    language: detectLanguage(relPath),
    binary: false,
  };
  if (st.size > MAX_READ_BYTES) {
    entry.binary = ASSET_EXT.has(extOf(relPath));
    entry.note = 'too large to read';
    return entry;
  }
  const buf = fs.readFileSync(abs);
  if (isBinaryBuffer(buf)) {
    entry.binary = true;
    if (entry.kind === 'code' || entry.kind === 'docs') entry.kind = 'other';
    return entry;
  }
  entry.lines = countLines(buf);
  return entry;
}

/**
 * Scan a repository and return the inventory object.
 * options: { out (absolute output dir), ignore: [patterns], noGit: boolean }
 */
/** realpath that also works for a path that does not exist yet (resolves its nearest existing parent). */
function realpathLoose(p) {
  const abs = path.resolve(p);
  const rest = [];
  let cur = abs;
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(cur), ...rest.reverse());
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return abs;
      rest.push(path.basename(cur));
      cur = parent;
    }
  }
}

/** Most `..` segments allowed in the recorded repository location (keeps machine paths out of the inventory). */
const MAX_ROOT_UPLEVELS = 3;

export function scanRepo(repoDir, options = {}) {
  const root = realpathLoose(repoDir);
  let st;
  try {
    st = fs.statSync(root);
  } catch {
    throw new CliError(`Repository path does not exist: ${repoDir}`);
  }
  if (!st.isDirectory()) throw new CliError(`Repository path is not a directory: ${repoDir}`);

  const info = options.noGit ? null : gitInfo(root);
  let source = 'walk';
  let paths;
  if (info) {
    try {
      paths = gitFiles(root);
      source = 'git';
    } catch {
      paths = null;
    }
  }
  if (!paths) paths = walkFiles(root);

  const ignore = makeIgnore(options.ignore || []);
  let outPrefix = null;
  const outAbs = options.out ? realpathLoose(options.out) : null;
  if (outAbs) {
    const rel = path.relative(root, outAbs);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) outPrefix = `${toPosix(rel)}/`;
  }

  const files = [];
  for (const p of paths.map(toPosix)) {
    if (outPrefix && (p + '/').startsWith(outPrefix)) continue;
    if (ignore(p)) continue;
    const entry = describeFile(root, p);
    if (entry) files.push(entry);
  }
  files.sort((a, b) => compareStrings(a.path, b.path));

  let rootRef = null;
  if (outAbs) {
    const rel = toPosix(path.relative(outAbs, root));
    const uplevels = rel.split('/').filter((s) => s === '..').length;
    if (!path.isAbsolute(rel) && !/^[a-zA-Z]:/.test(rel) && uplevels <= MAX_ROOT_UPLEVELS) rootRef = rel || '.';
  }

  return {
    tool: 'codebase-handover',
    formatVersion: 1,
    root: rootRef,
    source,
    commit: info ? info.commit : null,
    branch: info ? info.branch : null,
    ignore: options.ignore || [],
    totals: totals(files),
    files,
  };
}

function totals(files) {
  return {
    files: files.length,
    bytes: files.reduce((s, f) => s + f.bytes, 0),
    lines: files.reduce((s, f) => s + (f.lines || 0), 0),
  };
}

function group(files, keyFn) {
  const map = new Map();
  for (const f of files) {
    const k = keyFn(f);
    const g = map.get(k) || { key: k, files: 0, lines: 0 };
    g.files++;
    g.lines += f.lines || 0;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.files - a.files || b.lines - a.lines || compareStrings(a.key, b.key));
}

export function summarize(inventory) {
  const files = inventory.files;
  return {
    byKind: group(files, (f) => f.kind),
    byLanguage: group(files, (f) => f.language || '(unknown)'),
    byTopDir: group(files, (f) => (f.path.includes('/') ? `${f.path.split('/')[0]}/` : '(root)')),
  };
}

function table(title, rows) {
  const lines = [`## ${title}`, '', `| ${title.replace(/^By /, '')} | Files | Lines |`, '| --- | ---: | ---: |'];
  for (const r of rows) lines.push(`| ${r.key} | ${r.files} | ${r.lines} |`);
  return lines.join('\n');
}

export function inventoryMarkdown(inventory) {
  const s = summarize(inventory);
  const t = inventory.totals;
  const head = [
    '# Inventory',
    '',
    `Generated by \`codebase-handover scan\`. Source: ${inventory.source === 'git' ? 'git (tracked and untracked, not ignored)' : 'directory walk'}.`,
    `Commit: ${inventory.commit ? `\`${inventory.commit}\`` : 'not recorded'}${inventory.branch ? ` on branch \`${inventory.branch}\`` : ''}.`,
    '',
    `Total: ${t.files} files, ${t.lines} lines of text, ${t.bytes} bytes.`,
  ];
  return [head.join('\n'), table('By kind', s.byKind), table('By language', s.byLanguage), table('By top-level directory', s.byTopDir)].join('\n\n') + '\n';
}

export function inventoryText(inventory) {
  const s = summarize(inventory);
  const t = inventory.totals;
  const pad = (str, n) => String(str).padEnd(n);
  const block = (title, rows) => {
    const w = Math.max(12, ...rows.map((r) => r.key.length)) + 2;
    return [title, ...rows.map((r) => `  ${pad(r.key, w)}${String(r.files).padStart(6)} file${r.files === 1 ? ' ' : 's'} ${String(r.lines).padStart(8)} lines`)].join('\n');
  };
  return [
    `Scanned ${t.files} files (${t.lines} lines) via ${inventory.source}${inventory.commit ? ` at ${inventory.commit.slice(0, 12)}` : ''}.`,
    block('By kind:', s.byKind),
    block('By language:', s.byLanguage),
    block('By top-level directory:', s.byTopDir),
  ].join('\n\n');
}
