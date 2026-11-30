import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'bin', 'codebase-handover.mjs');
const example = path.join(root, 'examples', 'acme-shop');

function cli(args, cwd = root) {
  const r = spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('--help works for every command', () => {
  for (const args of [['--help'], ['scan', '--help'], ['plan', 'init', '--help'], ['plan', 'check', '--help'], ['verify', 'citations', '--help'], ['verify', 'privacy', '--help'], ['verify', 'coverage', '--help'], ['verify', 'all', '--help'], ['build', '--help']]) {
    const r = cli(args);
    assert.equal(r.code, 0, args.join(' '));
    assert.match(r.out, /Usage|Commands/);
  }
});

test('unknown commands and options fail with a message and exit code 2', () => {
  let r = cli(['frobnicate']);
  assert.equal(r.code, 2);
  assert.match(r.err, /Unknown command/);
  r = cli(['scan', '--nope']);
  assert.equal(r.code, 2);
  assert.match(r.err, /Unknown option --nope/);
  r = cli(['plan', 'check', '--out', path.join(os.tmpdir(), 'cbh-missing-' + Date.now())]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Run "codebase-handover scan" first/);
});

test('example guide passes every check', () => {
  const out = path.join('examples', 'acme-shop', 'handover');
  const r = cli(['verify', 'all', '--out', out, '--strict']);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /citations\s+OK/);
  assert.equal(cli(['plan', 'check', '--out', out]).code, 0);
});

test('broken example: one broken and one suspicious citation', () => {
  const out = path.join('examples', 'acme-shop', 'handover-broken');
  const r = cli(['verify', 'citations', '--out', out, '--json']);
  assert.equal(r.code, 1);
  const json = JSON.parse(r.out);
  assert.equal(json.broken, 1);
  assert.equal(json.suspicious, 1);
  const sus = json.results.find((x) => x.status === 'suspicious');
  assert.equal(sus.identifier, 'cancel_order');
  assert.deepEqual(sus.suggestions, [57]);
  assert.equal(sus.distance, 33);
  // the clean example passes even the strictest mode
  assert.equal(cli(['verify', 'citations', '--out', path.join('examples', 'acme-shop', 'handover'), '--strict=all']).code, 0);
});

test('end to end in a temporary copy: scan, plan, verify, build', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cbh-e2e-'));
  fs.cpSync(path.join(example, 'repo'), path.join(tmp, 'repo'), { recursive: true });
  const out = path.join(tmp, 'handover');

  let r = cli(['scan', 'repo', '--out', out, '--no-git'], tmp);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Scanned 21 files/);
  const inv = JSON.parse(fs.readFileSync(path.join(out, 'inventory.json'), 'utf8'));
  assert.equal(inv.root, '../repo');
  assert.ok(!JSON.stringify(inv).includes(tmp), 'inventory must not contain absolute paths');

  assert.equal(cli(['plan', 'init', '--out', out], tmp).code, 0);
  assert.equal(cli(['plan', 'init', '--out', out], tmp).code, 2, 'refuses to overwrite');
  r = cli(['plan', 'check', '--out', out], tmp);
  assert.equal(r.code, 1);
  assert.match(r.out, /Unassigned files \(21\)/);

  // copy the finished plan and chapters from the example
  for (const f of ['sections.tsv', '00-scope.md', '01-system-map.md', 'chapters/01-orders.md', 'chapters/02-payments-and-platform.md']) {
    fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
    fs.copyFileSync(path.join(example, 'handover', ...f.split('/')), path.join(out, ...f.split('/')));
  }
  assert.equal(cli(['plan', 'check', '--out', out], tmp).code, 0);
  r = cli(['verify', 'all', '--out', out], tmp);
  assert.equal(r.code, 0, r.out);

  // a deny-list term makes privacy fail without printing the term
  fs.writeFileSync(path.join(tmp, 'deny.txt'), 'Northwind\n');
  r = cli(['verify', 'privacy', '--out', out, '--deny-file', path.join(tmp, 'deny.txt')], tmp);
  assert.equal(r.code, 1);
  assert.match(r.out, /deny-term/);
  assert.doesNotMatch(r.out, /Northwind/);

  // removing a file from a chapter fails coverage
  const ch = path.join(out, 'chapters', '01-orders.md');
  fs.writeFileSync(ch, fs.readFileSync(ch, 'utf8').replace(/\| web\/styles\.css \|.*\n/, ''));
  r = cli(['verify', 'coverage', '--out', out], tmp);
  assert.equal(r.code, 1);
  assert.match(r.out, /missing: web\/styles\.css/);

  // a shifted line number is reported as drift; only --strict makes it fail
  fs.writeFileSync(ch, fs.readFileSync(ch, 'utf8').replace('(app/orders/services.py:60-63)', '(app/orders/services.py:50)'));
  r = cli(['verify', 'citations', '--out', out, '--json'], tmp);
  assert.equal(r.code, 0);
  const drift = JSON.parse(r.out).results.find((x) => x.status === 'drift');
  assert.equal(drift.identifier, 'cancel_order');
  assert.equal(drift.distance, 7);
  assert.equal(drift.suggestions[0], 57);
  assert.equal(cli(['verify', 'citations', '--out', out, '--strict'], tmp).code, 1);
  assert.equal(cli(['verify', 'citations', '--out', out, '--strict=bogus'], tmp).code, 2);

  r = cli(['build', '--out', out], tmp);
  assert.equal(r.code, 0, r.err);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /<title>Acme Shop: handover guide<\/title>/);
  assert.doesNotMatch(html, /<script[^>]+src=/);
  fs.rmSync(tmp, { recursive: true, force: true });
});
