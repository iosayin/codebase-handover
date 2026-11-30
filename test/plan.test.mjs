import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, parseSections, planSkeleton, sectionFiles } from '../src/plan.mjs';
import { chapterSection, checkCoverage, mentionsPath } from '../src/coverage.mjs';

const inventory = { files: ['a/one.py', 'a/two.py', 'b/three.js', 'README.md'].map((path) => ({ path })) };

test('planSkeleton lists every file with an empty section', () => {
  const parsed = parseSections(planSkeleton(inventory));
  assert.equal(parsed.malformed.length, 0);
  assert.equal(parsed.rows.length, 4);
  assert.ok(parsed.rows.every((r) => r.section === ''));
});

test('plan check passes when every file is in exactly one section', () => {
  const tsv = 'section\tpath\ncore\ta/one.py\ncore\ta/two.py\nweb\tb/three.js\ndocs\tREADME.md\n';
  const r = checkPlan(inventory, parseSections(tsv));
  assert.equal(r.ok, true);
  assert.deepEqual(r.sections, [
    { name: 'core', files: 2 },
    { name: 'docs', files: 1 },
    { name: 'web', files: 1 },
  ]);
});

test('plan check reports unassigned, duplicated, unknown and malformed rows', () => {
  const tsv = [
    'section\tpath',
    'core\ta/one.py',
    'web\ta/one.py',
    'web\t./b/three.js',
    'web\tb/missing.js',
    'Bad Name\tREADME.md',
    'no-tab-here',
  ].join('\n');
  const r = checkPlan(inventory, parseSections(tsv), { maxFiles: 1 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.unassigned, ['a/two.py', 'README.md']);
  assert.deepEqual(r.multiple, [{ path: 'a/one.py', sections: ['core', 'web'] }]);
  assert.deepEqual(r.unknown, [{ path: 'b/missing.js', line: 5 }]);
  assert.equal(r.malformed.length, 2);
  assert.deepEqual(r.oversized.map((s) => s.name), ['web']);
});

test('chapterSection accepts plain, suffixed and numbered names, longest section wins', () => {
  const names = ['orders', 'orders-api', 'web'];
  assert.equal(chapterSection('chapters/orders.md', names), 'orders');
  assert.equal(chapterSection('chapters/orders-life-cycle.md', names), 'orders');
  assert.equal(chapterSection('chapters/03-orders-api.md', names), 'orders-api');
  assert.equal(chapterSection('chapters/04-web-ui.md', names), 'web');
  assert.equal(chapterSection('chapters/notes.md', names), null);
});

test('mentionsPath needs the whole path', () => {
  assert.ok(mentionsPath('see `a/one.py` for details', 'a/one.py'));
  assert.ok(mentionsPath('| a/one.py | role |', 'a/one.py'));
  assert.ok(mentionsPath('(a/one.py:12)', 'a/one.py'));
  assert.ok(!mentionsPath('see xa/one.py', 'a/one.py'));
  assert.ok(!mentionsPath('see a/one.py.bak', 'a/one.py'));
  assert.ok(!mentionsPath('see a/one.py/x', 'a/one.py'));
});

test('coverage lists files a chapter does not mention and sections without a chapter', () => {
  const tsv = 'core\ta/one.py\ncore\ta/two.py\nweb\tb/three.js\ndocs\tREADME.md\n';
  const sections = sectionFiles(inventory, parseSections(tsv));
  const r = checkCoverage(sections, [
    { file: 'chapters/01-core.md', text: 'The entry point is a/one.py:1.' },
    { file: 'chapters/02-web.md', text: '| b/three.js | client |' },
    { file: 'chapters/zz-extra.md', text: '' },
  ]);
  assert.equal(r.ok, false);
  const core = r.sections.find((s) => s.name === 'core');
  assert.deepEqual(core.missing, ['a/two.py']);
  assert.deepEqual(r.missingChapters, ['docs']);
  assert.deepEqual(r.orphanChapters, ['chapters/zz-extra.md']);
});
