# Developer setup

Install Node 22.12 or later, npm and a 64-bit PHP CLI at version 8.3 or later. The worker requires a PHP build with `mbstring` and `fileinfo` available when invoked with `-n`.

```sh
php -n -v
php -n -m
npm ci
npm test
npm start
```

Set `BES_PHP_BINARY` to the absolute path of your PHP binary if it is outside your PATH. Use a graphical session where Chromium sandboxing is available.

## Test a change

1. Use the synthetic files bundled with the project. For a new parser fixture, write down the expected results independently.
2. Open the sample, import a synthetic batch and confirm that detected types, findings and totals match the inputs.
3. Export the summary CSV and check its fields. Restart the app and verify the prior review is no longer present.
4. For packaging changes, verify the installed app offline, including its sandbox, launch, import, export and uninstallation.
5. Check that commits and screenshots contain only synthetic data and releasable material.

See the [architecture summary](architecture.md) and [platform status](install.md).

## Regenerate screenshots

Use a graphical session, FFmpeg and Playwright. The capture script launches the app with a disposable profile and opens only the bundled synthetic sample. It writes to `docs/media/`.

```sh
capture_tools=$(mktemp -d)
npm install --prefix "$capture_tools" playwright@1.61.1
BES_CAPTURE_PLAYWRIGHT="$capture_tools/node_modules/playwright/index.mjs" node docs/capture.mjs
```
