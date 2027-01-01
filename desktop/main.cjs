'use strict';

const { app, BrowserWindow, dialog, ipcMain, protocol, session } = require('electron');
const { readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { validate, resolveEngine, runWorker, samplePayload } = require('./engine.cjs');
const { guestSummaryCsv } = require('./guest-summary.cjs');

const SESSION = 'bes-amazon-local';
const ENTRY = 'bes://app/index.html';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
  "font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
  "object-src 'none'; frame-src 'none'; worker-src 'none'";
const MIME = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8',
  '.mjs': 'text/javascript; charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
protocol.registerSchemesAsPrivileged([{ scheme: 'bes', privileges: { standard: true, secure: true } }]);

let window;
let latest;
let reviewing = false;
let exporting = false;

const failure = (error) => ({ ok: false, error });
const sampleDirectory = () => path.join(app.getAppPath(), 'samples');

function isLocalUrl(url) {
  const { protocol, host, username, password } = new URL(url);
  return protocol === 'bes:' && host === 'app' && !username && !password;
}

function fromApp(event) {
  const frame = event.senderFrame;
  if (!window || !frame || event.sender !== window.webContents || frame !== event.sender.mainFrame) return false;
  const url = new URL(frame.url);
  return isLocalUrl(url) && url.pathname === '/index.html' && !url.search;
}

function localContent(root) {
  return async (request) => {
    const url = new URL(request.url);
    if (!isLocalUrl(url) || request.method !== 'GET' ||
        !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(url.pathname)) {
      return new Response(null, { status: 404 });
    }
    const contentType = MIME[path.extname(url.pathname)];
    if (!contentType) return new Response(null, { status: 404 });
    try {
      const name = path.join(root, ...url.pathname.slice(1).split('/'));
      const bytes = await readFile(name);
      return new Response(bytes, {
        headers: {
          'Content-Type': contentType,
          'Content-Security-Policy': CSP,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  };
}

function openWindow(local) {
  window = new BrowserWindow({
    title: 'BES Amazon Community Edition',
    width: 1340,
    height: 900,
    minWidth: 760,
    minHeight: 600,
    backgroundColor: '#f5f7fa',
    webPreferences: {
      session: local,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
    },
  });
  window.setMenu(null);
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  window.on('closed', () => { window = undefined; latest = undefined; });
  return window.loadURL(ENTRY);
}

async function review(command, payload, sample = false) {
  if (reviewing) return failure('A review is already running. Try again in a moment.');
  reviewing = true;
  latest = undefined;
  const owner = window;
  try {
    const selection = validate(sample ? await samplePayload(sampleDirectory()) : payload);
    if (selection.error) return failure(selection.error);
    const result = await runWorker(command, selection.input);
    if (result.ok) {
      if (window === owner) latest = result.analysis;
      return { ...result, isSample: sample };
    }
    return result;
  } finally {
    reviewing = false;
  }
}

async function saveSummary(owner, analysis) {
  if (exporting) return failure('An export is already open. Finish it before starting another.');
  exporting = true;
  try {
    const chosen = await dialog.showSaveDialog(owner, {
      title: 'Save guest summary CSV',
      defaultPath: 'bes-amazon-guest-summary.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (chosen.canceled || !chosen.filePath) return { ok: true, canceled: true };
    await writeFile(chosen.filePath, guestSummaryCsv(analysis), { mode: 0o600 });
    return { ok: true };
  } finally {
    exporting = false;
  }
}

function handlers(command) {
  function handle(channel, callback, error) {
    ipcMain.handle('bes:' + channel, async (event, payload) => {
      try {
        if (!fromApp(event)) return failure('This action is unavailable.');
        return await callback(payload);
      } catch {
        return failure(error || 'This action could not be completed. Try again.');
      }
    });
  }

  handle('review', (payload) => review(command, payload), 'The selected reports could not be reviewed.');
  handle('sample', () => review(command, null, true), 'The bundled sample could not be opened.');
  handle('export-csv', () => latest
    ? saveSummary(window, latest)
    : failure('Review a report before exporting it.'), 'The summary CSV could not be saved.');
}

async function selfTest(command) {
  let passed = false;
  try {
    const result = await review(command, null, true);
    passed = result.ok && result.analysis.totals.sales === '4911.04' &&
      result.analysis.products.length === 13 && result.analysis.rows_count === 95 &&
      result.analysis.products.find((row) => row.sku === 'NL-02')?.contribution === '-28.32';
  } catch {
    // This check uses packaged synthetic data only.
  }
  const message = JSON.stringify({ ok: passed, check: 'packaged synthetic Amazon review' }) + '\n';
  const exitCode = passed ? 0 : 1;
  if (process.env.BES_SELF_TEST_RESULT) {
    await writeFile(process.env.BES_SELF_TEST_RESULT, message, { mode: 0o600 });
    app.exit(exitCode);
    return;
  }
  process.stdout.on('error', () => app.exit(exitCode));
  process.stdout.write(message, () => app.exit(exitCode));
}

const isSelfTest = process.argv.includes('--self-test');
const unsafeStartup = !isSelfTest && app.commandLine.hasSwitch('no-sandbox');
if (!isSelfTest && !unsafeStartup && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    if (unsafeStartup) {
      const message = 'BES Amazon needs Chromium sandboxing to open financial reports. ' +
        'Remove the --no-sandbox startup option. On Linux, check your distribution’s guidance for running sandboxed Chromium apps.';
      process.stderr.write(message + '\n');
      const timeout = setTimeout(() => app.exit(1), 15_000);
      try {
        await dialog.showMessageBox({ type: 'error', title: 'BES Amazon requires sandboxing', message, buttons: ['Close'] });
      } finally {
        clearTimeout(timeout);
        app.exit(1);
      }
      return;
    }
    const root = app.getAppPath();
    const command = resolveEngine({ root, packaged: app.isPackaged, resources: process.resourcesPath });
    if (isSelfTest) {
      await selfTest(command);
      return;
    }
    const local = session.fromPartition(SESSION, { cache: false });
    local.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    local.setPermissionCheckHandler(() => false);
    local.webRequest.onBeforeRequest(({ url }, callback) => {
      callback({ cancel: !isLocalUrl(url) && !url.startsWith('data:') && !url.startsWith('blob:') });
    });
    local.protocol.handle('bes', localContent(path.join(root, 'ui')));
    handlers(command);
    await openWindow(local);
    app.on('activate', () => {
      if (!window) openWindow(local).catch(() => app.quit());
    });
    app.on('second-instance', () => {
      if (window?.isMinimized()) window.restore();
      window?.focus();
    });
  }).catch(() => {
    if (!isSelfTest) dialog.showErrorBox('BES Amazon', 'The local app could not start.');
    app.exit(1);
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
