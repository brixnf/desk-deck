@echo off
setlocal
set "DESKDECK_RELEASE_REPOSITORY="
set "DESKDECK_RELEASE_TAG="
if defined DESKDECK_RELEASE_REPOSITORY goto release
if not exist "%~dp0setup.ps1" goto missing
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
goto finish

:release
powershell.exe -NoProfile -Command "$ErrorActionPreference = 'Stop'; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $release = if ($env:DESKDECK_RELEASE_TAG) { 'download/' + $env:DESKDECK_RELEASE_TAG } else { 'latest/download' }; Invoke-RestMethod ('https://github.com/' + $env:DESKDECK_RELEASE_REPOSITORY + '/releases/' + $release + '/setup.ps1') -UseBasicParsing -TimeoutSec 60 | Invoke-Expression"
goto finish

:missing
echo Baixe o instalador da pagina Releases do Desk Deck.
exit /b 1

:finish
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo A instalacao foi interrompida. Leia a mensagem acima.
pause
exit /b %RESULT%
