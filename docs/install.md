# Install BES Amazon Community Edition

Check [GitHub Releases](https://github.com/Hex-Cross/bes-amazon/releases) for installers and SHA-256 checksums. You can also [run the app from source](development.md).

| Platform | Package |
| --- | --- |
| Windows x64 | Run the setup executable. The PHP runtime requires the Microsoft Visual C++ v14 x64 Redistributable. |
| Linux x64 | Install the Debian package on Debian or Ubuntu, or make the AppImage executable and open it. |
| macOS | Source build. Check release notes for preview availability. |
| GNU Guix | Developer launch using a compatible library environment. |

The app needs Chromium sandboxing. If Linux refuses to start the AppImage, check that your system supports unprivileged user namespaces, or try the Debian package on a supported system. Keep the sandbox enabled.
