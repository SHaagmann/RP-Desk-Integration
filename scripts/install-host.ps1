[CmdletBinding()]
param([switch]$Rotate)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'RPDesk'
$exe = Join-Path $root 'RPDeskHost.exe'
$source = Join-Path $PSScriptRoot 'host\RPDeskHost.exe'
if (!(Test-Path $source)) { throw 'Bitte install-host.ps1 im entpackten Paket ausfuehren.' }
if ((Read-Host 'Chrome und Edge mit Stream Deck fuer dieses Windows-Konto koppeln? JA eingeben') -cne 'JA') { return }
New-Item -ItemType Directory -Force -Path $root | Out-Null
if (!(Test-Path $exe) -or (Get-FileHash $source).Hash -ne (Get-FileHash $exe).Hash) {
    Copy-Item -LiteralPath $source -Destination $exe -Force
}
if ($Rotate) { & $exe --rotate }
elseif (Test-Path (Join-Path $root 'pairing.dpapi')) { & $exe --check }
else { & $exe --pair }
if ($LASTEXITCODE -ne 0) { throw 'Kopplung fehlgeschlagen. Bei beschaedigtem Schluessel mit -Rotate erneuern.' }
$name = 'com.shaagmann.rp_desk'
$manifest = Join-Path $root "$name.json"
$data = @{
    name = $name
    description = 'RP Desk Stream Deck'
    path = $exe
    type = 'stdio'
    allowed_origins = @('chrome-extension://djlcabfjgfahjmlfgmebadpibdoanimd/')
} | ConvertTo-Json
[IO.File]::WriteAllText("$manifest.tmp", $data, [Text.UTF8Encoding]::new($false))
if (Test-Path $manifest) { [IO.File]::Replace("$manifest.tmp", $manifest, "$manifest.bak") }
else { [IO.File]::Move("$manifest.tmp", $manifest) }
foreach ($browser in 'Google\Chrome','Microsoft\Edge') {
    $path = "HKCU:\Software\$browser\NativeMessagingHosts\$name"
    New-Item -Path $path -Force | Out-Null
    Set-Item -Path $path -Value $manifest
}
Write-Host 'RP Desk ist gekoppelt. Stream Deck und Browser neu starten.'
