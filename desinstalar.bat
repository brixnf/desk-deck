@echo off
setlocal
set "DESKDECK_UNINSTALL_SCRIPT=%~dp0setup.ps1"
cd /d "%TEMP%"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; try { $choice=(Read-Host 'Desk Deck: [1] Desinstalar mantendo dados  [2] Apagar tambem os dados  [Enter] Cancelar').Trim(); if ($choice -in '1','2') { if ($choice -eq '2' -and (Read-Host 'Digite APAGAR para confirmar') -cne 'APAGAR') { return }; $setup=[scriptblock]::Create([IO.File]::ReadAllText($env:DESKDECK_UNINSTALL_SCRIPT)); if ($choice -eq '2') { & $setup -Purge } else { & $setup -Uninstall } } } catch { Write-Host $_.Exception.Message; exit 1 } finally { [void](Read-Host 'Pressione Enter para fechar') }"
