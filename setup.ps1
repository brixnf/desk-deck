#Requires -Version 5.1
<#
.SYNOPSIS
Instala, atualiza, repara ou desinstala o Desk Deck para a conta atual.
.DESCRIPTION
Sem parametros, consulta a release mais recente. Use -Version para escolher
uma tag. -Yes ativa o inicio automatico sem perguntar, -NoAutostart o remove
e -NoStart deixa o servidor parado. -InstallAndroid instala o APK no Android
autorizado conectado e ativa a abertura via USB. -Uninstall preserva os dados; -Purge
tambem remove os dados do Desk Deck. -DryRun mostra o plano sem gravar arquivos.
-PackageDirectory usa um ZIP e checksums.txt locais da versao indicada por -Version.
#>
[CmdletBinding()]
param(
    [switch]$Yes,
    [switch]$NoAutostart,
    [switch]$NoStart,
    [switch]$InstallAndroid,
    [string]$Version,
    [switch]$Uninstall,
    [switch]$Purge,
    [switch]$DryRun,
    [string]$Repository,
    [string]$PackageDirectory
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$publishedRepository = ''
$publishedVersion = ''
if (-not $Repository) { $Repository = $publishedRepository }
if (-not $Repository) { $Repository = $env:DESKDECK_REPO }
if (-not $Version) { $Version = $publishedVersion }
$zipName = 'deskdeck-win-x64.zip'
$root = Join-Path $env:LOCALAPPDATA 'DeskDeck'
$app = Join-Path $root 'app'
$controlPath = Join-Path $root 'deskdeck-control.ps1'
$toolsPath = Join-Path $root 'platform-tools'
$defaultData = Join-Path $env:APPDATA 'DeskDeck'
$data = if ($env:DESKDECK_DATA -and $env:DESKDECK_DATA.Trim()) {
    $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($env:DESKDECK_DATA.Trim())
} else { $defaultData }
$data = [IO.Path]::GetFullPath($data)
if ($data -ieq [IO.Path]::GetPathRoot($data)) { throw 'Escolha uma subpasta para DESKDECK_DATA.' }
$data = $data.TrimEnd('\')
$configFile = Join-Path $data 'config.json'
$programs = [Environment]::GetFolderPath('Programs', 'DoNotVerify')
$startup = [Environment]::GetFolderPath('Startup', 'DoNotVerify')
$openLink = Join-Path $programs 'Abrir Desk Deck.lnk'
$editorLink = Join-Path $programs 'Abrir Editor do Desk Deck.lnk'
$stopLink = Join-Path $programs 'Parar Desk Deck.lnk'
$startupLink = Join-Path $startup 'Desk Deck.lnk'

# O mesmo controle e usado pelo instalador e pelos atalhos do Windows.
$controlSource = @'
param(
    [Parameter(Mandatory)][ValidateSet('Start', 'Open', 'OpenEditor', 'Stop', 'Status')][string]$Action,
    [Parameter(Mandatory)][string]$AppDirectory,
    [Parameter(Mandatory)][string]$DataDirectory
)
$ErrorActionPreference = 'Stop'
$node = Join-Path $AppDirectory 'node.exe'
$entry = Join-Path $AppDirectory 'server\index.js'
function Open-DeskDeckBrowser([string]$Page) {
    $bytes = New-Object byte[] 32
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $random.GetBytes($bytes)
        $ticket = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($ticket))).Replace('-', '').ToLowerInvariant()
    } finally {
        $random.Dispose()
        $sha.Dispose()
    }
    $cutoff = [DateTime]::UtcNow.AddMinutes(-2)
    Get-ChildItem -LiteralPath $DataDirectory -Filter 'abrir-*.ticket' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -cmatch '^abrir-[0-9a-f]{64}\.ticket$' -and $_.LastWriteTimeUtc -lt $cutoff } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
    $file = Join-Path $DataDirectory ('abrir-' + $hash + '.ticket')
    $stream = [IO.File]::Open($file, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    $stream.Dispose()
    try {
        $url = 'http://127.0.0.1:3000' + $Page + '#deskdeck-open=' + $ticket
        if ($Page -eq '/editor') {
            & (Join-Path $AppDirectory 'server\open-editor.ps1') -Url $url
        } else {
            Start-Process $url
        }
    } catch {
        Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
        throw
    }
}
$commandTail = [regex]::Escape('"' + $entry + '"') + '\s*$'
$processes = @(Get-CimInstance -ClassName Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.ExecutablePath -ieq $node -and $_.CommandLine -match $commandTail })
if ($Action -eq 'Status') { return ($processes.Count -gt 0) }
if ($Action -eq 'Stop') {
    foreach ($match in $processes) {
        $process = Get-Process -Id $match.ProcessId -ErrorAction SilentlyContinue
        if ($process -and $process.Path -ieq $node) {
            Stop-Process -InputObject $process -ErrorAction SilentlyContinue
            if (-not $process.WaitForExit(10000)) { throw 'O Desk Deck demorou para parar.' }
        }
    }
    return
}
if ($processes.Count) {
    $server = Get-Process -Id $processes[0].ProcessId -ErrorAction Stop
} else {
    # Ferramentas abertas pelo servidor podem manter a pasta de trabalho em uso.
    $runtimeDirectory = Split-Path -Parent $AppDirectory
    $previousData = $env:DESKDECK_DATA
    try {
        $env:DESKDECK_DATA = $DataDirectory
        $server = Start-Process -FilePath $node -ArgumentList ('"' + $entry + '"') -WorkingDirectory $runtimeDirectory -WindowStyle Hidden -PassThru
    } finally {
        $env:DESKDECK_DATA = $previousData
    }
}
$ready = $false
for ($i = 0; $i -lt 25 -and -not $server.HasExited; $i++) {
    try {
        $state = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 1
        $listener = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
        if ($state.ready -and $listener.OwningProcess -contains $server.Id) {
            $ready = $true
            break
        }
    } catch {
        # A porta pode estar abrindo. Tenta novamente enquanto o processo estiver ativo.
    }
    Start-Sleep -Milliseconds 400
}
if ($ready) {
    if ($Action -eq 'Open') { Open-DeskDeckBrowser '/' }
    if ($Action -eq 'OpenEditor') { Open-DeskDeckBrowser '/editor' }
    return
}
throw ('O servidor nao iniciou em 127.0.0.1:3000. Se houver outro Desk Deck aberto, pare-o. Confira o log em ' + $DataDirectory)
'@
$control = [scriptblock]::Create($controlSource)

function Assert-Windows {
    $architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $windows = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    if ($architecture -ne 'AMD64' -or [int]$windows.CurrentBuildNumber -lt 22000 -or $windows.InstallationType -ne 'Client') {
        throw 'O Desk Deck requer Windows 11 x64.'
    }
}

function Remove-OwnedDirectory([string]$Parent, [string]$Name) {
    $target = Join-Path $Parent $Name
    if (-not (Test-Path -LiteralPath $target)) { return }
    $parentItem = Get-Item -LiteralPath $Parent -Force
    $item = Get-Item -LiteralPath $target -Force
    if (-not $item.PSIsContainer -or $item.Parent.FullName.TrimEnd('\') -ine $parentItem.FullName.TrimEnd('\') -or $item.Name -ine $Name -or
        (($parentItem.Attributes -bor $item.Attributes) -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Pasta inesperada: $target"
    }
    [IO.Directory]::Delete($item.FullName, $true)
}

function Read-Config {
    if (-not (Test-Path -LiteralPath $configFile)) {
        return [pscustomobject]@{ adbPath = ''; spotifyClientId = ''; codexPath = ''; soundpadPath = '' }
    }
    $raw = Get-Content -LiteralPath $configFile -Raw -Encoding UTF8
    if ($raw -notmatch '^\s*\{') { throw "O arquivo $configFile precisa conter um objeto JSON." }
    $config = $raw | ConvertFrom-Json
    if ($config -isnot [pscustomobject]) { throw "O arquivo $configFile precisa conter um objeto JSON." }
    return $config
}

function Save-AdbPath($Config, [string]$Adb, [string]$Id, [bool]$EnableAndroid) {
    if ([string]$Config.adbPath -ceq $Adb -and (-not $EnableAndroid -or $Config.androidAutoOpen -eq $true)) { return }
    $Config | Add-Member -MemberType NoteProperty -Name adbPath -Value $Adb -Force
    if ($EnableAndroid) { $Config | Add-Member -MemberType NoteProperty -Name androidAutoOpen -Value $true -Force }
    New-Item -ItemType Directory -Path $data -Force | Out-Null
    $stagedConfig = Join-Path $data "config.json.$Id.tmp"
    $backupConfig = Join-Path $data "config.json.$Id.bak"
    try {
        $json = ($Config | ConvertTo-Json -Depth 100) + [Environment]::NewLine
        [IO.File]::WriteAllText($stagedConfig, $json, (New-Object Text.UTF8Encoding($false)))
        if (Test-Path -LiteralPath $configFile) { [IO.File]::Replace($stagedConfig, $configFile, $backupConfig) }
        else { [IO.File]::Move($stagedConfig, $configFile) }
    } finally {
        if (Test-Path -LiteralPath $stagedConfig) { Remove-Item -LiteralPath $stagedConfig -Force }
        if (Test-Path -LiteralPath $backupConfig) { Remove-Item -LiteralPath $backupConfig -Force }
    }
}

function Find-Adb($Config) {
    foreach ($candidate in @($Config.adbPath, (Join-Path $toolsPath 'adb.exe'))) {
        if ($candidate -is [string] -and $candidate -and [IO.Path]::IsPathRooted($candidate) -and
            (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return (Get-Item -LiteralPath $candidate).FullName
        }
    }
    $command = Get-Command 'adb.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { return $command.Source }
}

function Get-ReleaseTag {
    if ($PackageDirectory -and -not $Version) { throw 'Informe -Version ao usar -PackageDirectory.' }
    if (-not $PackageDirectory -and $Repository -notmatch '^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_][A-Za-z0-9_.-]*$') {
        throw 'Informe -Repository usuario/desk-deck ou baixe o setup.ps1 da pagina Releases.'
    }
    if ($Version) {
        if ($Version -notmatch '^v?[0-9]+\.[0-9]+\.[0-9]+(?:-rc\.[1-9][0-9]*)?$') {
            throw 'Use -Version X.Y.Z ou -Version X.Y.Z-rc.N.'
        }
        return ('v' + $Version.TrimStart('v', 'V'))
    }
    $release = Invoke-RestMethod -UseBasicParsing -Uri "https://api.github.com/repos/$Repository/releases/latest" -TimeoutSec 30
    if ($release.tag_name -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+$') {
        throw 'Nao foi encontrada uma release estavel com tag vX.Y.Z.'
    }
    return $release.tag_name
}

function Set-Shortcut([string]$ShortcutPath, [string]$Action) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $ShortcutPath) -Force | Out-Null
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($ShortcutPath)
    $link.TargetPath = Join-Path $PSHOME 'powershell.exe'
    $link.Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}" -Action {1} -AppDirectory "{2}" -DataDirectory "{3}"' -f $controlPath, $Action, $app, $data.TrimEnd('\')
    $link.WorkingDirectory = $root
    $link.WindowStyle = 7
    $link.Save()
}

function Remove-IfPresent([string]$Path) {
    if (Test-Path -LiteralPath $Path -PathType Leaf) { Remove-Item -LiteralPath $Path -Force }
}

function Test-Autostart {
    if ($NoAutostart) { return $false }
    if ($Yes) { return $true }
    $enabled = Test-Path -LiteralPath $startupLink -PathType Leaf
    $choices = if ($enabled) { '[S/n]' } else { '[s/N]' }
    do {
        $answer = (Read-Host "Iniciar o Desk Deck ao entrar no Windows? $choices").Trim().ToLowerInvariant()
        if (-not $answer) { return $enabled }
    } until ($answer -in @('s', 'sim', 'n', 'nao', "n$([char]0xe3)o"))
    return ($answer -in @('s', 'sim'))
}

function Remove-SpotifyTokens([string]$Folder) {
    if (-not (Test-Path -LiteralPath $Folder -PathType Container)) { return }
    if ((Get-Item -LiteralPath $Folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Pasta de tokens inesperada: $Folder"
    }
    Get-ChildItem -LiteralPath $Folder -File -Force |
        Where-Object { $_.Name -match '^[a-f0-9]{32}\.json(\.tmp)?$' } |
        Remove-Item -Force
}

function Remove-DeskDeck {
    Write-Host "Remover Desk Deck de $app"
    if ($Purge) { Write-Host "Apagar dados do Desk Deck em $data" }
    else { Write-Host "Manter dados em $data" }
    if ($DryRun) { return }

    if ($Purge -and (Test-Path -LiteralPath $data) -and
        ((Get-Item -LiteralPath $data -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Pasta de dados inesperada: $data"
    }
    if (Test-Path -LiteralPath $app) { & $control -Action Stop -AppDirectory $app -DataDirectory $data }
    Remove-OwnedDirectory $root 'app'
    foreach ($file in @($controlPath, $openLink, $editorLink, $stopLink, $startupLink)) { Remove-IfPresent $file }
    if ($Purge) {
        if ($data -ieq $defaultData) {
            Remove-OwnedDirectory $env:APPDATA 'DeskDeck'
        } else {
            foreach ($file in @('config.json', 'layout.local.json', 'audio-output.local.json', 'weather-location.json', 'deskdeck.log', '.migration-v1', 'pareamento.txt')) {
                Remove-IfPresent (Join-Path $data $file)
            }
            Get-ChildItem -LiteralPath $data -Filter 'abrir-*.ticket' -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -cmatch '^abrir-[0-9a-f]{64}\.ticket$' } |
                ForEach-Object { Remove-IfPresent $_.FullName }
            Remove-SpotifyTokens (Join-Path $data 'Spotify')
        }
        # Evita importar de novo a copia dos tokens da versao antiga.
        Remove-SpotifyTokens (Join-Path $root 'Spotify')
        $legacySpotify = Join-Path $root 'Spotify'
        if ((Test-Path -LiteralPath $legacySpotify -PathType Container) -and
            -not (Get-ChildItem -LiteralPath $legacySpotify -Force | Select-Object -First 1)) {
            Remove-OwnedDirectory $root 'Spotify'
        }
        $ownedAdb = Join-Path $toolsPath 'adb.exe'
        if ((Test-Path -LiteralPath $toolsPath) -and
            ((Get-Item -LiteralPath $toolsPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Pasta inesperada: $toolsPath"
        }
        Get-Process -Name adb -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -ieq $ownedAdb } |
            ForEach-Object {
                Stop-Process -InputObject $_
                if (-not $_.WaitForExit(5000)) { throw 'O ADB do Desk Deck demorou para parar.' }
            }
        Remove-OwnedDirectory $root 'platform-tools'
    }
    if ((Test-Path -LiteralPath $root -PathType Container) -and
        -not (Get-ChildItem -LiteralPath $root -Force | Select-Object -First 1)) {
        Remove-OwnedDirectory (Split-Path -Parent $root) (Split-Path -Leaf $root)
    }
    Write-Host 'Desinstalacao concluida.'
}

function Install-DeskDeck {
    if ($data -ieq $app -or $data.StartsWith($app + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'DESKDECK_DATA precisa ficar fora da pasta do aplicativo.'
    }
    $tag = Get-ReleaseTag
    $config = Read-Config
    $adb = Find-Adb $config
    $installedFile = Join-Path $app 'package.json'
    $installed = if (Test-Path -LiteralPath $installedFile) {
        try { (Get-Content -LiteralPath $installedFile -Raw | ConvertFrom-Json).version } catch { $null }
    }
    Write-Host "Instalar Desk Deck $tag em $app"
    if ($installed) { Write-Host "Versao instalada: v$installed" }
    Write-Host "Manter dados em $data"
    if (-not $adb) { Write-Host 'ADB ausente. Sera usado o Android SDK Platform-Tools do Google.' }
    if ($DryRun) {
        if ($NoAutostart) { Write-Host 'Remover inicio automatico.' }
        elseif ($Yes) { Write-Host 'Ativar inicio automatico.' }
        else { Write-Host 'Perguntar sobre inicio automatico.' }
        if (-not $NoStart) { Write-Host 'Iniciar o servidor sem janela.' }
        if ($InstallAndroid) { Write-Host 'Instalar no Android se a release incluir o APK.' }
        Write-Host 'Simulacao concluida.'
        return
    }

    $id = [guid]::NewGuid().ToString('N')
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $workName = "deskdeck-setup-$id"
    $work = Join-Path $temp $workName
    $stageName = "app-new-$id"
    $stage = Join-Path $root $stageName
    $previousName = "app-previous-$id"
    $previous = Join-Path $root $previousName
    $toolsStageName = "platform-tools-new-$id"
    $toolsStage = Join-Path $root $toolsStageName
    New-Item -ItemType Directory -Path $work | Out-Null
    try {
        $releaseBase = "https://github.com/$Repository/releases/download/$tag"
        $zip = Join-Path $work $zipName
        $sums = Join-Path $work 'checksums.txt'
        if ($PackageDirectory) {
            Copy-Item -LiteralPath (Join-Path $PackageDirectory 'checksums.txt') -Destination $sums
        } else {
            Invoke-WebRequest -UseBasicParsing -Uri "$releaseBase/checksums.txt" -OutFile $sums -TimeoutSec 60
        }
        $pattern = '^([a-f0-9]{64})\s+\*?' + [regex]::Escape($zipName) + '\s*$'
        $hashes = @(Select-String -LiteralPath $sums -Pattern $pattern)
        if ($hashes.Count -ne 1) { throw 'O ZIP do Desk Deck precisa constar uma vez no checksums.txt.' }
        if ($PackageDirectory) {
            Copy-Item -LiteralPath (Join-Path $PackageDirectory $zipName) -Destination $zip
        } else {
            Invoke-WebRequest -UseBasicParsing -Uri "$releaseBase/$zipName" -OutFile $zip -TimeoutSec 180
        }
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ine $hashes[0].Matches[0].Groups[1].Value) {
            throw 'O SHA-256 do Desk Deck nao confere. O ZIP nao foi extraido.'
        }
        Write-Host 'SHA-256 conferido.'
        $extracted = Join-Path $work 'app'
        Expand-Archive -LiteralPath $zip -DestinationPath $extracted
        foreach ($file in @('node.exe', 'package.json', 'server\index.js', 'public\index.html', 'node_modules\ws\package.json')) {
            if (-not (Test-Path -LiteralPath (Join-Path $extracted $file) -PathType Leaf)) {
                throw "Pacote incompleto: $file"
            }
        }
        $package = Get-Content -LiteralPath (Join-Path $extracted 'package.json') -Raw | ConvertFrom-Json
        if ($package.name -cne 'desk-deck' -or "v$($package.version)" -cne $tag) {
            throw 'O pacote nao corresponde a versao solicitada.'
        }

        if (-not $adb) {
            $toolsZip = Join-Path $work 'platform-tools.zip'
            Invoke-WebRequest -UseBasicParsing -Uri 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile $toolsZip -TimeoutSec 120
            Expand-Archive -LiteralPath $toolsZip -DestinationPath $work
            foreach ($file in @('adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll')) {
                if (-not (Test-Path -LiteralPath (Join-Path $work "platform-tools\$file") -PathType Leaf)) {
                    throw "Platform-Tools incompleto: $file"
                }
            }
        }

        $startWithWindows = Test-Autostart
        New-Item -ItemType Directory -Path $root -Force | Out-Null
        if ((Get-Item -LiteralPath $root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Pasta de instalacao inesperada: $root"
        }
        if (-not $adb) {
            Copy-Item -LiteralPath (Join-Path $work 'platform-tools') -Destination $toolsStage -Recurse
            Remove-OwnedDirectory $root 'platform-tools'
            [IO.Directory]::Move($toolsStage, $toolsPath)
            $adb = Join-Path $toolsPath 'adb.exe'
        }
        Copy-Item -LiteralPath $extracted -Destination $stage -Recurse
        $appItem = Get-Item -LiteralPath $app -Force -ErrorAction SilentlyContinue
        if ($appItem -and (-not $appItem.PSIsContainer -or ($appItem.Attributes -band [IO.FileAttributes]::ReparsePoint))) {
            throw "Pasta de aplicativo inesperada: $app"
        }
        $wasRunning = $false
        if ($appItem) {
            $wasRunning = & $control -Action Status -AppDirectory $app -DataDirectory $data
            & $control -Action Stop -AppDirectory $app -DataDirectory $data
        }
        try {
            if ($appItem) { [IO.Directory]::Move($app, $previous) }
            [IO.Directory]::Move($stage, $app)
        } catch {
            if ((Test-Path -LiteralPath $previous) -and -not (Test-Path -LiteralPath $app)) {
                [IO.Directory]::Move($previous, $app)
            }
            if ($wasRunning -and (Test-Path -LiteralPath $app)) {
                try { & $control -Action Start -AppDirectory $app -DataDirectory $data } catch { Write-Warning $_ }
            }
            throw
        }
        Remove-OwnedDirectory $root $previousName
        $apk = Join-Path $app 'android\DeskDeck.apk'
        $androidInstalled = $false
        if (Test-Path -LiteralPath $apk -PathType Leaf) {
            $installOnPhone = $InstallAndroid -or (-not $Yes -and (Read-Host 'Instalar no Android conectado e abrir o app ao conectar por USB? [s/N]') -match '^(s|sim)$')
            if ($installOnPhone) {
                & (Join-Path $app 'node.exe') (Join-Path $app 'server\install-android.js') $adb
                $androidInstalled = $LASTEXITCODE -eq 0
                if (-not $androidInstalled) { Write-Warning 'Instalacao no celular falhou. Conecte um unico Android autorizado e tente novamente.' }
            }
        } elseif ($InstallAndroid) {
            Write-Warning 'Esta release nao inclui o APK do Desk Deck.'
        }
        Save-AdbPath $config $adb $id $androidInstalled
        [IO.File]::WriteAllText($controlPath, $controlSource, [Text.Encoding]::ASCII)
        Set-Shortcut $openLink 'Open'
        Set-Shortcut $editorLink 'OpenEditor'
        Set-Shortcut $stopLink 'Stop'
        if ($startWithWindows) { Set-Shortcut $startupLink 'Start' }
        else { Remove-IfPresent $startupLink }

        if (-not $NoStart) {
            $nextAction = if ($androidInstalled -and -not $Yes) { 'OpenEditor' } else { 'Start' }
            & $control -Action $nextAction -AppDirectory $app -DataDirectory $data
        }
        Write-Host "Desk Deck $tag instalado."
    } finally {
        Remove-OwnedDirectory $root $stageName
        Remove-OwnedDirectory $root $toolsStageName
        Remove-OwnedDirectory $temp $workName
    }
}

Assert-Windows
$previousTls = [Net.ServicePointManager]::SecurityProtocol
$mutex = $null
$held = $false
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    if (-not $DryRun) {
        $userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $mutex = [Threading.Mutex]::new($false, "Global\DeskDeck-Setup-$userSid")
        try { $held = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $held = $true }
        if (-not $held) { throw 'Ja existe outro instalador do Desk Deck em execucao.' }
    }
    if ($Uninstall -or $Purge) { Remove-DeskDeck }
    else { Install-DeskDeck }
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
    [Net.ServicePointManager]::SecurityProtocol = $previousTls
}
