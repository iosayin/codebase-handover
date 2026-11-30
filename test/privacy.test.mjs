import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mask, parseDenyFile, scanText } from '../src/privacy.mjs';

const rules = (text, opts) => scanText(text, opts).map((f) => f.rule);

test('flags e-mail addresses; reserved example domains are exempt by default', () => {
  assert.deepEqual(rules('Use dana@example.com or ops@service.test in examples.'), []);
  assert.deepEqual(rules('Contact jane.doe@example.com for access.', { allowReserved: false }), ['email']);
});

test('flags IPv4 addresses; documentation ranges and loopback are exempt by default', () => {
  assert.deepEqual(rules('Docs: 192.0.2.10, 203.0.113.99, 127.0.0.1, 0.0.0.0'), []);
  assert.deepEqual(rules('Server at 192.0.2.10 and 203.0.113.99', { allowDocRanges: false }), ['ipv4', 'ipv4']);
  assert.deepEqual(rules('Loopback stays exempt: 127.0.0.1', { allowDocRanges: false }), []);
  assert.deepEqual(rules('Not an address: 192.0.2.300', { allowDocRanges: false }), []);
});

test('flags private key headers and well-known key formats', () => {
  // Built from parts so this file does not itself look like it contains secrets.
  const header = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ');
  assert.deepEqual(rules(header), ['private-key']);
  assert.deepEqual(rules('key ' + 'AKIA' + 'ABCDEFGHIJKLMNOP'), ['aws-access-key-id']);
  assert.deepEqual(rules('token ' + 'ghp_' + 'a'.repeat(36)), ['github-token']);
  assert.deepEqual(rules('url postgres://' + 'app:s3cret@' + 'db.example.com/app'), ['url-credentials']);
});

test('flags long high-entropy strings but not hashes, paths or names', () => {
  assert.deepEqual(rules('secret: Zk3qP9xLm2Vb7RtY8wQe4UcN6sHj1AdG'), ['high-entropy']);
  assert.deepEqual(rules('commit 3f9c2a1b7e4d6c8a0b2e4f6a8c0e2a4b6d8f0a2c'), []);
  assert.deepEqual(rules('file src/components/checkout/PaymentSummaryPanel2.tsx'), []);
  assert.deepEqual(rules('test_cancel_order_refunds_paid_orders_exactly_once'), []);
  assert.deepEqual(rules('id 123e4567-e89b-12d3-a456-426614174000'), []);
});

test('deny-list terms match case-insensitively and are masked', () => {
  const found = scanText('Built for Northwind and NORTHWIND staff.', { denyTerms: ['northwind'] });
  assert.equal(found.length, 2);
  assert.ok(found.every((f) => f.rule === 'deny-term'));
  assert.ok(found.every((f) => !f.masked.toLowerCase().includes('northwind')));
  assert.deepEqual(parseDenyFile('# comment\n\nNorthwind\n  Acme  \n'), ['Northwind', 'Acme']);
});

test('findings never contain the matched value', () => {
  const value = 'jane.doe@example.com';
  const [f] = scanText(`mail ${value}`, { allowReserved: false });
  assert.equal(f.line, 1);
  assert.equal(f.column, 6);
  assert.ok(!f.masked.includes(value));
  assert.ok(!f.masked.includes('example'));
  assert.equal(mask('abcd'), '****');
  assert.equal(mask('abcdefghijklmnop'), 'ab******** (16 chars)');
});

test('one span is reported once even if several rules match', () => {
  const token = 'ghp_' + 'Ab1'.repeat(12);
  assert.deepEqual(rules(`x ${token}`), ['github-token']);
});
