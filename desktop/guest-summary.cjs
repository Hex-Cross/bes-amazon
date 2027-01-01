'use strict';

const METRICS = Object.freeze({
  sales: 'Amazon sales',
  spend: 'Advertising spend',
  attributed: 'Ad-attributed sales',
  fees: 'Settlement item fees',
  refunds: 'Refund principal',
});

function field(value) {
  const text = String(value ?? '');
  const possibleFormula = /^[\s\p{Cc}\p{Cf}]*[=+\-@]/u.test(text.normalize('NFKC'));
  const safe = possibleFormula && !/^-\d+(?:\.\d+)?$/.test(text) ? "'" + text : text;
  return /[,"\r\n\t ]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

function guestSummaryCsv(analysis) {
  const rows = [
    ['BES Amazon guest summary', analysis.marketplace, analysis.currency, analysis.from, analysis.to],
    ['Ad-attributed sales are separate from ordered revenue. Guest summaries do not include row-level source details.'],
    ['Estimated contribution excludes actual settlement fees, refunds and other expenses.'],
    ['Metric', 'Amount', 'Availability'],
    ...Object.entries(METRICS).map(([key, label]) => {
      const value = analysis.totals[key];
      return [label, value, value === null ? 'Missing source' : 'Reported'];
    }),
    ['Products in review', analysis.products.length],
    ['Findings to review', analysis.findings.length],
  ];
  return '\uFEFF' + rows.map((row) => row.map(field).join(',')).join('\r\n') + '\r\n';
}

module.exports = { guestSummaryCsv, METRICS };
