'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('Chromium without sandbox cannot start an ordinary desktop session', async () => {
  const observed = [];
  const ready = Promise.resolve();
  const started = Promise.withResolvers();
  const emitter = {
    commandLine: {
      appendSwitch() {},
      hasSwitch: (name) => name === 'no-sandbox',
    },
    requestSingleInstanceLock: () => assert.fail('Blocked launch requested the real profile lock'),
    getAppPath: () => assert.fail('Blocked launch reached the engine and workspace'),
    whenReady: () => ready,
    on() {},
    exit: (code) => started.resolve(code),
  };
  const electron = {
    app: emitter,
    protocol: { registerSchemesAsPrivileged() {} },
    dialog: { showMessageBox: async (options) => observed.push(options) },
  };
  const request = {
    argv: ['bes-amazon', '--no-sandbox'],
    stderr: { write: (message) => observed.push({ message }) },
  };
  const main = path.join(__dirname, 'main.cjs');
  vm.runInNewContext(readFileSync(main, 'utf8'), {
    process: request,
    setTimeout,
    clearTimeout,
    require: (id) => id === 'electron' ? electron : require(id),
  }, { filename: main });
  assert.equal(await started.promise, 1);
  assert.equal(observed.length, 2);
  assert.match(observed[0].message, /--no-sandbox/);
  assert.equal(observed[1].title, 'BES Amazon requires sandboxing');
});
