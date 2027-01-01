'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { validate, resolveEngine, runWorker, samplePayload } = require('./engine.cjs');
const { guestSummaryCsv } = require('./guest-summary.cjs');

const root = path.join(__dirname, '..');
const payload = {
  marketplace: 'Amazon.com',
  currency: 'USD',
  from: '2026-12-14',
  to: '2026-12-20',
  files: [{ name: 'sales.csv', base64: Buffer.from('report data').toString('base64') }],
};
const caseData = {
  marketplace: 'Amazon.com', currency: 'USD', from: payload.from, to: payload.to,
  totals: { sales: '300.00', spend: '0.00', attributed: null, fees: '-2.40', refunds: null },
  findings: [], products: [], sources: [], rows_count: 0,
};

test('desktop rejects invalid upload metadata and bounds file count, length and bytes', () => {
  assert.deepEqual(validate(payload), { input: payload });
  const invalid = [
    { ...payload, currency: 'JPN' }, { ...payload, to: '2026-12-01' },
    { ...payload, files: [{ name: '../sales.csv', base64: 'Zg==' }] },
    { ...payload, files: [{ name: 'sales.csv', base64: 'not valid base64' }] },
    { ...payload, files: Array.from({ length: 7 }, () => payload.files[0]) },
    { ...payload, files: [
      { name: 'large.tsv', base64: Buffer.alloc(1024 * 1024 + 1).toString('base64') },
    ] },
    { ...payload, files: [
      ...Array.from({ length: 2 }, () => ({
        name: 'large.tsv', base64: Buffer.alloc(1024 * 1024).toString('base64'),
      })),
      ...payload.files,
    ] },
  ];
  for (const batch of invalid) assert.equal(typeof validate(batch).error, 'string');
});

test('packaged runtime ignores development override and has fixed paths and worker environment', () => {
  const resources = path.resolve('fake-resources');
  const result = resolveEngine({ root, packaged: true, resources, platform: 'win32',
    env: { BES_PHP_BINARY: 'ignore-me', DAZ_SECRET: 'ignore-this-too', SystemRoot: 'Windows' } });
  assert.equal(result.binary, path.join(resources, 'runtime', 'php', 'php.exe'));
  assert.equal(result.args.at(-1), path.join(resources, 'app.asar.unpacked', 'engine', 'review.php'));
  assert.equal(result.args[0], '-n');
  assert.ok(result.args.includes('extension=mbstring'));
  assert.ok(result.args.includes('extension=fileinfo'));
  assert.deepEqual(result.env, { SystemRoot: 'Windows' });
});

test('response validation rejects malformed or failed child output and kills hung children', async () => {
  function child(body) {
    return { binary: process.execPath, args: ['-e', body], cwd: root, env: {} };
  }
  const ok = JSON.stringify({ ok: true, analysis: caseData });
  assert.deepEqual(await runWorker(child('process.stdout.write(' + JSON.stringify(ok) + ')'), {}), {
    ok: true, analysis: caseData,
  });
  assert.equal((await runWorker(child('process.stdout.write("not JSON")'), {})).ok, false);
  const failed = 'process.stdout.write(' + JSON.stringify(ok) + '); process.exitCode = 2';
  assert.equal((await runWorker(child(failed), {})).ok, false);
  const product = { sku: 'S-1', asin: 'B0DEMO0001', units: 2, returned: null, sales: '100.00',
    spend: null, cost: null, estimated_fee: null, contribution: null, status: 'Missing unit cost' };
  const guestProduct = JSON.stringify({ ok: true, analysis: { ...caseData, products: [product] } });
  assert.equal((await runWorker(child('process.stdout.write(' + JSON.stringify(guestProduct) + ')'), {})).ok, true);
  for (const analysis of [
    { ...caseData, results: [] },
    { ...caseData, products: [{ ...product, evidence: [] }] },
    { ...caseData, findings: [{ message: 'Example', orderId: '123' }] },
    { ...caseData, sources: [{ name: 'sales.csv', kind: 'sales', rows: 1, sha256: 'a'.repeat(64) }] },
    { ...caseData, totals: { ...caseData.totals, fees: 3 } },
  ]) {
    const reply = JSON.stringify({ ok: true, analysis });
    assert.equal((await runWorker(child('process.stdout.write(' + JSON.stringify(reply) + ')'), {})).ok, false);
  }
  const timedOut = await runWorker(child('setInterval(() => {}, 1000)'), {}, 100);
  assert.equal(timedOut.ok, false);
  assert.match(timedOut.error, /timed out/);
});

test('bundled manifest is built from real local sample reports', async () => {
  const request = await samplePayload(path.join(root, 'samples'));
  assert.equal(request.files.length, 6);
  assert.match(request.files[0].name, /Sales and Traffic/);
  assert.ok(validate(request).input);
});

test('summary CSV contains only the guest rows and preserves exact signed money', () => {
  const analysis = {
    ...caseData,
    marketplace: 'Amazon US',
    products: [{ sku: 'private-source-sku' }],
    findings: ['private-finding'],
    sources: [{ name: 'private-filename', kind: 'returns', rows: 4 }],
  };
  const csv = guestSummaryCsv(analysis);
  assert.equal(csv, [
    '\uFEFF"BES Amazon guest summary","Amazon US",USD,2026-12-14,2026-12-20',
    '"Ad-attributed sales are separate from ordered revenue. Guest summaries do not include row-level source details."',
    '"Estimated contribution excludes actual settlement fees, refunds and other expenses."',
    'Metric,Amount,Availability',
    '"Amazon sales",300.00,Reported',
    '"Advertising spend",0.00,Reported',
    '"Ad-attributed sales",,"Missing source"',
    '"Settlement item fees",-2.40,Reported',
    '"Refund principal",,"Missing source"',
    '"Products in review",1',
    '"Findings to review",1',
    '',
  ].join('\r\n'));
  assert.doesNotMatch(csv, /private/);
});

test('summary CSV protects spreadsheet formulas and escapes quotes', () => {
  const untrusted = '\t＝"heading",other';
  assert.match(guestSummaryCsv({ ...caseData, marketplace: untrusted }), /"'\t＝""heading"",other"/u);
});
