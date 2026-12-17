$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'RPDesk'
$name = 'com.shaagmann.rp_desk'
foreach ($browser in 'Google\Chrome','Microsoft\Edge') {
    $path = "HKCU:\Software\$browser\NativeMessagingHosts\$name"
    if (Test-Path $path) { Remove-Item -LiteralPath $path -Force }
}
$exe = Join-Path $root 'RPDeskHost.exe'
if (Test-Path $exe) {
    & $exe --forget
    if ($LASTEXITCODE -ne 0) { throw 'Schluessel konnte nicht geloescht werden.' }
}
foreach ($file in "$name.json","$name.json.bak","$name.json.tmp","RPDeskHost.exe","pairing.dpapi") {
    $path = Join-Path $root $file
    if (Test-Path $path) { Remove-Item -LiteralPath $path -Force }
}
