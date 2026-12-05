#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidatePattern('^v?[0-9]+\.[0-9]+\.[0-9]+$')]
    [string]$NodeVersion = '24.22.3',
    [string]$OutputDirectory,
    [string]$ApkPath
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$project = Split-Path -Parent $PSScriptRoot
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $project 'dist' }
if ($ApkPath) { $ApkPath = (Resolve-Path -LiteralPath $ApkPath).ProviderPath }
else { $ApkPath = Join-Path $project 'android\DeskDeck.apk' }
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
$nodeTag = 'v' + $NodeVersion.TrimStart('v')
$nodeFolder = "node-$nodeTag-win-x64"
$nodeZipName = "$nodeFolder.zip"
$packageName = 'deskdeck-win-x64.zip'
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$workName = 'deskdeck-build-' + [Guid]::NewGuid().ToString('N')
$work = Join-Path $tempRoot $workName
$previousTls = [Net.ServicePointManager]::SecurityProtocol

Add-Type -AssemblyName System.IO.Compression.FileSystem
New-Item -ItemType Directory -Path $work | Out-Null
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $nodeBase = "https://nodejs.org/dist/$nodeTag"
    $sums = Join-Path $work 'SHASUMS256.txt'
    $nodeZip = Join-Path $work $nodeZipName
    Write-Host "Baixando Node.js $nodeTag do site oficial..."
    Invoke-WebRequest -UseBasicParsing -Uri "$nodeBase/SHASUMS256.txt" -OutFile $sums -TimeoutSec 60
    $pattern = '^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($nodeZipName) + '$'
    $match = @(Select-String -LiteralPath $sums -Pattern $pattern)
    if ($match.Count -ne 1) { throw "O ZIP do Node nao consta no manifesto oficial de $nodeTag." }
    $expected = $match[0].Matches[0].Groups[1].Value
    Invoke-WebRequest -UseBasicParsing -Uri "$nodeBase/$nodeZipName" -OutFile $nodeZip -TimeoutSec 180
    if ((Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash -ne $expected) {
        throw 'O SHA-256 do ZIP do Node nao confere. Nenhum arquivo foi extraido.'
    }
    Write-Host 'SHA-256 do Node conferido.'
    [IO.Compression.ZipFile]::ExtractToDirectory($nodeZip, $work)
    $nodeHome = Join-Path $work $nodeFolder
    $nodeExe = Join-Path $nodeHome 'node.exe'
    $npmCli = Join-Path $nodeHome 'node_modules\npm\bin\npm-cli.js'

    $stage = Join-Path $work 'app'
    New-Item -ItemType Directory -Path $stage | Out-Null
    & (Join-Path $PSScriptRoot 'build-editor.ps1') -OutputDirectory (Join-Path $stage 'editor')
    foreach ($name in @('server', 'public', 'package.json', 'package-lock.json')) {
        Copy-Item -LiteralPath (Join-Path $project $name) -Destination $stage -Recurse
    }
    # Os cartões de Apps recebem os ícones do PC ou dos sites pelo servidor local.
    foreach ($name in @('spotify', 'discord', 'youtube', 'twitch', 'crunchyroll', 'netflix', 'soundcloud', 'disney-plus', 'hbo-max')) {
        $bundledLogo = Join-Path $stage "public\app-$name.svg"
        if (Test-Path -LiteralPath $bundledLogo -PathType Leaf) {
            Remove-Item -LiteralPath $bundledLogo
        }
    }
    $settingsLogo = Join-Path $stage 'public\app-settings.png'
    if (Test-Path -LiteralPath $settingsLogo -PathType Leaf) {
        Remove-Item -LiteralPath $settingsLogo
    }
    $privateFiles = @(Get-ChildItem -LiteralPath $stage -File -Recurse -Force |
        Where-Object {
            $_.Name -match '^(?:\.env(?:\..*)?|config\.json|pareamento\.txt|adbkey(?:\.pub)?)$' -or
            $_.Name -match '^weather-location\.json(?:\..*\.tmp)?$' -or
            $_.Name -match '^abrir-[0-9a-f]{64}\.ticket$' -or
            $_.Name -match '(?:\.local\.json(?:\..*)?|\.(?:log|jks|keystore|p12|pfx|pem))$' -or
            $_.DirectoryName -match '[\\/](?:Spotify|data|logs|backups)(?:[\\/]|$)'
        })
    if ($privateFiles.Count -gt 0) {
        throw 'O pacote contem arquivos com nomes reservados para dados locais ou chaves.'
    }
    Copy-Item -LiteralPath $nodeExe -Destination $stage
    foreach ($name in @('setup.ps1', 'desinstalar.bat')) {
        Copy-Item -LiteralPath (Join-Path $project $name) -Destination $stage
    }
    Copy-Item -LiteralPath (Join-Path $nodeHome 'LICENSE') -Destination (Join-Path $stage 'LICENSE-Node.js.txt')

    Write-Host 'Instalando dependencias a partir do package-lock.json...'
    Push-Location -LiteralPath $stage
    try {
        & $nodeExe $npmCli ci --omit=dev --ignore-scripts --no-audit --no-fund --cache (Join-Path $work 'npm-cache')
        if ($LASTEXITCODE -ne 0) { throw "npm ci falhou com codigo $LASTEXITCODE." }
    } finally {
        Pop-Location
    }

    $apk = $ApkPath
    if (Test-Path -LiteralPath $apk -PathType Leaf) {
        $apkDir = Join-Path $stage 'android'
        New-Item -ItemType Directory -Path $apkDir | Out-Null
        Copy-Item -LiteralPath $apk -Destination $apkDir
        Write-Host 'APK incluido.'
    }

    $zip = Join-Path $work $packageName
    [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    $checksums = Join-Path $work 'checksums.txt'
    Set-Content -LiteralPath $checksums -Value "$hash  $packageName" -Encoding ASCII
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    Copy-Item -LiteralPath $zip -Destination $output -Force
    Copy-Item -LiteralPath $checksums -Destination $output -Force
    Write-Host "Pacote: $(Join-Path $output $packageName)"
    Write-Host "SHA-256: $hash"
} finally {
    [Net.ServicePointManager]::SecurityProtocol = $previousTls
    $resolvedWork = (Resolve-Path -LiteralPath $work).ProviderPath
    $resolvedTemp = (Resolve-Path -LiteralPath $tempRoot).ProviderPath.TrimEnd('\')
    if ((Split-Path -Parent $resolvedWork) -eq $resolvedTemp -and (Split-Path -Leaf $resolvedWork) -eq $workName) {
        Remove-Item -LiteralPath $resolvedWork -Recurse -Force
    }
}
