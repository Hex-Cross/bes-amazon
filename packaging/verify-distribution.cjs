'use strict';

const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const asar = require('@electron/asar');
const appFiles = require('../distribution/app-files.json');
const runtimeFiles = require('../distribution/runtime-files.json');

function filesAt(root, prefix = '') {
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const name = prefix + entry.name;
    if (entry.isDirectory()) return filesAt(join(root, entry.name), name + '/');
    if (entry.isFile()) return [name];
    throw new Error('Non-regular packaged path: ' + name);
  });
}

function requireExact(label, expected, actual) {
  const extra = actual.filter(path => !expected.includes(path));
  const missing = expected.filter(path => !actual.includes(path));
  if (extra.length || missing.length) {
    throw new Error(label + ' deviates from the distribution allowlist. Extra: ' +
      extra.join(', ') + '. Missing: ' + missing.join(', '));
  }
}

exports.default = async ({ appOutDir, electronPlatformName, packager }) => {
  const resources = electronPlatformName === 'darwin'
    ? join(appOutDir, packager.appInfo.productFilename + '.app', 'Contents', 'Resources')
    : join(appOutDir, 'resources');
  const archive = join(resources, 'app.asar');
  const archivedFiles = asar.listPackage(archive).flatMap(entry => {
    // ASAR expects the host's separators. The distribution manifest consistently uses '/'.
    const relativeName = entry.slice(1);
    const info = asar.statFile(archive, relativeName, false);
    if (info.link) throw new Error('Non-regular archived path: ' + relativeName);
    return info.files ? [] : [relativeName.replaceAll('\\', '/')];
  });
  requireExact('Application archive', appFiles, archivedFiles);
  requireExact('Unpacked application files', appFiles.filter(name => name.startsWith('engine/')),
    filesAt(join(resources, 'app.asar.unpacked')));
  requireExact('Bundled PHP runtime', runtimeFiles[electronPlatformName], filesAt(join(resources, 'runtime')));
  console.log('PASS exact guest-only application and PHP runtime distribution paths');
};
