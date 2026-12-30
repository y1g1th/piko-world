param(
  [Parameter(Mandatory=$true, Position=0)]
  [string]$ServerUrl
)

$ErrorActionPreference = "Stop"

# Normalize https:// -> wss:// and http:// -> ws://
$clean = $ServerUrl.Trim().TrimEnd('/')
if ($clean -match '^https://') {
  $clean = $clean -replace '^https://', 'wss://'
} elseif ($clean -match '^http://') {
  $clean = $clean -replace '^http://', 'ws://'
} elseif ($clean -notmatch '^wss?://') {
  $clean = "wss://$clean"
}

Write-Host "=================================================" -ForegroundColor Cyan
Write-Host "  PikoHaven RP - Canli Sunuculu APK Derleyici" -ForegroundColor Cyan
Write-Host "  Sunucu Adresi: $clean" -ForegroundColor Yellow
Write-Host "=================================================" -ForegroundColor Cyan

$env:VITE_MP_SERVER_URL = $clean
$env:JAVA_HOME = "C:\Users\yigit\.local\jdk21\jdk-21.0.13.1+2"
$env:ANDROID_HOME = "C:\Users\yigit\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\build-tools\35.0.0;$env:PATH"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $root "client")

npm.cmd run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx.cmd cap copy android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Set-Location (Join-Path $root "client\android")
.\gradlew.bat assembleRelease --no-daemon
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$apk = Join-Path $root "client\android\app\build\outputs\apk\release\app-release.apk"
$outDir = Join-Path $root "releases"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outApk = Join-Path $outDir "PikoHaven-RP.apk"
Copy-Item -Force $apk $outApk

& "$env:ANDROID_HOME\build-tools\35.0.0\apksigner.bat" verify $outApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$fi = Get-Item $outApk
Write-Host ""
Write-Host ("HAZIR! Canli sunuculu APK: {0} ({1:N2} MB)" -f $fi.FullName, ($fi.Length / 1MB)) -ForegroundColor Green
Write-Host "Bu APK'yi telefona kurdugunda dogrudan $clean sunucusuna baglanir!" -ForegroundColor Green
