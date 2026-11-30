import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classify, detectLanguage, makeIgnore, scanRepo, inventoryMarkdown } from '../src/scan.mjs';

function tmpRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbh-scan-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

test('classify: code, config, docs, test, asset, other', () => {
  assert.equal(classify('src/app.py'), 'code');
  assert.equal(classify('web/main.tsx'), 'code');
  assert.equal(classify('package.json'), 'config');
  assert.equal(classify('Dockerfile'), 'config');
  assert.equal(classify('.env.example'), 'config');
  assert.equal(classify('.github/workflows/ci.yml'), 'config');
  assert.equal(classify('docker-compose.yml'), 'config');
  assert.equal(classify('vite.config.ts'), 'config');
  assert.equal(classify('README.md'), 'docs');
  assert.equal(classify('LICENSE'), 'docs');
  assert.equal(classify('docs/setup.md'), 'docs');
  assert.equal(classify('tests/test_orders.py'), 'test');
  assert.equal(classify('src/cart.test.js'), 'test');
  assert.equal(classify('pkg/server_test.go'), 'test');
  assert.equal(classify('src/__tests__/a.js'), 'test');
  assert.equal(classify('public/logo.png'), 'asset');
  assert.equal(classify('tests/fixtures/photo.jpg'), 'asset');
  assert.equal(classify('data/blob.xyz'), 'other');
});

test('detectLanguage uses extension and well-known names', () => {
  assert.equal(detectLanguage('a/b.py'), 'Python');
  assert.equal(detectLanguage('Dockerfile'), 'Dockerfile');
  assert.equal(detectLanguage('infra/api.Dockerfile'), 'Dockerfile');
  assert.equal(detectLanguage('Makefile'), 'Makefile');
  assert.equal(detectLanguage('x.unknownext'), null);
});

test('makeIgnore: bare names match any segment, slashed patterns are anchored', () => {
  const ig = makeIgnore(['fixtures', 'web/static/**', '*.min.js']);
  assert.ok(ig('tests/fixtures/a.json'));
  assert.ok(ig('web/static/img/x.svg'));
  assert.ok(ig('lib/jquery.min.js'));
  assert.ok(!ig('web/app.js'));
  assert.ok(!ig('other/web/static/x.js'));
});

test('scanRepo walks a plain directory, skips default folders and binary content', () => {
  const dir = tmpRepo({
    'app/main.py': 'print("hi")\nprint("bye")\n',
    'README.md': '# Demo\n',
    'node_modules/lib/index.js': 'module.exports = 1;\n',
    'dist/bundle.js': 'x\n',
    'img/logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1]),
    'data/blob.dat': Buffer.from([1, 2, 0, 3]),
    'no-newline.txt': 'a\nb',
  });
  const inv = scanRepo(dir, { noGit: true, out: path.join(dir, 'handover') });
  const paths = inv.files.map((f) => f.path);
  assert.deepEqual(paths, ['README.md', 'app/main.py', 'data/blob.dat', 'img/logo.png', 'no-newline.txt']);
  const byPath = Object.fromEntries(inv.files.map((f) => [f.path, f]));
  assert.equal(byPath['app/main.py'].lines, 2);
  assert.equal(byPath['no-newline.txt'].lines, 2);
  assert.equal(byPath['img/logo.png'].binary, true);
  assert.equal(byPath['img/logo.png'].lines, null);
  assert.equal(byPath['data/blob.dat'].binary, true);
  assert.equal(inv.source, 'walk');
  assert.equal(inv.root, '..');
  assert.equal(inv.totals.files, 5);
  assert.match(inventoryMarkdown(inv), /\| Python \| 1 \| 2 \|/);
});

test('scanRepo leaves out the output folder and --ignore patterns', () => {
  const dir = tmpRepo({
    'a.js': 'a\n',
    'handover/00-scope.md': '# x\n',
    'gen/out.js': 'x\n',
  });
  const inv = scanRepo(dir, { noGit: true, out: path.join(dir, 'handover'), ignore: ['gen'] });
  assert.deepEqual(inv.files.map((f) => f.path), ['a.js']);
});

test('scanRepo rejects a missing directory', () => {
  assert.throws(() => scanRepo(path.join(os.tmpdir(), 'cbh-does-not-exist-' + Date.now())), /does not exist/);
});

test('inventory paths always use forward slashes', () => {
  const dir = tmpRepo({ 'deep/er/file.go': 'package x\n' });
  const inv = scanRepo(dir, { noGit: true });
  assert.equal(inv.files[0].path, 'deep/er/file.go');
  assert.equal(inv.root, null);
});
