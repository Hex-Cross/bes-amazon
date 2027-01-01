// Record the installed renderer screens with the bundled synthetic sample.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(root, 'docs', 'media');
const playwright = process.env.BES_CAPTURE_PLAYWRIGHT;
const { _electron: electron } = await import(playwright ? pathToFileURL(playwright).href : 'playwright');
const electronBinary = (await import('electron')).default;
const launcher = process.env.BES_CAPTURE_LAUNCHER;
const profile = await mkdtemp(join(tmpdir(), 'bes-guest-capture-'));
const frames = ['guest-import.png', 'guest-overview.png', 'guest-products.png'];
let app;

try {
  await mkdir(output, { recursive: true });
  const executablePath = launcher ? join(profile, 'launch-electron') : electronBinary;
  if (launcher) {
    await writeFile(executablePath, '#!/bin/sh\nexec "$BES_CAPTURE_LAUNCHER" "$BES_CAPTURE_ELECTRON" "$@"\n', { mode: 0o700 });
  }
  app = await electron.launch({
    executablePath,
    args: [root, '--user-data-dir=' + profile],
    cwd: root,
    env: {
      ...process.env,
      BES_CAPTURE_ELECTRON: electronBinary,
      XDG_CONFIG_HOME: profile,
      XDG_CACHE_HOME: profile,
      XDG_DATA_HOME: profile,
      APPDATA: profile,
      LOCALAPPDATA: profile,
    },
    chromiumSandbox: true,
  });

  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1520, height: 900 });
  const capture = async (file) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    await page.screenshot({ path: join(output, file), animations: 'disabled' });
  };

  const nav = page.getByRole('navigation', { name: 'Workspace' });
  await nav.getByRole('button', { name: 'Import Reports' }).click();
  await page.getByRole('heading', { name: 'Review details' }).waitFor();
  const sample = JSON.parse(await readFile(join(root, 'samples', 'manifest.json'), 'utf8'));
  await page.getByLabel('Amazon marketplace').fill(sample.marketplace);
  await page.getByRole('combobox', { name: /Currency/ }).selectOption(sample.currency);
  await page.getByLabel('Period start').fill(sample.from);
  await page.getByLabel('Period end').fill(sample.to);
  await page.getByLabel('Amazon report files').setInputFiles(sample.files.map((file) => join(root, 'samples', file)));
  await page.getByRole('heading', { name: 'Review details' }).click();
  await capture(frames[0]);

  await page.getByRole('button', { name: 'Try sample review' }).click();
  await page.getByText('Sample review is ready.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Export summary CSV' }).waitFor();
  await capture(frames[1]);

  const products = page.getByRole('heading', { name: 'Product review', exact: true });
  await products.waitFor();
  await products.evaluate((heading) => {
    window.scrollTo(0, window.scrollY + heading.getBoundingClientRect().top - 74);
  });
  await capture(frames[2]);

  const manifest = join(profile, 'frames.ffconcat');
  const escapePath = (file) => join(output, file).replaceAll("'", "'\\''");
  const inputs = frames.map((file) => "file '" + escapePath(file) + "'\nduration 2.75\n").join('');
  await writeFile(manifest, "ffconcat version 1.0\n" + inputs + "file '" + escapePath(frames.at(-1)) + "'\n");
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-safe', '0', '-f', 'concat', '-i', manifest,
    '-filter_complex', 'fps=4,scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse',
    '-loop', '0', join(output, 'guest-quick-start.gif'),
  ], { stdio: 'inherit' });
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}
