param(
    [Parameter(Mandatory)]
    [ValidatePattern('^http://127\.0\.0\.1:3000/editor#deskdeck-open=[0-9a-f]{64}$')]
    [string]$Url
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
foreach ($relative in @('editor\DeskDeck-Editor.exe', 'output\DeskDeck-Editor\DeskDeck-Editor.exe')) {
    $editor = Join-Path $root $relative
    if (Test-Path -LiteralPath $editor -PathType Leaf) {
        Start-Process -FilePath $editor -ArgumentList $Url
        return
    }
}

$edge = foreach ($directory in @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA)) {
    if ($directory) {
        $candidate = Join-Path $directory 'Microsoft\Edge\Application\msedge.exe'
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            $candidate
            break
        }
    }
}

if ($edge) {
    Start-Process -FilePath $edge -ArgumentList "--app=$Url"
} else {
    Start-Process $Url
}
