param(
  [string]$Serial = '',
  [switch]$Restore
)

$ErrorActionPreference = 'Stop'
$adb = 'D:\Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $adb)) { $adb = 'adb' }

$adbArgs = @()
if ($Serial) { $adbArgs += @('-s', $Serial) }

function Invoke-Adb([string[]]$CmdArgs) {
  & $adb @adbArgs @CmdArgs
  if ($LASTEXITCODE -ne 0) { throw "adb failed: $($CmdArgs -join ' ')" }
}

Write-Host 'Checking ADB connection...'
$devices = & $adb devices | Select-String '\tdevice$'
if (-not $devices) { throw 'No authorized ADB device connected.' }

$modDir = (& $adb @adbArgs shell "su -c 'for d in /data/adb/modules/*; do [ -f `"`$d/module.prop`" ] && grep -qi `"netproxy`" `"`$d/module.prop`" && echo `"`$d`" && break; done'").Trim()
if (-not $modDir) { throw 'NetProxy module not found under /data/adb/modules/.' }
Write-Host "Found NetProxy module at: $modDir"

if ($Restore) {
  Write-Host 'Restoring upstream webroot backup...'
  Invoke-Adb @('shell', "su -c 'if [ -d `"$modDir/webroot.upstream.bak`" ]; then rm -rf `"$modDir/webroot`" && mv `"$modDir/webroot.upstream.bak`" `"$modDir/webroot`" && echo RESTORED; else echo NO_BACKUP; exit 1; fi'")
  Write-Host 'Done! Upstream WebUI restored.'
  exit 0
}

$localWebroot = Join-Path $PSScriptRoot '..\webroot'
if (-not (Test-Path (Join-Path $localWebroot 'index.html'))) {
  throw "Local webroot not found at $localWebroot"
}

$tmpStage = '/data/local/tmp/netproxy_custom_webroot'
Invoke-Adb @('shell', "rm -rf $tmpStage && mkdir -p $tmpStage")
Invoke-Adb @('push', "$localWebroot/.", "$tmpStage/")

$installCmd = @"
set -e
if [ -d "$modDir/webroot" ] && [ ! -d "$modDir/webroot.upstream.bak" ]; then
  mv "$modDir/webroot" "$modDir/webroot.upstream.bak"
fi
rm -rf "$modDir/webroot"
mkdir -p "$modDir/webroot"
cp -a "$tmpStage/." "$modDir/webroot/"
find "$modDir/webroot" -type d -exec chmod 0755 {} +
find "$modDir/webroot" -type f -exec chmod 0644 {} +
rm -rf "$tmpStage"
ls -la "$modDir/webroot"
"@

Invoke-Adb @('shell', "su -c '$($installCmd -replace "`r`n", '; ')'")
Write-Host "Deployed custom WebUI to $modDir/webroot successfully!"
Write-Host 'Open KernelSU Manager -> Modules -> NetProxy -> WebUI to use it.'
