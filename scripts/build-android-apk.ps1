#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Java = $env:JAVA_HOME,
    [Parameter(Mandatory)][string]$Keystore,
    [string]$KeyAlias = 'deskdeck',
    [string]$OutputApk,
    [string]$ApplicationId
)
$ErrorActionPreference = 'Stop'
if (-not $Sdk -or -not $Java -or -not $env:DESKDECK_ANDROID_KEY_PASSWORD) {
    throw 'Configure ANDROID_HOME, JAVA_HOME e DESKDECK_ANDROID_KEY_PASSWORD.'
}
$android = Join-Path (Split-Path -Parent $PSScriptRoot) 'android'
if (-not $OutputApk) { $OutputApk = Join-Path $android 'DeskDeck.apk' }
$tools = Join-Path $Sdk 'build-tools\35.0.0'
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$key = (Resolve-Path -LiteralPath $Keystore).ProviderPath
$work = Join-Path $android 'build'
$versionName = (Get-Content -LiteralPath (Join-Path $android '../package.json') -Raw | ConvertFrom-Json).version
$version = [version]($versionName -split '-', 2)[0]
$versionCode = $version.Major * 1000000 + $version.Minor * 1000 + $version.Build

function Run-Tool($File, [string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falhou: $File" }
}
New-Item -ItemType Directory -Path $work -Force | Out-Null
$classes = Join-Path $work 'classes'
New-Item -ItemType Directory -Path $classes -Force | Out-Null
$resources = Join-Path $work 'resources.zip'
$res = Join-Path $work 'res'
New-Item -ItemType Directory -Path $res -Force | Out-Null
Copy-Item -Path (Join-Path $android 'res\*') -Destination $res -Recurse -Force
$iconDir = Join-Path $res 'drawable-nodpi'
New-Item -ItemType Directory -Path $iconDir -Force | Out-Null
$public = Join-Path (Split-Path -Parent $android) 'public'
$icon = Join-Path $public 'brand\icon-192.png'
if (-not (Test-Path -LiteralPath $icon -PathType Leaf)) { $icon = Join-Path $public 'icon-192.png' }
Copy-Item -LiteralPath $icon -Destination (Join-Path $iconDir 'deskdeck.png') -Force
$unsigned = Join-Path $work 'unsigned.apk'
$aligned = Join-Path $work 'aligned.apk'
$signed = Join-Path $work 'signed.apk'
$javaExe = Join-Path $Java 'bin\java.exe'
Run-Tool (Join-Path $tools 'aapt2.exe') @('compile','--dir',$res,'-o',$resources)
$linkArgs = @('link','-I',$platform,'--manifest',(Join-Path $android 'AndroidManifest.xml'),'--version-code',"$versionCode",'--version-name',$versionName,'-o',$unsigned,$resources)
if ($ApplicationId) { $linkArgs += @('--rename-manifest-package',$ApplicationId) }
Run-Tool (Join-Path $tools 'aapt2.exe') $linkArgs
Run-Tool (Join-Path $Java 'bin\javac.exe') @('-source','8','-target','8','-encoding','UTF-8','-classpath',$platform,'-d',$classes,(Join-Path $android 'src\app\deskdeck\panel\MainActivity.java'))
$compiled = @(Get-ChildItem -LiteralPath $classes -Recurse -Filter '*.class' | Select-Object -ExpandProperty FullName)
Run-Tool $javaExe (@('-cp',(Join-Path $tools 'lib\d8.jar'),'com.android.tools.r8.D8','--min-api','24','--lib',$platform,'--output',$work) + $compiled)
Run-Tool (Join-Path $Java 'bin\jar.exe') @('uf',$unsigned,'-C',$work,'classes.dex')
Run-Tool (Join-Path $tools 'zipalign.exe') @('-f','4',$unsigned,$aligned)
$signer = Join-Path $tools 'lib\apksigner.jar'
Run-Tool $javaExe @('-jar',$signer,'sign','--ks',$key,'--ks-key-alias',$KeyAlias,'--ks-pass','env:DESKDECK_ANDROID_KEY_PASSWORD','--v4-signing-enabled','false','--out',$signed,$aligned)
Run-Tool $javaExe @('-jar',$signer,'verify','--print-certs',$signed)
Copy-Item -LiteralPath $signed -Destination $OutputApk -Force
