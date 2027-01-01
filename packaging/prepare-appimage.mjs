import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const launcher = new URL('./node_modules/app-builder-lib/out/targets/appimage/appImageUtil.js', import.meta.url);
const source = readFileSync(launcher, 'utf8');
const sourceHash = createHash('sha256').update(source).digest('hex');
const upstreamHash = '70cdc560883573fa65246fbea08dd923a4905dc147769995ceb7257658a9980c';
const patchedHash = 'c2176e151600874236f589c35ddf711464d055cc54feb09ccb9a6dd46477b866';
const fallback = /# Use 'unshare -Ur true' as a heuristic to detect whether user namespaces are available\.[\s\S]*?NO_SANDBOX=\(--no-sandbox\)\nfi/;
const sandboxCheck = `# BES requires Chromium sandboxing for regular desktop use.
if [ $HAVE_NO_SANDBOX -eq 0 ] && ! unshare -Ur true 2>/dev/null ; then
  echo 'BES Amazon needs a working Chromium sandbox. Use the Debian package on a supported configuration if sandboxing is unavailable for AppImage.' >&2
  trap - EXIT
  exit 1
fi`;

if (sourceHash === patchedHash) {
  console.log('BES AppImage sandbox policy already installed.');
} else {
  if (sourceHash !== upstreamHash || !fallback.test(source)) {
    throw new Error('The pinned Electron Builder AppImage launcher changed. Review its sandbox handling before building.');
  }

  const patched = source.replace(fallback, sandboxCheck);
  const actualHash = createHash('sha256').update(patched).digest('hex');
  if (actualHash !== patchedHash) throw new Error('Unexpected result preparing the sandboxed BES AppImage launcher.');

  writeFileSync(launcher, patched);
  console.log('BES AppImage sandbox policy installed.');
}
