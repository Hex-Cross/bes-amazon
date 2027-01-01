'use strict';

const { spawn } = require('node:child_process');
const { readFile, stat } = require('node:fs/promises');
const path = require('node:path');
const { METRICS } = require('./guest-summary.cjs');

const MAX_FILES = 6;
const MAX_FILE = 1024 * 1024;
const MAX_BATCH = 2 * MAX_FILE;
const MAX_OUTPUT = 8 * MAX_FILE;
const TIMEOUT_MS = 15_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXTENSION = /\.(?:csv|tsv|txt)$/i;
const UNSAFE_NAME = /[/\\\x00-\x1f\x7f]/;
const GUEST_FIELDS = ['marketplace', 'currency', 'from', 'to', 'sources', 'totals', 'products', 'findings', 'rows_count'];
const PRODUCT_NUMBERS = ['sales', 'spend', 'cost', 'estimated_fee', 'contribution'];
const PRODUCT_FIELDS = ['sku', 'asin', 'units', 'returned', 'status', ...PRODUCT_NUMBERS];
const DECIMAL = /^-?\d+(?:\.\d+)?$/;

function hasExactFields(value, fields) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key));
}

function guestAmount(amount) {
  return amount === null || (typeof amount === 'string' && DECIMAL.test(amount));
}

function guestQuantity(quantity) {
  return quantity === null || (Number.isSafeInteger(quantity) && quantity >= 0);
}

function guestProduct(product) {
  return hasExactFields(product, PRODUCT_FIELDS) &&
    typeof product.sku === 'string' && typeof product.asin === 'string' &&
    typeof product.status === 'string' && guestQuantity(product.units) && guestQuantity(product.returned) &&
    PRODUCT_NUMBERS.every(field => guestAmount(product[field]));
}

function validAnalysis(analysis) {
  return Boolean(hasExactFields(analysis, GUEST_FIELDS) &&
    typeof analysis.marketplace === 'string' && ['USD', 'IDR'].includes(analysis.currency) &&
    typeof analysis.from === 'string' && DATE.test(analysis.from) &&
    typeof analysis.to === 'string' && DATE.test(analysis.to) &&
    hasExactFields(analysis.totals, Object.keys(METRICS)) &&
    Object.values(analysis.totals).every(guestAmount) &&
    Array.isArray(analysis.products) && analysis.products.every(guestProduct) &&
    Array.isArray(analysis.findings) && analysis.findings.every(finding => typeof finding === 'string') &&
    Array.isArray(analysis.sources) && analysis.sources.every((source) =>
      hasExactFields(source, ['name', 'kind', 'rows']) &&
      typeof source.name === 'string' && typeof source.kind === 'string' &&
      Number.isSafeInteger(source.rows) && source.rows >= 0) &&
    Number.isSafeInteger(analysis.rows_count) && analysis.rows_count >= 0);
}

function decodeBase64(value, maxBytes) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4) {
    return null;
  }
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 0 || bytes.length > maxBytes || bytes.toString('base64') !== value) {
    return null;
  }
  return bytes;
}

function validate(payload) {
  if (!payload || typeof payload !== 'object') {
    return { error: 'Choose the marketplace, dates, currency and files for your review.' };
  }
  const { marketplace, currency, from, to, files } = payload;
  if (typeof marketplace !== 'string' || !marketplace.trim() || marketplace.length > 80 ||
      !['USD', 'IDR'].includes(currency) ||
      typeof from !== 'string' || !DATE.test(from) ||
      typeof to !== 'string' || !DATE.test(to) || from > to) {
    return { error: 'Choose a marketplace, USD or IDR, and a valid reporting period.' };
  }
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_FILES) {
    return { error: 'Choose between one and six reports.' };
  }
  let combinedBytes = 0;
  const normalizedFiles = [];
  for (const file of files) {
    if (!file || typeof file.name !== 'string' || Buffer.byteLength(file.name) > 600 ||
        UNSAFE_NAME.test(file.name) || !EXTENSION.test(file.name)) {
      return { error: 'Choose CSV, TSV or tab-delimited TXT report files.' };
    }
    const data = decodeBase64(file.base64, MAX_FILE);
    if (!data) {
      return { error: 'Each report must be a readable file between 1 byte and 1 MiB.' };
    }
    combinedBytes += data.length;
    if (combinedBytes > MAX_BATCH) {
      return { error: 'The combined reports must be no larger than 2 MiB.' };
    }
    normalizedFiles.push({ name: file.name, base64: file.base64 });
  }
  return { input: { marketplace: marketplace.trim(), currency, from, to, files: normalizedFiles } };
}

function resolveEngine({ root, packaged, resources, platform = process.platform, env = process.env }) {
  const runtime = packaged ? path.join(resources, 'runtime', 'php') : null;
  const filename = platform === 'win32' ? 'php.exe' : 'php';
  const binary = packaged ? path.join(runtime, filename) : (env.BES_PHP_BINARY || filename);
  const script = packaged
    ? path.join(resources, 'app.asar.unpacked', 'engine', 'review.php')
    : path.join(root, 'engine', 'review.php');
  const args = ['-n', '-d', 'memory_limit=128M', '-d', 'display_errors=0', '-d', 'log_errors=0',
    '-d', 'allow_url_fopen=0', '-d', 'allow_url_include=0', '-d', 'max_execution_time=14'];
  if (packaged && platform === 'win32') {
    args.push('-d', 'extension_dir=' + path.join(runtime, 'ext'), '-d', 'extension=mbstring', '-d', 'extension=fileinfo');
  }
  args.push(script);
  // PHP is a data-only worker. In particular, it never receives inherited application secrets.
  const childEnv = {};
  for (const key of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR']) {
    if (env[key]) childEnv[key] = env[key];
  }
  if (!packaged && env.PATH) childEnv.PATH = env.PATH;
  return { binary, args, cwd: path.dirname(script), env: childEnv };
}

function runWorker(command, input, timeout = TIMEOUT_MS) {
  return new Promise((resolve) => {
    let problem;
    let size = 0;
    const output = [];
    const child = spawn(command.binary, command.args, {
      cwd: command.cwd,
      env: command.env,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });

    function stop(message) {
      problem = message;
      child.kill('SIGKILL');
    }

    const timer = setTimeout(() => stop('The review timed out. Try a smaller batch.'), timeout);
    child.on('error', () => { problem = 'The local calculation engine could not start.'; });
    child.stdin.on('error', () => {
      if (!problem) problem = 'The local calculation engine could not read the reports.';
    });
    child.stdout.on('data', (chunk) => {
      if (problem) return;
      size += chunk.length;
      if (size > MAX_OUTPUT) {
        stop('The review result exceeded the supported size.');
        return;
      }
      output.push(chunk);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (problem) return resolve({ ok: false, error: problem });
      try {
        const response = JSON.parse(Buffer.concat(output).toString('utf8'));
        if (code === 0 && response?.ok === true && validAnalysis(response.analysis)) {
          return resolve({ ok: true, analysis: response.analysis });
        }
        if (response?.ok === false && typeof response.error === 'string' && response.error.length <= 2_000) {
          return resolve({ ok: false, error: response.error });
        }
      } catch {
        // A missing or malformed reply never exposes the input or process output.
      }
      return resolve({ ok: false, error: 'The local calculation engine returned an invalid result.' });
    });
    child.stdin.end(JSON.stringify(input));
  });
}

async function samplePayload(directory) {
  const { marketplace, currency, from, to, files } = JSON.parse(
    await readFile(path.join(directory, 'manifest.json'), 'utf8'),
  );
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_FILES) {
    throw new Error('Invalid sample manifest');
  }
  const contents = [];
  for (const name of files) {
    if (typeof name !== 'string' || !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_. -]+$/.test(name) ||
        name.split('/').some((part) => part === '.' || part === '..') || !EXTENSION.test(name)) {
      throw new Error('Invalid sample path');
    }
    const file = path.join(directory, ...name.split('/'));
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_FILE) throw new Error('Invalid sample size');
    contents.push({ name: path.basename(file), base64: (await readFile(file)).toString('base64') });
  }
  return { marketplace, currency, from, to, files: contents };
}

module.exports = { validate, resolveEngine, runWorker, samplePayload };
