param(
    [Parameter(Mandatory=$true)]
    [string]$Installer
)
$ErrorActionPreference = 'Stop'
$Installer = (Resolve-Path $Installer).Path

$install = Start-Process -FilePath $Installer -ArgumentList '/S' -PassThru -Wait
if ($install.ExitCode -ne 0) { throw "Installer exit code: $($install.ExitCode)" }

$exe = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Recurse -Filter 'bes-amazon-community.exe' |
    Select-Object -First 1
if (-not $exe) { throw 'Installed program was not found in the current user profile.' }

$shortcut = 'BES Amazon Community Edition.lnk'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$programs = [Environment]::GetFolderPath('Programs')
if (-not (Test-Path (Join-Path $desktop $shortcut))) { throw 'Desktop shortcut missing.' }
if (-not (Get-ChildItem $programs -Recurse -Filter $shortcut)) { throw 'Start Menu shortcut missing.' }

$env:BES_SELF_TEST_RESULT = Join-Path $env:RUNNER_TEMP 'bes-amazon-windows-smoke.json'
$test = Start-Process -FilePath $exe.FullName -ArgumentList '--self-test' -PassThru -Wait
if ($test.ExitCode -ne 0 -or -not (Test-Path $env:BES_SELF_TEST_RESULT)) {
    throw "Packaged application self-test failed. Exit code: $($test.ExitCode)"
}
Get-Content $env:BES_SELF_TEST_RESULT

$uninstaller = Get-ChildItem $exe.DirectoryName -Filter 'Uninstall *.exe' | Select-Object -First 1
if (-not $uninstaller) { throw 'Uninstaller missing.' }
$uninstall = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -PassThru -Wait
if ($uninstall.ExitCode -ne 0 -or (Test-Path $exe.FullName)) { throw 'Uninstallation failed.' }
if (Test-Path (Join-Path $desktop $shortcut)) { throw 'Desktop shortcut remained after uninstallation.' }
if (Get-ChildItem $programs -Recurse -Filter $shortcut) { throw 'Start Menu shortcut remained after uninstallation.' }
Write-Output 'PASS: installed app, both shortcuts, packaged self-test, and uninstallation.'
