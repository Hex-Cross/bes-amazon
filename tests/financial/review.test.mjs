import assert from 'node:assert/strict';
import guestSummary from '../../desktop/guest-summary.cjs';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const php = process.env.BES_TEST_PHP || 'php';
const engine = fileURLToPath(new URL('../../engine/review.php', import.meta.url));
const sampleDirectory = new URL('../../samples/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', sampleDirectory), 'utf8'));
const reviewContext = {
    marketplace: manifest.marketplace,
    currency: manifest.currency,
    from: manifest.from,
    to: manifest.to,
};
const product = 'B0DEMO0001';
const salesHeader = 'Child ASIN,SKU,Units Ordered,Ordered Product Sales';
const adHeader = 'Start Date,End Date,Campaign Name,Ad Group Name,Advertised SKU,Advertised ASIN,Spend,7 Day Total Sales,Currency';
const costHeader = 'SKU,ASIN,Unit Cost,Currency';

function source(name, data) {
    return {name, base64: Buffer.from(data).toString('base64')};
}

function sample(path) {
    return source(basename(path), readFileSync(new URL(path, sampleDirectory)));
}

function invoke(files, context = reviewContext) {
    const process = spawnSync(php, ['-n', engine], {
        input: JSON.stringify({...context, files}),
        encoding: 'utf8',
        maxBuffer: 4 * 1024 * 1024,
        timeout: 10_000,
    });
    assert.ifError(process.error);
    assert.equal(process.signal, null);
    assert.equal(process.stderr, '', 'the child must not leak diagnostics to stderr');
    const response = JSON.parse(process.stdout);
    assert.equal(typeof response.ok, 'boolean');
    if (response.ok) assert.equal(process.status, 0);
    return response;
}

function review(files, context) {
    const reply = invoke(files, context);
    assert.equal(reply.ok, true, JSON.stringify(reply));
    return reply.analysis;
}

function reject(files, expectedError, context) {
    const reply = invoke(files, context);
    assert.equal(reply.ok, false);
    assert.equal(Object.hasOwn(reply, 'analysis'), false, 'invalid input cannot return a partial report');
    assert.match(reply.error, expectedError);
}

function findings(analysis) {
    return analysis.findings.join('\n');
}

const sampleBatch = manifest.files.map(sample);
const simpleSales = `${salesHeader}\n${product},DEMO,2,100.00\n`;
const simpleAds = `${adHeader}\n2026-12-14,2026-12-20,DEMO,Exact,DEMO,${product},8.15,20.50,USD\n`;
const simpleCosts = `${costHeader}\nDEMO,${product},15.00,USD\n`;

test('the six source formats match the independent example calculation', () => {
    const analysis = review(sampleBatch);
    assert.deepEqual(analysis.totals, manifest.totals);
    assert.equal(analysis.rows_count, manifest.rowsCount);
    assert.equal(analysis.products.length, manifest.displayedProducts);
    assert.deepEqual(analysis.sources.map(({kind}) => kind), [
        'sales', 'advertising', 'costs', 'settlement', 'returns', 'fee_preview',
    ]);
    assert.equal(analysis.products.reduce((sum, row) => sum + (row.returned ?? 0), 0), manifest.returnedUnits);
    const products = new Map(analysis.products.map(row => [`${row.sku}:${row.asin}`, row]));
    for (const expected of manifest.products) {
        const actual = products.get(`${expected.sku}:${expected.asin}`);
        assert.ok(actual, expected.sku);
        for (const field of ['units', 'sales', 'spend', 'cost', 'returned', 'estimated_fee', 'contribution', 'status']) {
            assert.equal(actual[field], expected[field], `${expected.sku} ${field}`);
        }
    }
    for (const expected of manifest.expectedFindings) assert.ok(findings(analysis).includes(expected), expected);
    for (const excluded of manifest.expectedMissingFindings) assert.ok(!findings(analysis).includes(excluded), excluded);
});

test('only guest-visible totals, products, findings and source summaries leave the worker', () => {
    const analysis = review(sampleBatch);
    assert.deepEqual(Object.keys(analysis).sort(), [
        'currency', 'findings', 'from', 'marketplace', 'products', 'rows_count', 'sources', 'to', 'totals',
    ]);
    for (const entry of analysis.sources) {
        assert.deepEqual(Object.keys(entry).sort(), ['kind', 'name', 'rows']);
    }
    for (const row of analysis.products) {
        assert.deepEqual(Object.keys(row).sort(), [
            'asin', 'contribution', 'cost', 'estimated_fee', 'returned', 'sales', 'sku', 'spend', 'status', 'units',
        ]);
    }
});

test('the CSV export includes only the guest summary and preserves exact amounts', () => {
    const analysis = review(sampleBatch);
    const csv = guestSummary.guestSummaryCsv(analysis);
    assert.ok(csv.startsWith('\ufeff'));
    assert.equal(csv.split('\r\n').length, 12);
    for (const row of [
        '"Amazon sales",4911.04,Reported',
        '"Advertising spend",770.50,Reported',
        '"Ad-attributed sales",1771.92,Reported',
        '"Settlement item fees",84.79,Reported',
        '"Refund principal",69.97,Reported',
        '"Products in review",13',
        '"Findings to review",9',
    ]) assert.ok(csv.split('\r\n').includes(row), row);
    for (const value of ['NL-01', 'B0DEMO0001', '000-0000000-0000001', ...sampleBatch.map(file => file.name)]) {
        assert.equal(csv.includes(value), false, `excluded value: ${value}`);
    }
    const salesOnly = review([source('sales.csv', simpleSales)]);
    assert.ok(guestSummary.guestSummaryCsv(salesOnly).includes('"Refund principal",,"Missing source"'));
});

test('identical imports are deterministic and reordered or renamed files keep the same totals', () => {
    const original = review(sampleBatch);
    const reordered = review([...sampleBatch].reverse().map(input => ({...input, name: `copy-${input.name}`})));
    assert.deepEqual(review(sampleBatch), original);
    assert.deepEqual(reordered.totals, original.totals);
});

test('an exact duplicate file does not add money, but a conflicting export is rejected', () => {
    const sales = source('sales.csv', simpleSales);
    const repeated = review([sales, {...sales, name: 'copy.csv'}]);
    assert.deepEqual(repeated.totals, review([sales]).totals);
    assert.equal(repeated.rows_count, 1);
    assert.equal(repeated.totals.sales, '100.00');
    assert.match(findings(repeated), /Repeated file excluded/);
    reject([
        sales, source('overlap.csv', simpleSales.replace('100.00', '110.00')),
    ], /same report type may overlap/);
});

test('settlement duplicate rows suppress affected fee and refund totals', () => {
    const data = readFileSync(new URL(manifest.files[3], sampleDirectory), 'utf8');
    const settlementLine = data.split('\n')[3];
    const analysis = review([source('settlement.tsv', data + settlementLine + '\n')]);
    assert.equal(analysis.totals.fees, null);
    assert.equal(analysis.totals.refunds, null);
    assert.match(findings(analysis), /Repeated settlement rows need review/);
});

test('fee previews and FBA return quantities do not become actual fees or refunds', () => {
    const analysis = review([sample(manifest.files[4]), sample(manifest.files[5])]);
    assert.equal(analysis.totals.fees, null);
    assert.equal(analysis.totals.refunds, null);
    assert.ok(analysis.products.some(row => row.estimated_fee === '4.13' && row.returned === 1));
});

test('estimated contribution omits other charges and keeps attributed sales out of revenue', () => {
    const sales = source('sales.csv', simpleSales);
    const ads = source('ads.csv', simpleAds);
    const analysis = review([
        sales, ads, source('costs.csv', simpleCosts),
        source('campaign.csv', 'Campaign Name,Budget,Impressions,Clicks,Spend,7 Day Total Sales\nDEMO,25,70,3,8.15,20.50\n'),
    ]);
    assert.equal(analysis.totals.sales, '100.00');
    assert.equal(analysis.totals.attributed, '20.50');
    assert.equal(analysis.totals.spend, '8.15');
    assert.equal(analysis.products[0].contribution, '61.85');
    assert.match(analysis.products[0].status, /before fees, returns and other expenses/);
    const missingCosts = review([sales, ads]);
    assert.equal(missingCosts.products[0].cost, null);
    assert.equal(missingCosts.products[0].contribution, null);
    assert.match(missingCosts.products[0].status, /Missing unit cost/);
});

test('whole IDR amounts preserve exact value and fractional IDR is rejected', () => {
    const idr = {...reviewContext, marketplace: 'Indonesia', currency: 'IDR'};
    const sales = source('sales.csv', simpleSales.replace('100.00', '1234567'));
    const ads = source('ads.csv', simpleAds.replace('8.15,20.50,USD', '150001,450000,IDR'));
    const costs = source('costs.csv', simpleCosts.replace('15.00,USD', '250003,IDR'));
    const analysis = review([sales, ads, costs], idr);
    assert.equal(analysis.totals.sales, '1234567');
    assert.equal(analysis.totals.attributed, '450000');
    assert.equal(analysis.products[0].contribution, '584560');
    reject([source('fractional.csv', simpleSales.replace('100.00', '1234567.50'))], /whole IDR amounts/, idr);
    reject([source('currency.csv', simpleAds)], /different currency/, idr);
});

test('contribution uses exact decimal strings beyond JavaScript integer precision', () => {
    const sales = source('sales.csv', simpleSales.replace('2,100.00', '100,100.00'));
    const costs = source('costs.csv', simpleCosts.replace('15.00', '999999999999.99'));
    const analysis = review([sales, source('ads.csv', simpleAds), costs]);
    assert.equal(analysis.products[0].contribution, '-99999999999907.15');
});

test('partial advertising coverage prevents the contribution estimate and an outside export fails', () => {
    const analysis = review([
        source('sales.csv', simpleSales),
        source('ads.csv', simpleAds.replace('2026-12-14', '2026-12-16')),
        source('costs.csv', simpleCosts),
    ]);
    assert.equal(analysis.products[0].contribution, null);
    assert.match(analysis.products[0].status, /period coverage/);
    reject(manifest.rejectedFiles.map(sample), /outside the review period/);
});

test('CSV parsing honors UTF-8 BOM, CRLF, escaped quotes and multiline records', () => {
    const csv = `\ufeff${salesHeader},Title\r\n${product},DEMO,2,100.00,"A, ""quoted""\r\nproduct"\r\n`;
    const analysis = review([source('quoted.csv', csv)]);
    assert.equal(analysis.totals.sales, '100.00');
    assert.equal(analysis.sources[0].rows, 1);
});

test('incompatible report types, broken text and batches over the row limit fail clearly', () => {
    reject([source('table.xlsx', simpleSales)], /CSV|TSV|TXT|format/i);
    reject([source('unrecognized.csv', 'a,b\n1,2\n')], /headers/);
    reject([source('undecodable.csv', Buffer.concat([Buffer.from(simpleSales), Buffer.from([0xff, 0xfe])]))], /UTF-8|columns|encoding/i);
    reject([source('quotes.csv', `${salesHeader},Title\n${product},DEMO,2,100.00,"Unclosed\n`)], /invalid quoted field/);
    const rows = Array.from({length: 501}, (_, index) => `B0DEMO${String(index).padStart(4, '0')},DEMO-${index},1,1.00`).join('\n');
    reject([source('large.csv', `${salesHeader}\n${rows}\n`)], /500 rows/);
});

test('daily ads outside the review and contradictory ad dates cannot contribute spend', () => {
    const daily = 'Date,Advertised SKU,Advertised ASIN,Campaign Name,Ad Group Name,Spend,Sales\n';
    reject([source('daily.csv', daily + `2026-01-01,DEMO,${product},Campaign,Group,9.00,20.00\n`)], /outside the review period/);
    const conflicting = 'Date,' + adHeader + `\n2026-12-14,2026-12-16,2026-12-20,DEMO,Exact,DEMO,${product},8.15,20.50,USD\n`;
    reject([source('conflicting.csv', conflicting)], /outside its declared start and end dates/);
});

test('incomplete ad attribution leaves ordered sales and ad spend available', () => {
    const campaign = 'Campaign Name,Budget,Impressions,Clicks,Spend,Sales\nCampaign 1,25,70,3,8.15,20.50\nCampaign 2,25,90,6,10.00,\n';
    const analysis = review([source('sales.csv', simpleSales), source('campaign.csv', campaign)]);
    assert.equal(analysis.totals.sales, '100.00');
    assert.equal(analysis.totals.spend, '18.15');
    assert.equal(analysis.totals.attributed, null);
    assert.match(findings(analysis), /does not provide them for every row/);
});

test('summary-only settlements and fee previews from a different marketplace are rejected', () => {
    const settlement = readFileSync(new URL(manifest.files[3], sampleDirectory), 'utf8');
    reject([source('settlement.tsv', settlement.split('\n').slice(0, 2).join('\n') + '\n')], /settlement transaction rows/);
    const preview = readFileSync(new URL(manifest.files[5], sampleDirectory), 'utf8').replaceAll('\tUS\t', '\tCA\t');
    reject([source('preview.tsv', preview)], /different Amazon marketplace/);
});
