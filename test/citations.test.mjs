import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extractCitations, formatCitations, identifierFrom, verifyCitations } from '../src/citations.mjs';

const known = new Set(['orders/services.py', 'web/app.js', 'Makefile']);

test('extracts path:line and path:start-end, in prose and in code', () => {
  const md = [
    'Cancelling happens in orders/services.py:12 and the UI is web/app.js:3-5.',
    '```',
    'see web/app.js:7',
    '```',
    'An en dash also works: orders/services.py:1\u20132, and so does ./web/app.js:2.',
  ].join('\n');
  const c = extractCitations(md, known);
  assert.deepEqual(
    c.map((x) => [x.path, x.start, x.end, x.line]),
    [
      ['orders/services.py', 12, 12, 1],
      ['web/app.js', 3, 5, 1],
      ['web/app.js', 7, 7, 3],
      ['orders/services.py', 1, 2, 5],
      ['web/app.js', 2, 2, 5],
    ],
  );
});

test('ignores URLs, times and paths that are not in the inventory', () => {
  const md = 'Call http://host:8080/x at 10:30, or see other/file.py:4 and myorders/services.py:2.';
  assert.deepEqual(extractCitations(md, known), []);
});

const names = (c) => c.candidates.map((x) => x.name);

test('collects adjacent inline-code candidates before the citation, nearest first', () => {
  const md = '`load_order` then `cancel_order` at orders/services.py:12, and `render` at web/app.js:3, plain Makefile:1';
  const c = extractCitations(md, known);
  assert.deepEqual(c.map(names), [['cancel_order', 'load_order'], ['render'], []]);
  assert.equal(c[0].candidates[0].gap, 4);
});

test('a citation inside backticks is not its own candidate; names before that span still count', () => {
  assert.deepEqual(names(extractCitations('See `orders/services.py:12`.', known)[0]), []);
  assert.deepEqual(names(extractCitations('`cancel_order` (`orders/services.py:12`)', known)[0]), ['cancel_order']);
});

test('adjacency: no citation in between', () => {
  const c = extractCitations('`cancel_order` web/app.js:1 and orders/services.py:20', known);
  assert.deepEqual(c.map(names), [['cancel_order'], []]);
});

test('adjacency: at most --adjacent characters in between', () => {
  const md = '`cancel_order` is the function that, after a long and winding detour through several words of prose, orders/services.py:20';
  assert.deepEqual(names(extractCitations(md, known)[0]), []);
  assert.deepEqual(names(extractCitations(md, known, { adjacent: 120 })[0]), ['cancel_order']);
});

test('adjacency: no sentence or clause break in between', () => {
  for (const sep of ['. Then', '; then', ' - then', '! Then']) {
    const c = extractCitations(`The cache uses \`refresh_token\`${sep} cancelling is at orders/services.py:20`, known);
    assert.deepEqual(names(c[0]), [], sep);
  }
  // a comma or "e.g." style text without a following space is fine
  assert.deepEqual(names(extractCitations('`cancel_order`, see orders/services.py:20', known)[0]), ['cancel_order']);
});

test('adjacency: no table cell boundary in between', () => {
  const c = extractCitations('| `cancel_order` | orders/services.py:20 |', known);
  assert.deepEqual(names(c[0]), []);
  const same = extractCitations('| refunds | `cancel_order` (orders/services.py:20) |', known);
  assert.deepEqual(names(same[0]), ['cancel_order']);
});

test('line lists: commas, spaces, ranges, and where the list ends', () => {
  const c = extractCitations('a orders/services.py:84,94-127 b orders/services.py:13, 21-27. c web/app.js:1,x d web/app.js:2-word', known);
  assert.deepEqual(c.map((x) => [x.raw, x.ranges.map((r) => [r.start, r.end])]), [
    ['orders/services.py:84,94-127', [[84, 84], [94, 127]]],
    ['orders/services.py:13, 21-27', [[13, 13], [21, 27]]],
    ['web/app.js:1', [[1, 1]]],
    ['web/app.js:2', [[2, 2]]],
  ]);
});

test('open-ended range is parsed and reported as broken', () => {
  const [c] = extractCitations('see orders/services.py:183- for the rest', known);
  assert.deepEqual(c.ranges, [{ start: 183, end: null, openEnded: true }]);
});

test('identifierFrom normalises names and skips paths, env vars, short and generic words', () => {
  assert.equal(identifierFrom('cancel_order'), 'cancel_order');
  assert.equal(identifierFrom('Order.cancel()'), 'cancel');
  assert.equal(identifierFrom('Billing::Invoice#total'), 'total');
  assert.equal(identifierFrom('OrderStatus.PAID'), 'PAID');
  assert.equal(identifierFrom('orders/services.py'), null);
  assert.equal(identifierFrom('services.py'), null);
  assert.equal(identifierFrom('settings.toml'), null);
  assert.equal(identifierFrom('two words'), null);
  assert.equal(identifierFrom('ORDER_TTL_MINUTES'), null);
  assert.equal(identifierFrom('DATABASE_URL'), null);
  assert.equal(identifierFrom('db'), null);
  for (const w of ['String', 'data', 'id', 'name', 'type', 'value']) assert.equal(identifierFrom(w), null, w);
});

function write(dir, rel, lines) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), lines.join('\n') + '\n');
}

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbh-cite-'));
  const lines = Array.from({ length: 120 }, (_, i) => `# line ${i + 1}`);
  lines[19] = 'def cancel_order(order_id):'; // line 20
  lines[25] = '    cancel_order_helper()'; // line 26: different word
  lines[99] = 'def disconnect():'; // line 100
  lines[109] = 'def Connect():'; // line 110: different case
  write(dir, 'orders/services.py', lines);
  fs.mkdirSync(path.join(dir, 'web'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'web', 'app.js'), 'a\r\nb\r\nc\r\n');
  return dir;
}

const check = (dir, text, opts) => verifyCitations([{ file: 'ch.md', text }], dir, known, opts);

test('multi-part citations: every part is checked, the name may be in any part', () => {
  const dir = fixture();
  const r = check(dir, [
    '`cancel_order` (orders/services.py:5,18-21)', // name inside the second part
    '`cancel_order` (orders/services.py:5, 110)', // nearest part is 5: 15 lines away
    'orders/services.py:5,121', // second part past the end
    'orders/services.py:20-',
  ].join('\n'));
  assert.deepEqual(r.results.map((x) => [x.status, x.distance]), [['ok', 0], ['drift', 15], ['broken', null], ['broken', null]]);
  assert.match(r.results[2].reason, /past the end/);
  assert.match(r.results[3].reason, /open-ended range 20-/);
});

test('drift and suspicious results explain themselves', () => {
  const dir = fixture();
  const r = check(dir, 'The refund path starts in `cancel_order` via `refund_all` (orders/services.py:60), then returns.');
  const x = r.results[0];
  assert.equal(x.status, 'suspicious');
  assert.match(x.context, /`refund_all` \(orders\/services\.py:60\)/);
  assert.ok(x.context.length <= 90);
  assert.match(x.why, /`cancel_order` is the nearest adjacent code span.*characters before.*skipped `refund_all`: not in the file/);
  const text = formatCitations(r);
  assert.match(text, /text: .*cancel_order/);
  assert.match(text, /why: /);
});

test('verifyCitations: valid, out of range, reversed, missing file', () => {
  const dir = fixture();
  const r = check(dir, ['ok orders/services.py:20 and web/app.js:1-3', 'past end orders/services.py:121', 'reversed orders/services.py:9-4', 'gone Makefile:1'].join('\n'));
  assert.equal(r.total, 5);
  assert.equal(r.valid, 2);
  assert.equal(r.broken, 3);
  const reasons = r.results.filter((x) => x.status === 'broken').map((x) => x.reason);
  assert.match(reasons[0], /past the end of the file \(120 lines\)/);
  assert.match(reasons[1], /reversed/);
  assert.match(reasons[2], /not found/);
});

test('ok within the window, drift up to --drift lines, suspicious beyond', () => {
  const dir = fixture();
  const r = check(dir, ['`cancel_order` orders/services.py:23', '`cancel_order` orders/services.py:30', '`cancel_order` orders/services.py:60'].join('\n'));
  assert.deepEqual(r.results.map((x) => [x.status, x.distance]), [['ok', 3], ['drift', 10], ['suspicious', 40]]);
  assert.deepEqual(r.results[1].suggestions, [20]);
  assert.match(r.results[1].reason, /10 lines from 30/);
  assert.equal(r.drift, 1);
  assert.equal(r.suspicious, 1);
  const wider = check(dir, '`cancel_order` orders/services.py:60', { drift: 40 });
  assert.equal(wider.results[0].status, 'drift');
});

test('ranges: inside is always ok, the window applies to both ends', () => {
  const dir = fixture();
  const r = check(dir, ['`cancel_order` orders/services.py:5-40', '`cancel_order` orders/services.py:23-30', '`cancel_order` orders/services.py:8-16'].join('\n'), { window: 0 });
  assert.deepEqual(r.results.map((x) => [x.status, x.distance]), [['ok', 0], ['drift', 3], ['drift', 4]]);
  const w = check(dir, '`cancel_order` orders/services.py:23-30', { window: 3 });
  assert.equal(w.results[0].status, 'ok');
});

test('the first candidate that occurs in the file is used; none found means unchecked', () => {
  const dir = fixture();
  const r = check(dir, [
    '`cancel_order` is called by `PaymentClient` (orders/services.py:20)', // nearest is not in the file, next one is
    '`refund_order` and `PaymentClient` orders/services.py:20', // neither is in the file
    'no code span orders/services.py:20',
    '`ORDER_TTL_MINUTES` and `id` orders/services.py:20', // only skipped candidates
  ].join('\n'));
  assert.deepEqual(r.results.map((x) => [x.status, x.checked, x.identifier]), [
    ['ok', true, 'cancel_order'],
    ['ok', false, null],
    ['ok', false, null],
    ['ok', false, null],
  ]);
  assert.equal(r.unchecked, 3);
  assert.equal(r.valid, 4);
});

test('identifier match is whole-word and case-sensitive', () => {
  const dir = fixture();
  // `connect` only occurs inside `disconnect` (line 100) and as `Connect` (line 110): not in the file
  const r = check(dir, '`connect` orders/services.py:100');
  assert.equal(r.results[0].checked, false);
  // `cancel_order` at 26 is only `cancel_order_helper`; the real definition is 6 lines away
  const s = check(dir, '`cancel_order` orders/services.py:26', { window: 3 });
  assert.equal(s.results[0].status, 'drift');
  assert.equal(s.results[0].distance, 6);
});

test('citationsFailed: broken always, drift with strict, suspicious only with strict=all', async () => {
  const { citationsFailed } = await import('../src/citations.mjs');
  const base = { broken: 0, drift: 0, suspicious: 0 };
  assert.equal(citationsFailed({ ...base, broken: 1 }), true);
  assert.equal(citationsFailed({ ...base, drift: 1 }), false);
  assert.equal(citationsFailed({ ...base, drift: 1 }, true), true);
  assert.equal(citationsFailed({ ...base, suspicious: 1 }, true), false);
  assert.equal(citationsFailed({ ...base, suspicious: 1 }, 'all'), true);
});
