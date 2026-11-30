import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { intOption, parseArgs } from './args.mjs';
import { INVENTORY_FILE, INVENTORY_SUMMARY_FILE, inventoryMarkdown, inventoryText, scanRepo } from './scan.mjs';
import { SECTIONS_FILE, checkPlan, formatPlanCheck, parseSections, planSkeleton, sectionFiles } from './plan.mjs';
import { checkCoverage, formatCoverage } from './coverage.mjs';
import { DEFAULT_ADJACENT, DEFAULT_DRIFT, DEFAULT_WINDOW, citationsFailed, formatCitations, verifyCitations } from './citations.mjs';
import { formatPrivacy, parseDenyFile, scanDocs } from './privacy.mjs';
import { buildHtml, orderDocuments, readMermaidOption } from './build.mjs';
import { CliError, listFiles, readJson, toPosix } from './util.mjs';

const require = createRequire(import.meta.url);
const VERSION = require('../package.json').version;

const HELP = {
  main: `codebase-handover ${VERSION}
Deterministic checks for an AI-written handover guide to a codebase.

Usage: codebase-handover <command> [options]

Commands:
  scan [repo]          List the repository's files -> inventory.json, inventory.md
  plan init            Write an empty sections.tsv from the inventory
  plan check           Check that every file is in exactly one section
  verify coverage      Check that each chapter mentions every file of its section
  verify citations     Check every path:line citation against the code
  verify privacy       Look for secrets and personal data in the guide
  verify all           Run coverage, citations and privacy
  build                Bundle the Markdown guide into one self-contained index.html

Common options:
  --out <dir>          Handover folder (default: ./handover)
  --help               Help for a command

All commands only read the repository. Everything they write goes to --out.`,
  scan: `Usage: codebase-handover scan [repo] [options]

List the files of a repository (default: current directory). In a git work tree the list
comes from git (tracked plus untracked files that are not ignored); otherwise the directory
is walked, skipping node_modules, .git, dist, build, vendor, .venv and similar folders.

Options:
  --out <dir>          Where to write inventory.json and inventory.md (default: ./handover)
  --ignore <pattern>   Extra glob to leave out; repeatable. "fixtures" matches any path
                       segment, "web/static/**" matches from the repository root
  --no-git             Walk the directory even inside a git work tree
  --json               Print the inventory as JSON instead of the summary`,
  'plan init': `Usage: codebase-handover plan init [options]

Write <out>/sections.tsv with one row per inventoried file and an empty section column.

Options:
  --out <dir>          Handover folder (default: ./handover)
  --force              Overwrite an existing sections.tsv`,
  'plan check': `Usage: codebase-handover plan check [options]

Compare <out>/sections.tsv with <out>/inventory.json. Fails (exit 1) on unassigned files,
files in more than one section, paths not in the inventory and malformed lines.

Options:
  --out <dir>          Handover folder (default: ./handover)
  --max-files <n>      Warn about sections with more than n files
  --json               Print the result as JSON`,
  'verify coverage': `Usage: codebase-handover verify coverage [options]

For every section in sections.tsv, find its chapter files in <out>/chapters/
(<section>.md, <section>-*.md, or the same with a numeric prefix such as 03-<section>.md)
and check that every file assigned to the section is mentioned by its full path.

Options:
  --out <dir>          Handover folder (default: ./handover)
  --json               Print the result as JSON`,
  'verify citations': `Usage: codebase-handover verify citations [options]

Find path:line and path:start-end citations in every Markdown file under --out. Only paths
that are in the inventory count. Each citation must point at an existing file and lines
inside it.

A citation may list several lines and ranges: path:84,94-127 (spaces after the comma are
fine). Each part is checked; path:183- (open-ended) is broken.

Identifier check (a heuristic: read every warning before acting on it): an inline-code span
counts only when it is adjacent to the citation: no other citation in between, at most
--adjacent characters in between, no sentence or clause break (". ", "; ", " - ") and no table
cell boundary "|". Adjacent spans are tried nearest first; the first that occurs in the cited
file (whole word, case-sensitive) is used. Paths, file names, ENV_VAR_NAMES, names shorter than
3 characters and generic words are skipped. With no usable span, only the lines are checked and
the citation counts as "no identifier to check". Distance is to the nearest cited part.
  inside the range or within --window lines   ok
  within --drift lines                        drift (likely shifted lines; nearest line shown)
  further away                                suspicious

Options:
  --out <dir>          Handover folder (default: ./handover)
  --repo <dir>         Repository root (default: recorded by scan, relative to --out)
  --window <n>         Lines around the cited range that still count as ok (default: ${DEFAULT_WINDOW})
  --drift <n>          Up to this many lines away is reported as drift (default: ${DEFAULT_DRIFT})
  --adjacent <n>       Most characters between a code span and the citation (default: ${DEFAULT_ADJACENT})
  --strict             Exit 1 on drift too (broken always exits 1)
  --strict=all         Exit 1 on drift and suspicious
  --verbose            Also list valid citations
  --json               Print the result as JSON`,
  'verify privacy': `Usage: codebase-handover verify privacy [options]

Scan the guide (.md, .txt and .tsv files under --out) for e-mail addresses, IPv4 addresses
outside documentation ranges and loopback, private key headers, well-known API key formats,
credentials in URLs, long high-entropy strings and your own deny-list. Matches are masked.

Options:
  --out <dir>          Handover folder (default: ./handover)
  --deny-file <file>   One term per line (case-insensitive); lines starting with # ignored
  --json               Print the result as JSON`,
  'verify all': `Usage: codebase-handover verify all [options]

Run verify coverage, verify citations and verify privacy, then print one summary.
Accepts the options of all three (--out, --repo, --window, --drift, --adjacent, --strict[=all], --deny-file, --json).`,
  build: `Usage: codebase-handover build [options]

Bundle every Markdown file under --out into <out>/index.html: table of contents, heading
links, client-side search, light and dark theme, readable on a phone. No external resources
are loaded unless you pass --mermaid with a URL.

Options:
  --out <dir>          Handover folder (default: ./handover)
  --title <text>       Page title (default: first level-1 heading)
  --mermaid <file|url> Render mermaid code blocks with this script. A file is inlined into
                       the page; a URL is referenced with a <script src> tag.`,
};

function print(s) {
  process.stdout.write(s.endsWith('\n') ? s : `${s}\n`);
}

function outDir(args) {
  return path.resolve(args.out || 'handover');
}

function rel(p) {
  const r = toPosix(path.relative(process.cwd(), p));
  return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : toPosix(p);
}

function loadInventory(out) {
  const file = path.join(out, INVENTORY_FILE);
  if (!fs.existsSync(file)) throw new CliError(`No ${INVENTORY_FILE} in ${rel(out)}. Run "codebase-handover scan" first.`);
  const inv = readJson(file, INVENTORY_FILE);
  if (!inv || !Array.isArray(inv.files)) throw new CliError(`${rel(file)} is not an inventory written by codebase-handover scan`);
  return inv;
}

function loadSections(out) {
  const file = path.join(out, SECTIONS_FILE);
  if (!fs.existsSync(file)) throw new CliError(`No ${SECTIONS_FILE} in ${rel(out)}. Run "codebase-handover plan init" first.`);
  return parseSections(fs.readFileSync(file, 'utf8'));
}

function loadDocs(out, exts = ['.md']) {
  const files = listFiles(out, (f) => exts.some((e) => f.toLowerCase().endsWith(e)) && !f.split('/').some((s) => s === 'node_modules'));
  return files.map((f) => ({ file: f, text: fs.readFileSync(path.join(out, ...f.split('/')), 'utf8') }));
}

function repoRoot(args, out, inv) {
  if (args.repo) return path.resolve(args.repo);
  if (inv.root) return path.resolve(out, inv.root);
  throw new CliError('The inventory does not record where the repository is; pass --repo <dir>.');
}

function cmdScan(argv) {
  const args = parseArgs(argv, { flags: ['no-git', 'json'], options: ['out'], multi: ['ignore'] });
  if (args.help) return print(HELP.scan), 0;
  if (args._.length > 1) throw new CliError('scan takes at most one repository path');
  const out = outDir(args);
  const inv = scanRepo(args._[0] || '.', { out, ignore: args.ignore, noGit: !!args.noGit });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, INVENTORY_FILE), JSON.stringify(inv, null, 2) + '\n');
  fs.writeFileSync(path.join(out, INVENTORY_SUMMARY_FILE), inventoryMarkdown(inv));
  if (args.json) print(JSON.stringify(inv, null, 2));
  else print(`${inventoryText(inv)}\n\nWrote ${rel(path.join(out, INVENTORY_FILE))} and ${rel(path.join(out, INVENTORY_SUMMARY_FILE))}`);
  return 0;
}

function cmdPlanInit(argv) {
  const args = parseArgs(argv, { flags: ['force'], options: ['out'] });
  if (args.help) return print(HELP['plan init']), 0;
  const out = outDir(args);
  const inv = loadInventory(out);
  const file = path.join(out, SECTIONS_FILE);
  if (fs.existsSync(file) && !args.force) throw new CliError(`${rel(file)} already exists (use --force to overwrite)`);
  fs.writeFileSync(file, planSkeleton(inv));
  print(`Wrote ${rel(file)} with ${inv.files.length} rows. Fill in the section column, then run "codebase-handover plan check".`);
  return 0;
}

function cmdPlanCheck(argv) {
  const args = parseArgs(argv, { flags: ['json'], options: ['out', 'max-files'] });
  if (args.help) return print(HELP['plan check']), 0;
  const out = outDir(args);
  const r = checkPlan(loadInventory(out), loadSections(out), { maxFiles: intOption(args.maxFiles, 'max-files', { min: 1 }) });
  print(args.json ? JSON.stringify(r, null, 2) : formatPlanCheck(r));
  return r.ok ? 0 : 1;
}

function runCoverage(out) {
  const inv = loadInventory(out);
  const sections = sectionFiles(inv, loadSections(out));
  const chaptersDir = path.join(out, 'chapters');
  const chapters = fs.existsSync(chaptersDir)
    ? listFiles(chaptersDir, (f) => f.toLowerCase().endsWith('.md')).map((f) => ({ file: `chapters/${f}`, text: fs.readFileSync(path.join(chaptersDir, ...f.split('/')), 'utf8') }))
    : [];
  return checkCoverage(sections, chapters);
}

function runCitations(args, out) {
  const inv = loadInventory(out);
  const root = repoRoot(args, out, inv);
  if (!fs.existsSync(root)) throw new CliError(`Repository not found: ${rel(root)} (pass --repo <dir>)`);
  const window = intOption(args.window, 'window', { min: 0 }) ?? DEFAULT_WINDOW;
  const drift = intOption(args.drift, 'drift', { min: 0 }) ?? DEFAULT_DRIFT;
  const adjacent = intOption(args.adjacent, 'adjacent', { min: 0 }) ?? DEFAULT_ADJACENT;
  return verifyCitations(loadDocs(out), root, new Set(inv.files.map((f) => f.path)), { window, drift, adjacent });
}

function strictMode(args) {
  if (args.strict === undefined || args.strict === true) return !!args.strict;
  if (args.strict === 'all') return 'all';
  throw new CliError('--strict takes no value or "all" (--strict=all)');
}

function runPrivacy(args, out) {
  let denyTerms = [];
  if (args.denyFile) {
    try {
      denyTerms = parseDenyFile(fs.readFileSync(path.resolve(args.denyFile), 'utf8'));
    } catch {
      throw new CliError(`Cannot read --deny-file: ${args.denyFile}`);
    }
  }
  return scanDocs(loadDocs(out, ['.md', '.markdown', '.txt', '.tsv']), { denyTerms });
}

function cmdVerify(argv) {
  const sub = argv[0];
  const rest = argv.slice(1);
  if (!sub || sub === '--help' || sub === '-h') return print(HELP.main), sub ? 0 : 2;
  if (sub === 'coverage') {
    const args = parseArgs(rest, { flags: ['json'], options: ['out'] });
    if (args.help) return print(HELP['verify coverage']), 0;
    const r = runCoverage(outDir(args));
    print(args.json ? JSON.stringify(r, null, 2) : formatCoverage(r));
    return r.ok ? 0 : 1;
  }
  if (sub === 'citations') {
    const args = parseArgs(rest, { flags: ['json', 'verbose'], options: ['out', 'repo', 'window', 'drift', 'adjacent'], optional: ['strict'] });
    if (args.help) return print(HELP['verify citations']), 0;
    const strict = strictMode(args);
    const r = runCitations(args, outDir(args));
    print(args.json ? JSON.stringify(r, null, 2) : formatCitations(r, { verbose: args.verbose }));
    return citationsFailed(r, strict) ? 1 : 0;
  }
  if (sub === 'privacy') {
    const args = parseArgs(rest, { flags: ['json'], options: ['out', 'deny-file'] });
    if (args.help) return print(HELP['verify privacy']), 0;
    const r = runPrivacy(args, outDir(args));
    print(args.json ? JSON.stringify(r, null, 2) : formatPrivacy(r));
    return r.total === 0 ? 0 : 1;
  }
  if (sub === 'all') {
    const args = parseArgs(rest, { flags: ['json', 'verbose'], options: ['out', 'repo', 'window', 'drift', 'adjacent', 'deny-file'], optional: ['strict'] });
    if (args.help) return print(HELP['verify all']), 0;
    const strict = strictMode(args);
    const out = outDir(args);
    const coverage = runCoverage(out);
    const citations = runCitations(args, out);
    const privacy = runPrivacy(args, out);
    const citationsOk = !citationsFailed(citations, strict);
    const ok = coverage.ok && citationsOk && privacy.total === 0;
    if (args.json) {
      print(JSON.stringify({ ok, coverage, citations, privacy }, null, 2));
    } else {
      print(['== coverage ==', formatCoverage(coverage), '', '== citations ==', formatCitations(citations, { verbose: args.verbose }), '', '== privacy ==', formatPrivacy(privacy)].join('\n'));
      const missing = coverage.sections.reduce((s, x) => s + x.missing.length, 0);
      print([
        '',
        '== summary ==',
        `coverage   ${coverage.ok ? 'OK    ' : 'FAILED'}  ${coverage.sections.length} sections, ${missing} unmentioned files, ${coverage.missingChapters.length} sections without a chapter`,
        `citations  ${citationsOk ? 'OK    ' : 'FAILED'}  ${citations.total} total, ${citations.broken} broken, ${citations.drift} drift, ${citations.suspicious} suspicious, ${citations.unchecked} with no identifier to check`,
        `privacy    ${privacy.total === 0 ? 'OK    ' : 'FAILED'}  ${privacy.total} findings`,
      ].join('\n'));
    }
    return ok ? 0 : 1;
  }
  throw new CliError(`Unknown verify check "${sub}" (coverage, citations, privacy, all)`);
}

function cmdBuild(argv) {
  const args = parseArgs(argv, { options: ['out', 'title', 'mermaid'] });
  if (args.help) return print(HELP.build), 0;
  const out = outDir(args);
  if (!fs.existsSync(out)) throw new CliError(`Handover folder not found: ${rel(out)}`);
  const docs = loadDocs(out);
  if (docs.length === 0) throw new CliError(`No Markdown files in ${rel(out)}`);
  const byFile = new Map(docs.map((d) => [d.file, d]));
  const ordered = orderDocuments([...byFile.keys()]).map((f) => byFile.get(f));
  const html = buildHtml(ordered, { title: args.title, mermaid: readMermaidOption(args.mermaid) });
  const file = path.join(out, 'index.html');
  fs.writeFileSync(file, html);
  print(`Wrote ${rel(file)} from ${ordered.length} Markdown files.`);
  return 0;
}

export function run(argv) {
  try {
    const [cmd, ...rest] = argv;
    if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
      print(HELP.main);
      return cmd ? 0 : 2;
    }
    if (cmd === '--version' || cmd === '-v') return print(VERSION), 0;
    if (cmd === 'scan') return cmdScan(rest);
    if (cmd === 'plan') {
      if (rest[0] === 'init') return cmdPlanInit(rest.slice(1));
      if (rest[0] === 'check') return cmdPlanCheck(rest.slice(1));
      if (!rest[0] || rest[0] === '--help' || rest[0] === '-h') return print(`${HELP['plan init']}\n\n${HELP['plan check']}`), rest[0] ? 0 : 2;
      throw new CliError(`Unknown plan command "${rest[0]}" (init, check)`);
    }
    if (cmd === 'verify') return cmdVerify(rest);
    if (cmd === 'build') return cmdBuild(rest);
    throw new CliError(`Unknown command "${cmd}". Run "codebase-handover --help".`);
  } catch (e) {
    if (e instanceof CliError) {
      process.stderr.write(`codebase-handover: ${e.message}\n`);
      return e.code;
    }
    process.stderr.write(`codebase-handover: unexpected error: ${e && e.stack ? e.stack : e}\n`);
    return 2;
  }
}
