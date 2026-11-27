# Testar o pacote do Desk Deck

## Gerar o ZIP

Na pasta do projeto, execute no Windows PowerShell 5.1:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-windows-zip.ps1
```

O script usa internet para baixar o Node.js 24.22.3 x64 e instalar as dependências do `package-lock.json`. Ele verifica o SHA-256 publicado pelo Node.js antes de extrair o runtime. O resultado fica em `dist\deskdeck-win-x64.zip` e `dist\checksums.txt`. Se `android\DeskDeck.apk` existir no projeto na hora de gerar o ZIP, também vai dentro do pacote.

## Abrir em um Windows limpo

1. Abra o **Windows Sandbox** pelo menu Iniciar. Se o recurso estiver desativado, siga o [guia da Microsoft](https://learn.microsoft.com/pt-br/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install).
2. Copie o ZIP e o `checksums.txt` para a área de trabalho **dentro** do Sandbox.
3. Dentro do Sandbox, abra o **Windows PowerShell** e execute o bloco abaixo. Se quiser confirmar que o Windows está limpo, `Get-Command node,npm -ErrorAction SilentlyContinue` deve voltar sem resultados antes do teste.

```powershell
$desktop = [Environment]::GetFolderPath('Desktop')
$zip = Join-Path $desktop 'deskdeck-win-x64.zip'
$sums = Join-Path $desktop 'checksums.txt'
$expected = (Get-Content -LiteralPath $sums -Raw).Trim()
$actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
if ($expected -ine "$actual  deskdeck-win-x64.zip") {
    throw 'SHA-256 diferente. Confira se o ZIP e o checksums.txt vieram da mesma geracao.'
}
$app = Join-Path $env:LOCALAPPDATA 'DeskDeck\app'
Expand-Archive -LiteralPath $zip -DestinationPath $app
Set-Location -LiteralPath $app
.\node.exe .\server\index.js
```

4. No navegador do Sandbox, abra [o painel](http://127.0.0.1:3000/) e [o editor](http://127.0.0.1:3000/editor). Altere o nome de uma aba e salve.
5. Confira se `config.json`, `deskdeck.log` e `layout.local.json` apareceram em `%APPDATA%\DeskDeck`. Com o servidor já aberto, executar novamente `.\node.exe .\server\index.js` na pasta do app, em outra janela, deve informar que a porta 3000 está em uso.
6. Volte à primeira janela e pressione **Ctrl+C**. Inicie novamente com `.\node.exe .\server\index.js` e confirme que o editor manteve a mudança.

Esse roteiro testa o servidor e o painel sem instalação do Node.js. O ADB é necessário para conectar o celular via USB, e a instalação do APK deve ser validada com um aparelho Android físico.

### Usar o desktop no lugar do Windows Sandbox

Copie o ZIP e o `checksums.txt` para a área de trabalho do desktop com Windows 11 x64. Abra o Windows PowerShell. Antes de extrair, use `Get-Command node -ErrorAction SilentlyContinue` para verificar se existe um Node no PATH.

Siga o bloco acima e substitua a linha que define `$app` pelas três linhas abaixo. Assim o teste usa pastas próprias para o aplicativo e os dados. Se já houver um Desk Deck rodando no desktop, pare essa instância antes de iniciar o teste na porta 3000.

```powershell
$teste = Join-Path $env:TEMP ('DeskDeck-teste-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $teste 'app'
$env:DESKDECK_DATA = Join-Path $teste 'dados'
```

No passo 5, procure `config.json`, `deskdeck.log` e `layout.local.json` na pasta indicada por `$env:DESKDECK_DATA`. Para reiniciar, use a mesma janela do PowerShell para manter a pasta de teste.

## Testar o workflow no GitHub

Depois que o workflow estiver na branch padrão, abra **Actions → Release Windows → Run workflow**. A execução manual deve montar e testar o pacote em `windows-latest` e disponibilizar o ZIP, o `checksums.txt` e os instaladores em **Artifacts**.

Quando for publicar uma versão, confirme que `package.json` e `package-lock.json` têm a mesma versão. A tag precisa usar essa versão com o prefixo `v`, por exemplo `v0.1.1`. Ao enviar a tag ao GitHub, o workflow deve publicar o pacote e os instaladores na página **Releases** depois que o teste passar.

## Testar o instalador

No Windows Sandbox, baixe `instalar.bat` da página **Releases** e abra com dois cliques. Para testar a instalação com uma versão específica ou sem iniciar o servidor, baixe `setup.ps1` da mesma página e use os comandos abaixo no Windows PowerShell.

```powershell
# Mostra a instalacao planejada, sem criar arquivos ou atalhos
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Version 0.1.1 -NoAutostart -DryRun

# Instala e deixa o servidor parado
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Yes -NoAutostart -NoStart
```

Procure **Abrir Desk Deck** e **Parar Desk Deck** no menu Iniciar. Para atualizar ou reparar, execute novamente o instalador. Com `-Yes`, o início automático é ativado, a menos que você use `-NoAutostart`. O `setup.ps1` da pasta do projeto também aceita `-Repository usuario/desk-deck`. A versão publicada recebe o repositório do próprio workflow.

Use `-Uninstall` para remover o app e os atalhos mantendo os dados. `-Purge` inclui a remoção dos dados do Desk Deck. Se a instalação usava uma pasta personalizada, informe o mesmo `DESKDECK_DATA` antes de usar `-Purge`. Os arquivos do ADB ficam disponíveis para uma futura instalação.

O instalador já passou por testes no PowerShell 5.1 com releases simuladas, o ADB baixado do Google e pastas temporárias. Foram verificados a criação dos atalhos, o início e a parada do servidor, a recusa de um SHA-256 incorreto, o reparo, a atualização e a diferença entre `-Uninstall` e `-Purge`.

## Testes pendentes

- [x] **Migração do layout real.** Uma cópia do layout do projeto foi migrada byte por byte em uma pasta temporária. Com o Node do ZIP, o layout foi carregado, salvo e relido em um segundo processo. O arquivo original foi preservado.
- [x] **Túnel USB e reconexão num Android 13.** O ADB listou o encaminhamento da porta 3000. Pelo túnel, o aparelho recebeu o HTML do painel com HTTP 200 e dados dos widgets por WebSocket. O usuário confirmou que a conexão voltou depois de retirar e recolocar o cabo.
- [x] **Inclusão opcional no ZIP.** Um arquivo fictício colocado em `android\DeskDeck.apk` entrou no ZIP temporário com o mesmo conteúdo. O SHA-256 do pacote conferiu, e o ZIP de distribuição original foi preservado.
- [x] **ZIP no desktop Windows x64.** O SHA-256 conferiu, o painel e o editor abriram com o `node.exe` do ZIP e o teste criou configuração e log na pasta temporária. A aba renomeada no editor manteve o nome depois de reiniciar. A segunda instância foi recusada antes de gravar dados.
- [ ] **Windows 11 x64 sem Node instalado.** Repetir o teste em um Windows limpo. O desktop validado tinha Node disponível no PATH e o teste chamou explicitamente o executável do ZIP.
- [ ] **Migração de áudio e Spotify com dados reais.** Confirmar a preservação de um par de saídas e de uma sessão Spotify existentes. O perfil disponível para testes tinha uma saída de áudio e nenhuma sessão Spotify.
- [ ] **Spotify real, adiado.** Conectar uma conta autorizada, abrir uma playlist, reiniciar e confirmar que a sessão continua ativa. Desconectar e confirmar que a sessão não volta após reiniciar.
- [ ] **Android 5.** Quando houver um aparelho disponível, abrir `http://127.0.0.1:3000` no navegador, confirmar que os widgets carregam e verificar se as leituras voltam após desconectar e reconectar o cabo.
- [ ] **ZIP com APK real.** Gerar com `android\DeskDeck.apk` presente, conferir sua inclusão no ZIP e testar a instalação no aparelho quando o monitor USB tiver essa função.
- [x] **GitHub Actions manual.** A execução nº 2 na branch `main` gerou o ZIP, verificou o SHA-256, abriu o servidor empacotado e disponibilizou os arquivos em **Artifacts**. [Execução nº 2](https://github.com/brixnf/desk-deck/actions/runs/46080551732)
- [x] **Primeira publicação em Releases.** O workflow da tag `v0.1.0` abriu o servidor do ZIP antes de publicar os quatro arquivos. O SHA-256 também conferiu após o download da release. [Release v0.1.0](https://github.com/brixnf/desk-deck/releases/tag/v0.1.0)
- [ ] **Publicar e validar a correção do instalador.** O `setup.ps1` da `v0.1.0` foi publicado com um marcador de codificação que atrapalha sua execução como texto no PowerShell 5.1. A `v0.1.1` remove o marcador. Depois da publicação, repetir a simulação a partir do arquivo baixado e testar o instalador de duplo clique.
- [ ] **Instalador publicado em Windows limpo.** Validar o duplo clique e o comando `irm | iex` com os arquivos da release, em uma conta sem privilégios de administrador. Conferir a abertura pelo menu Iniciar e a inicialização sem janela após sair e entrar no Windows.
