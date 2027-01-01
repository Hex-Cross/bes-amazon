# Rebuild BES Amazon Community Edition installers

Run these commands from the repository root. Builds require internet access for the pinned source and build tools. Installed BES does not require internet.

## Linux x64

The packaging container compiles PHP on Ubuntu 22.04 to target glibc 2.35 or newer, then uses Debian 12 for Electron packaging. The Linux worker links the eligible GCC runtime library statically and carries its notices. This keeps it independent of a distribution-specific libgcc search path without broadening the child process environment.

```sh
docker build -t bes-amazon-build -f packaging/Dockerfile.linux .
docker run --rm --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$PWD:/src" bes-amazon-build sh -ec '
    npm ci
    npm --prefix packaging ci --ignore-scripts
    mkdir -p packaging/runtime
    cp -a /opt/bes-php/php packaging/runtime/php
    export BES_TEST_PHP="$PWD/packaging/runtime/php/php"
    npm test
    node packaging/prepare-appimage.mjs
    ./packaging/node_modules/.bin/electron-builder --config packaging/electron-builder.yml --linux AppImage deb --x64 --publish never
  '
python3 packaging/checksums.py dist
```

Start from an empty ignored `packaging/runtime` directory when switching platforms. The Docker images have pinned digests. APT dependencies use the security updates available for those images when rebuilt, so installer hashes may differ between independent builds.

CI tests `.deb` install, uninstall and packaged financial sample review, then tests the AppImage through its extracted launcher. It runs both formats in Debian and Ubuntu containers with networking disabled. A graphical AppImage session requires a working FUSE or extraction setup, Chromium user namespace sandbox and a normal display. The launcher exits with an explanation when it cannot create a sandbox. Use the Debian package on supported Debian or Ubuntu systems where the AppImage sandbox is unavailable.

## Windows x64

Use Windows, Node.js 24 and Python 3.12. The runtime comes from the official PHP non-thread-safe x64 ZIP. The installer has no network bootstrap and does not bundle Microsoft's libraries. The x64 Microsoft Visual C++ v14 Redistributable must already be installed. [Microsoft's supported downloads](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist)

```powershell
npm ci
npm --prefix packaging ci --ignore-scripts
python packaging/php-runtime.py --target windows
./packaging/node_modules/.bin/electron-builder.cmd --config packaging/electron-builder.yml --win nsis --x64 --publish never
$env:RUNNER_TEMP = $env:TEMP
$installer = Get-ChildItem dist -Filter '*-setup.exe'
./packaging/verify-windows.ps1 -Installer $installer.FullName
python packaging/checksums.py dist
```

Run the install/uninstall smoke on a disposable test profile. It installs a current-user copy, opens the bundled synthetic review, verifies shortcuts and uninstalls the package. The initial beta installer is unsigned. Code signing and native Windows 10 hardware acceptance are separate from the GitHub Windows Server and Windows 11 smoke checks.

## Runtime source and replacement

The PHP runtime sits in `resources/runtime/php/`, separate from the Electron and BES code. `SOURCE.txt` in that directory records the exact vendor source archive, SHA-256 and build flags. Unix users can rebuild PHP from the same source with `python3 packaging/php-runtime.py --target unix --output <empty-path>` and replace their copy of the runtime with an ABI-compatible build. Windows users can replace the PHP runtime with the official x64 build and required extensions. The app loads fileinfo and mbstring explicitly on Windows, and expects both compiled in on Unix. For an AppImage, extract the image and replace the files inside its runnable directory.

The distributed notices cover PHP, Zend, libmbfl, libmagic and other components included by the upstream runtime. Electron provides its corresponding license and Chromium notices. Runtime build tools in `packaging/node_modules` do not ship in the installed application.

## Release

The **Desktop verification** workflow checks dependencies and scans tracked source and Git history before the optional publish job. Linux and Windows produce installers and SHA-256 manifest files. An authorized maintainer can then dispatch the workflow against an existing reviewed version tag with publication enabled. The publish job verifies that the tag matches the package version and builds, validates the artifact checksums, and uploads the installers plus a combined manifest. The matching PHP source archive is published alongside the installers. The optional macOS Arm64 preview stays a CI artifact pending macOS verification, Developer ID signing and notarization.
