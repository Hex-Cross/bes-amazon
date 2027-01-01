'use strict';

const byId = (id) => document.getElementById(id);
const screens = ['overview', 'import', 'guide'];
const metrics = [
  ['sales', 'Ordered product sales'],
  ['spend', 'Advertising spend'],
  ['fees', 'Settlement item fees'],
  ['refunds', 'Refund principal'],
];
const productFields = [
  ['sku', 'SKU', 'identifier'],
  ['asin', 'ASIN', 'identifier'],
  ['contribution', 'Est. contribution', 'amount'],
  ['sales', 'Ordered sales', 'amount'],
  ['spend', 'Ad spend', 'amount'],
  ['cost', 'Unit cost', 'amount'],
  ['estimated_fee', 'Est. fee per unit', 'amount'],
  ['units', 'Units ordered', 'number'],
  ['returned', 'Units returned', 'number'],
  ['status', 'Review status', 'status'],
];
const sourceNames = {
  sales: 'Sales and Traffic by Child ASIN',
  advertising: 'Sponsored Products Advertised Product',
  campaign: 'Sponsored Products Campaign',
  placement: 'Sponsored Products Placement',
  targeting: 'Sponsored Products Targeting',
  settlement: 'Settlement V2',
  returns: 'FBA customer returns',
  fee_preview: 'FBA fee preview',
  costs: 'Seller unit costs',
};
const revenueNote = 'Ad-attributed sales are reported separately from ordered revenue.';
const estimateNote = 'Estimated contribution uses ordered sales, reported unit costs and matched ad spend. Settlement fees, refunds and unallocated costs are outside the estimate. Fee previews are per unit. Unavailable values indicate missing or uncertain information. Scroll the table sideways to see all columns.';

let review = null;
let isSample = false;
let busy = false;

function element(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  for (const [key, value] of Object.entries(options.attrs ?? {})) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function button(text, action, variant = 'outline') {
  const control = element('button', {className: 'button ' + variant, text, attrs: {type: 'button'}});
  control.addEventListener('click', action);
  return control;
}

function heading(level, text) {
  return element('h' + level, {text});
}

function paragraph(text, className = '') {
  return element('p', {text, className});
}

function money(value, currency) {
  if (value === null || value === undefined || value === '') return 'Unavailable';
  const negative = value.startsWith('-');
  const [integer, fraction] = value.replace(/^-/, '').split('.');
  const separator = currency === 'IDR' ? '.' : ',';
  const readable = integer.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  return (negative ? '−' : '') + (currency === 'IDR' ? 'Rp ' : '$') + readable + (fraction ? '.' + fraction : '');
}

function sampleButton() {
  const control = button('Try sample review', openSample);
  control.dataset.sample = '';
  control.disabled = busy;
  return control;
}

function notify(text, type = 'success') {
  const feedback = byId('feedback');
  feedback.textContent = text;
  feedback.className = 'notice ' + type;
  feedback.hidden = !text;
}

function openScreen(screen) {
  if (!screens.includes(screen)) return;
  for (const name of screens) byId(name + '-screen').hidden = name !== screen;
  for (const tab of byId('navigation').querySelectorAll('button')) {
    if (tab.dataset.screen === screen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  const title = byId(screen + '-title');
  title.tabIndex = -1;
  title.focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function makeTable(caption, fields, rows, {pageSize = 0} = {}) {
  if (!rows.length) return paragraph('There are no entries in this review.', 'help');
  const renderHeader = ([, label, format]) => element('th', {
    text: label, attrs: {scope: 'col'}, className: format === 'amount' ? 'number' : format,
  });
  const renderRow = (row) => element('tr', {}, row.map((value, index) => {
    const format = fields[index][2];
    const className = format === 'amount' || format === 'number' ? 'number'
      : format === 'identifier' && String(value).length > 11 ? '' : format;
    return element('td', {text: value ?? 'Unavailable', className});
  }));
  const body = element('tbody');
  const table = element('table', {}, [
    element('caption', {className: 'sr-only', text: caption}),
    element('thead', {}, [element('tr', {}, fields.map(renderHeader))]),
    body,
  ]);
  const viewport = element('div', {className: 'table-viewport'}, [table]);
  if (fields.length >= 5) {
    viewport.setAttribute('tabindex', '0');
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', caption);
  }
  const tableArea = element('div', {className: 'data-table'}, [viewport]);
  const count = pageSize || rows.length;
  let currentPage = 0;
  const renderPage = () => body.replaceChildren(...rows.slice(currentPage * count, (currentPage + 1) * count).map(renderRow));
  renderPage();
  if (rows.length > count) {
    const label = element('span', {attrs: {role: 'status'}});
    const previous = button('Previous', () => page(-1));
    const next = button('Next', () => page(1));
    function page(delta) {
      currentPage += delta;
      renderPage();
      previous.disabled = currentPage === 0;
      next.disabled = (currentPage + 1) * count >= rows.length;
      label.textContent = (currentPage * count + 1) + '–' + Math.min((currentPage + 1) * count, rows.length) + ' of ' + rows.length;
      if ((delta > 0 && next.disabled) || (delta < 0 && previous.disabled)) (delta > 0 ? previous : next).focus();
    }
    page(0);
    tableArea.append(element('div', {className: 'table-footer'}, [label, element('div', {className: 'actions'}, [previous, next])]));
  }
  return tableArea;
}

function panel(title, nodes) {
  return element('section', {className: 'panel detail-panel'}, [heading(2, title), ...nodes]);
}

function renderOverview() {
  const target = byId('overview-body');
  byId('review-actions').hidden = !review;
  byId('overview-subtitle').textContent = review
    ? [review.marketplace, review.from + ' to ' + review.to, review.currency].join(' · ')
    : 'Reconcile your Amazon exports in one offline workspace.';

  if (!review) {
    target.replaceChildren(element('div', {className: 'panel empty-state'}, [
      heading(2, 'Bring your Amazon reports together'),
      paragraph('Import sales, advertising, settlement and unit cost reports to see your reported totals and which entries need a closer look.'),
      element('div', {className: 'actions'}, [button('Import reports', () => openScreen('import'), 'primary'), sampleButton()]),
    ]));
    return;
  }

  const totals = element('dl', {className: 'metrics'}, metrics.map(([key, label]) => {
    const value = review.totals[key];
    return element('div', {className: 'metric'}, [
      element('dt', {text: label}),
      element('dd', {text: money(value, review.currency), className: value === null ? 'unknown' : ''}),
    ]);
  }));
  const productRows = review.products.map((product) => productFields.map(([key, , format]) => {
    const value = product[key];
    return format === 'amount' ? money(value, review.currency) : value === '' ? 'Unavailable' : value;
  }));
  const sourceFields = [['name', 'File'], ['kind', 'Report type'], ['rows', 'Rows', 'number']];
  const sourceRows = review.sources.map((source) => [source.name, sourceNames[source.kind] ?? source.kind, source.rows]);
  const reviewFindings = review.findings.length
    ? element('ul', {className: 'findings'}, review.findings.map((finding) => element('li', {text: finding})))
    : paragraph('No findings were recorded for these files.', 'help');
  target.replaceChildren(
    ...(isSample ? [paragraph('Sample review · Synthetic Amazon exports', 'sample-label')] : []),
    totals,
    panel('Ad-attributed sales', [element('strong', {text: money(review.totals.attributed, review.currency)}), paragraph(revenueNote, 'help')]),
    panel('Product review', [paragraph(estimateNote, 'help'), makeTable('Product review', productFields, productRows, {pageSize: 20})]),
    panel('Findings to review', [reviewFindings]),
    panel('Detected report types', [makeTable('Detected report types', sourceFields, sourceRows)]),
  );
}

async function request(action) {
  if (!window.bes) return {ok: false, error: 'Open BES Amazon with the desktop application to work with reports.'};
  try {
    return await action();
  } catch {
    return {ok: false, error: 'BES Amazon could not complete the request. Try again.'};
  }
}

function setBusy(next) {
  busy = next;
  for (const control of document.querySelectorAll('[data-sample], #analyze-button, #export-summary')) control.disabled = next;
}

function clearReview() {
  if (!review) return;
  review = null;
  isSample = false;
  renderOverview();
}

function showReview(analysis, sample = false) {
  review = analysis;
  isSample = sample;
  renderOverview();
  openScreen('overview');
}

async function openSample() {
  if (busy) return;
  setBusy(true);
  clearReview();
  notify('Analyzing the sample reports…', 'info');
  const result = await request(() => window.bes.sample());
  setBusy(false);
  if (!result.ok) {
    notify(result.error, 'error');
    return;
  }
  showReview(result.analysis, true);
  notify('Sample review is ready.');
}

function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({name: file.name, base64: reader.result.split(',', 2)[1]}), {once: true});
    reader.addEventListener('error', () => reject(new Error('The selected report could not be read.')), {once: true});
    reader.readAsDataURL(file);
  });
}

async function analyze(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget;
  const fileList = Array.from(form.elements.files.files);
  const error = byId('import-error');
  error.hidden = true;
  clearReview();
  const fields = {
    marketplace: form.elements.marketplace.value.trim(),
    currency: form.elements.currency.value,
    from: form.elements.from.value,
    to: form.elements.to.value,
  };
  if (!fields.marketplace || fields.from > fields.to) {
    error.textContent = 'Enter a marketplace and choose an end date on or after the start date.';
    error.hidden = false;
    return;
  }
  if (!fileList.length || fileList.length > 6 || fileList.some((file) => file.size < 1 || file.size > 1024 * 1024)
    || fileList.reduce((sum, file) => sum + file.size, 0) > 2 * 1024 * 1024) {
    error.textContent = 'Choose one to six nonempty files within 1 MiB per file and 2 MiB total.';
    error.hidden = false;
    return;
  }
  setBusy(true);
  notify('Analyzing the selected reports…', 'info');
  const result = await request(async () => window.bes.review({...fields, files: await Promise.all(fileList.map(encodeFile))}));
  setBusy(false);
  if (!result.ok) {
    notify('');
    error.textContent = result.error;
    error.hidden = false;
    return;
  }
  form.elements.files.value = '';
  renderSelectedFiles();
  showReview(result.analysis);
  notify('Review is ready. Examine the findings before using the results.');
}

function renderSelectedFiles() {
  const list = byId('selected-files');
  const files = Array.from(byId('import-form').elements.files.files);
  list.replaceChildren(...files.map((file) => element('li', {text: file.name})));
  list.hidden = !files.length;
}

async function exportSummary() {
  if (!review || busy) return;
  setBusy(true);
  const result = await request(() => window.bes.exportCsv());
  setBusy(false);
  if (!result.ok) notify(result.error, 'error');
  else if (!result.canceled) notify('Summary CSV exported.');
}

byId('navigation').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-screen]');
  if (tab) {
    notify('');
    openScreen(tab.dataset.screen);
  }
});
for (const control of document.querySelectorAll('[data-open]')) {
  control.addEventListener('click', () => {
    notify('');
    openScreen(control.dataset.open);
  });
}
for (const control of document.querySelectorAll('[data-sample]')) control.addEventListener('click', openSample);
byId('import-form').addEventListener('submit', analyze);
byId('import-form').elements.files.addEventListener('change', renderSelectedFiles);
byId('export-summary').addEventListener('click', exportSummary);
renderOverview();
