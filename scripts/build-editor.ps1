#Requires -Version 5.1
param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$SdkDirectory
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
New-Item -ItemType Directory -Path $output -Force | Out-Null
$libraries = @(
    'lib/net462/Microsoft.Web.WebView2.Core.dll',
    'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
    'runtimes/win-x64/native/WebView2Loader.dll',
    'LICENSE.txt',
    'NOTICE.txt'
)

if ($SdkDirectory) {
    foreach ($library in $libraries) {
        Copy-Item -LiteralPath (Join-Path $SdkDirectory $library) -Destination $output -Force
    }
} else {
    $version = '1.0.3537.50'
    $package = Join-Path ([IO.Path]::GetTempPath()) ('deskdeck-webview2-' + [guid]::NewGuid().ToString('N') + '.zip')
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    try {
        $source = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
        Invoke-WebRequest -UseBasicParsing -Uri $source -OutFile $package -TimeoutSec 60
        $zip = [IO.Compression.ZipFile]::OpenRead($package)
        try {
            foreach ($library in $libraries) {
                $entry = $zip.GetEntry($library)
                if (!$entry) { throw "Biblioteca WebView2 ausente: $library" }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $output $entry.Name), $true)
            }
        } finally { $zip.Dispose() }
    } finally {
        if (Test-Path -LiteralPath $package) { Remove-Item -LiteralPath $package -Force }
    }
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path $output 'DeskDeck-Editor.exe'
$compilerArgs = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', "/out:$exe",
    "/win32icon:$(Join-Path $project 'public\brand\icon.ico')",
    '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
    "/reference:$(Join-Path $output 'Microsoft.Web.WebView2.Core.dll')",
    "/reference:$(Join-Path $output 'Microsoft.Web.WebView2.WinForms.dll')",
    (Join-Path $project 'desktop\Editor.cs'))
& $csc @compilerArgs
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o editor do Desk Deck.' }
