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
.\node.exe .\server\index.js --open
```

4. A partir da `v0.1.3-rc.2`, o navegador deve abrir o painel já autorizado. No mesmo navegador, abra o [editor](http://127.0.0.1:3000/editor), altere o nome de uma aba e salve. Na `v0.1.3-rc.1`, abra o painel manualmente e use o código de `pareamento.txt` na pasta de dados.
5. Confira se `config.json`, `deskdeck.log` e `layout.local.json` apareceram em `%APPDATA%\DeskDeck`. Com o servidor já aberto, executar novamente `.\node.exe .\server\index.js` na pasta do app, em outra janela, deve informar que a porta 3000 está em uso.
6. Volte à primeira janela e pressione **Ctrl+C**. Inicie novamente com `.\node.exe .\server\index.js --open` e confirme que o editor manteve a mudança.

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

Quando for publicar uma versão, confirme que `package.json` e `package-lock.json` têm a mesma versão. A tag precisa usar essa versão com o prefixo `v`, por exemplo `v0.1.3-rc.1` para teste ou `v0.1.3` para a versão estável. O workflow publica o pacote e os instaladores na página **Releases** depois que o teste passar.

Para testar uma pré-release, baixe o `instalar.bat` da página daquela versão. Esse arquivo instala a versão do teste. O APK da pré-release usa uma assinatura temporária. Se já houver um APK do Desk Deck no aparelho, desinstale-o antes para testar a primeira instalação.

## Testar o instalador

No Windows Sandbox, baixe `instalar.bat` da página **Releases** e abra com dois cliques. Para testar a instalação com uma versão específica ou sem iniciar o servidor, baixe `setup.ps1` da mesma página e use os comandos abaixo no Windows PowerShell.

```powershell
# Mostra a instalacao planejada, sem criar arquivos ou atalhos
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Version 0.1.1 -NoAutostart -DryRun

# Instala e deixa o servidor parado
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Yes -NoAutostart -NoStart
```

Procure **Abrir Desk Deck** e **Parar Desk Deck** no menu Iniciar. Para atualizar ou reparar, execute novamente o instalador. Com `-Yes`, o início automático é ativado, a menos que você use `-NoAutostart`. O `setup.ps1` da pasta do projeto também aceita `-Repository usuario/desk-deck`. A versão publicada recebe o repositório do próprio workflow.

O ZIP também inclui `desinstalar.bat`. A primeira opção equivale a `-Uninstall` e preserva os dados. A segunda exige confirmação e equivale a `-Purge`, removendo também os dados do Desk Deck e o ADB instalado pelo próprio aplicativo. Se a instalação usava uma pasta personalizada, informe o mesmo `DESKDECK_DATA` antes de desinstalar. Para uma cópia portátil extraída manualmente, encerre o servidor e apague a pasta em que extraiu o ZIP.

O instalador já passou por testes no PowerShell 5.1 com releases simuladas, o ADB baixado do Google e pastas temporárias. Foram verificados a criação dos atalhos, o início e a parada do servidor, a recusa de um SHA-256 incorreto, o reparo, a atualização e a diferença entre `-Uninstall` e `-Purge`.

## Instalar em um Windows 11 x64 sem Node

1. Na outra máquina, confirme em **Configurações → Sistema → Sobre** que o Windows é 11 e que o tipo de sistema é x64. Com a internet conectada, abra o **Windows PowerShell** pelo menu Iniciar com sua conta normal.
2. Confirme que o Node está ausente. O comando abaixo deve exibir **Node ausente do PATH**.

   ```powershell
   if (Get-Command node.exe -ErrorAction SilentlyContinue) {
       'Node encontrado no PATH'
   } else {
       'Node ausente do PATH'
   }
   ```

3. Cole a linha abaixo no mesmo PowerShell para instalar pela release publicada. Quando perguntar se deve iniciar com o Windows, responda **n** para esta rodada. Aguarde a confirmação **Desk Deck v… instalado.**

   ```powershell
   [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm 'https://github.com/brixnf/desk-deck/releases/latest/download/setup.ps1' -UseBasicParsing | iex
   ```

4. Confirme a versão do Desk Deck instalada e execute o Node que veio no pacote. Os comandos abaixo devem exibir duas versões.

   ```powershell
   $app = Join-Path $env:LOCALAPPDATA 'DeskDeck\app'
   (Get-Content -LiteralPath (Join-Path $app 'package.json') -Raw | ConvertFrom-Json).version
   & (Join-Path $app 'node.exe') --version
   ```

5. No menu Iniciar, clique em **Abrir Desk Deck**. Confirme que o painel abriu no navegador e entre no [editor local](http://127.0.0.1:3000/editor). Em **Início → Editar**, renomeie a aba para **Teste Windows limpo** e clique em **Salvar**.
6. No menu Iniciar, clique em **Parar Desk Deck** e depois em **Abrir Desk Deck**. Abra o editor novamente e confirme que **Teste Windows limpo** continua lá.

Para registrar o resultado, anote se o Node estava ausente, as duas versões exibidas, se o painel abriu e se o nome da aba persistiu. Se alguma etapa falhar, envie o número do passo e a mensagem exibida.

## APK Android

O app Desk Deck abre o painel local em uma WebView de tela cheia. O servidor continua rodando no Windows e o telefone acessa o painel pelo túnel USB. O APK declara Android 7 como versão mínima.

Para compilar, configure `JAVA_HOME` com um JDK, `ANDROID_HOME` com o Android SDK e instale a plataforma Android 35 e os Build Tools 35.0.0. Defina `DESKDECK_ANDROID_KEY_PASSWORD` na sessão e rode `.\scripts\build-android-apk.ps1 -Keystore CAMINHO_DA_CHAVE`. O script usa o alias `deskdeck` por padrão e gera `android\DeskDeck.apk`.

O ZIP local inclui o APK quando o arquivo existe. No GitHub, o workflow gera o APK de release quando os segredos `DESKDECK_ANDROID_KEYSTORE_BASE64` e `DESKDECK_ANDROID_KEY_PASSWORD` estão configurados. Preserve a mesma chave para publicar atualizações Android. Use uma chave de desenvolvimento somente para testes locais.

Com o APK no ZIP, conecte um único Android autorizado para depuração USB e aceite a instalação quando o instalador perguntar. A opção também está disponível com `-InstallAndroid`. O Desk Deck abre o app uma vez por conexão depois que o túnel estiver pronto. Para desativar a abertura automática, defina `"androidAutoOpen": false` no `config.json` e reinicie o servidor.

Em um teste com o celular já conectado, o ADB só ficou disponível depois de reconectar o cabo antes da pergunta sobre instalar o APK. O instalador atualizado espera até 35 segundos por um Android autorizado. Na próxima pré-release, repetir o teste com o cabo conectado desde o começo.

O usuário repetiu o teste com o pacote local atualizado. O APK abriu com o cabo já conectado, a tela de vinculação funcionou e o clima mudou após salvar a cidade.

- [x] O usuário confirmou que o instalador interativo abriu o editor no PC após instalar o APK.
- [x] Spotify habilitado na instalação atual reutilizando apenas o Client ID cadastrado durante o teste. O usuário confirmou que a conexão funcionou. O formulário de primeiro cadastro pelo editor foi verificado separadamente com um identificador fictício.
- [ ] Repetir na pré-release publicada. Instalar no desktop com um celular novo, vincular pelo editor aberto pelo instalador e conferir que, ao reconectar, o APK abre sem abrir outra aba no PC.

## Testes pendentes

- [x] **Sons nativos do Discord com bot.** O usuário confirmou o teste de seleção de som do servidor no APK usando o widget **Sons do servidor**. O bot foi configurado para um canal de voz de teste com permissões **Ver canal**, **Conectar**, **Falar** e **Usar efeitos sonoros**. [API do Soundboard](https://docs.discord.com/developers/resources/soundboard)
- [ ] **Seletor de sons e permanência do bot na call.** Buscar um efeito no APK, tocar dois em sequência e confirmar que o seletor fica aberto e que o bot permanece no canal entre os efeitos. Depois, usar **Desconectar bot** e confirmar a saída. A reutilização da conexão passou em simulação.

No PowerShell, com o servidor anterior parado e na pasta do projeto:

```powershell
$secret = Read-Host 'Token do bot' -AsSecureString
$env:DESKDECK_DISCORD_BOT_TOKEN = [Net.NetworkCredential]::new('', $secret).Password
$env:DESKDECK_DISCORD_SERVER_ID = Read-Host 'ID do servidor'
node .\server\index.js --open-editor
```

Para testar pelo Wi-Fi, use **Conexão → Ativar Wi-Fi** no editor quando necessário. O token fica na sessão do PowerShell e nunca deve ser enviado pelo chat ou incluído no repositório.

Em **Configurações → Integrações → Discord**, informe seu **ID de usuário do Discord** e clique em **Salvar ID**. O próximo som já usa o ID salvo. Entre em um canal de voz do servidor autorizado, toque um som, mude de canal sem fechar o seletor e toque outro. Ambos os canais precisam permitir que o bot veja, conecte, fale e use efeitos sonoros. Uma instalação anterior pode continuar usando o ID de usuário ou de canal definido no PowerShell até que um ID seja salvo no editor.

- [x] Teste visual do vínculo USB. O usuário conferiu os quatro dígitos no celular e no editor, autorizou no PC e confirmou que o vínculo funcionou.
- [x] Celular sem o Desk Deck recebeu o APK pela primeira vez. O servidor abriu a atividade automaticamente e o usuário confirmou a abertura ao reconectar o USB.
- [x] Atalho do Windows executado com o controle atualizado e um perfil temporário sem autorização. O navegador consumiu o convite de uso único e conectou ao WebSocket do painel sem o código do arquivo.
- [x] Instalador atualizado executado no Windows PowerShell 5.1 com o ZIP e o checksum locais, em pastas isoladas. O atalho criado pelo instalador abriu o painel e autorizou o navegador sem pedir o código. O editor foi aberto em seguida no mesmo navegador.
- [ ] **Antes de disponibilizar o Desk Deck.** Repetir a instalação com os arquivos baixados da próxima release.
- [x] Pré-release `v0.1.3-rc.1` em outro desktop com Windows 11. O ZIP publicado passou na verificação SHA-256 e abriu o painel após a autorização manual. Depois de reconectar o Android, o usuário instalou o APK incluído via ADB e confirmou que o Desk Deck funcionou no desktop e no celular.
- [ ] Testar o instalador por duplo clique com o Controle de Aplicativo Inteligente ativo. Nessa máquina, o Windows bloqueou o `instalar.bat` baixado antes da execução. O teste do ZIP foi concluído com a proteção ativa.
- [x] Abertura portátil local com `--open` em perfil novo. O Desk Deck abriu e autorizou um navegador real com convite de uso único, sem leitura do código manual. Repetir com o ZIP da próxima pré-release.
- [x] Transporte do vínculo testado em um Android conectado por USB. O aparelho enviou o pedido, recebeu a autorização depois da confirmação no PC e carregou o layout pela sessão concedida. Expiração, recusa e bloqueio de reutilização também foram verificados separadamente.

### Correções de segurança

- [x] HTTP e WebSocket em conexões reais com perfil temporário. O painel e o editor responderam. A API de layout e o WebSocket recusaram o cliente sem pareamento e aceitaram a sessão autorizada.
- [x] ZIP novo com Node.js v24.22.3, APK e arquivos de pareamento. O SHA-256 conferiu. O teste HTTP e WebSocket passou novamente usando o Node incluído no ZIP extraído.
- [x] Assinatura v2 e v3 verificadas no APK local de desenvolvimento.
- [x] Spotify simulado com dados fictícios. A sessão expirada em JSON foi protegida com DPAPI, renovada usando respostas simuladas e removida ao desconectar.
- [x] Pacote corrigido na porta 3000 com o Android conectado por USB. O aparelho recebeu HTTP 401 sem sessão e HTTP 200 com uma sessão pareada. O ADB iniciou a atividade do APK. Ao terminar, a instalação anterior voltou a responder.
- [ ] Validar visualmente o formulário de pareamento no navegador e no APK, digitando o código na interface e conferindo a atualização dos widgets.
- [x] Spotify real no perfil temporário. Conta conectada pelo editor, sessão gravada com DPAPI e relida por outro processo. A listagem, a segunda página e uma capa retornaram HTTP 200 após uma primeira consulta com HTTP 502.
- [x] Playlist aberta no Spotify do PC, conforme confirmado pelo usuário.
- [x] Seleção de uma faixa no widget do APK com uma conta Spotify real. O usuário confirmou que a música começou a tocar no PC e que a capa mudou no widget **Tocando agora**.
- [x] Sincronização do layout com o APK. O usuário editou e salvou o layout no editor e confirmou que a alteração apareceu no painel Android.
- [x] O usuário autorizou o APK e confirmou que ele reabriu sem pedir o código novamente.
- [ ] Testar a desconexão real. O tratamento de cópias legadas fora da pasta de dados ativa continua pendente.

- [ ] **Publicação de Dividir telas.** O recurso e os refinamentos da interface estão aplicados na instalação local da `v0.1.2`. Depois dos testes, revisar as mudanças, fazer o commit e o push para o GitHub. Para distribuir pelo instalador, gerar uma nova release.
- [x] **ZIP local do novo editor.** O checksum conferiu. O executável abriu a partir do ZIP extraído, o servidor entregou as três seções e continuou respondendo depois que o processo do editor foi encerrado. O teste usou uma pasta de dados temporária e a instalação anterior foi reiniciada ao final.
- [x] **Remoção de aba no novo editor.** O usuário testou remover a aba de playlists e confirmou que funcionou corretamente.
- [x] **Rascunho preservado ao trocar de seção.** O usuário confirmou o teste entre **Painel**, **Conexão** e **Configurações**.
- [x] **Pareamento pela tela Conexão.** O usuário ativou o Wi-Fi pelo novo botão e confirmou a conexão do celular.
- [x] **Reconexão Wi-Fi após reiniciar.** O servidor voltou com o Wi-Fi habilitado pela preferência salva. O usuário retirou o cabo USB e confirmou que conseguiu aumentar e diminuir o volume pelo celular.
- [ ] **Teste de uso do novo editor.** Confirmar que o atalho do menu Iniciar abre o executável e usar um atalho do celular depois de fechar o executável.
- [ ] **Publicação da nova interface.** Depois de validar o pacote do executável, revisar as mudanças locais, fazer commit e push e incluir o pacote numa nova pré-release.

- [x] **Migração do layout real.** Uma cópia do layout do projeto foi migrada byte por byte em uma pasta temporária. Com o Node do ZIP, o layout foi carregado, salvo e relido em um segundo processo. O arquivo original foi preservado.
- [x] **Túnel USB e reconexão num Android 13.** O ADB listou o encaminhamento da porta 3000. Pelo túnel, o aparelho recebeu o HTML do painel com HTTP 200 e dados dos widgets por WebSocket. O usuário confirmou que a conexão voltou depois de retirar e recolocar o cabo.
- [x] **Inclusão opcional no ZIP.** Um arquivo fictício colocado em `android\DeskDeck.apk` entrou no ZIP temporário com o mesmo conteúdo. O SHA-256 do pacote conferiu, e o ZIP de distribuição original foi preservado.
- [x] **ZIP no desktop Windows x64.** O SHA-256 conferiu, o painel e o editor abriram com o `node.exe` do ZIP e o teste criou configuração e log na pasta temporária. A aba renomeada no editor manteve o nome depois de reiniciar. A segunda instância foi recusada antes de gravar dados.
- [x] **Instalação com perfil vazio e Node fora do PATH.** O instalador público da `v0.1.2` rodou no PowerShell 5.1 com pastas de usuário e atalhos redirecionados para uma pasta temporária. Conferiu o ZIP e baixou o ADB oficial. O servidor abriu com o Node incluído e respondeu com o layout e o editor em uma porta de teste. A instância real continuou rodando.
- [x] **Instalação em outro Windows 11 x64 sem Node no PATH.** O usuário instalou o Desk Deck `0.1.2` com Node.js `v24.22.3` incluído, verificação SHA-256 e início automático desativado. O painel abriu pelo menu Iniciar e a aba **Teste Windows limpo** manteve o nome após parar e reabrir o Desk Deck.
- [ ] **Migração de áudio e Spotify com dados reais.** Confirmar a preservação de um par de saídas e de uma sessão Spotify existentes. O perfil disponível para testes tinha uma saída de áudio e nenhuma sessão Spotify.
- [ ] **Spotify real, adiado.** Conectar uma conta autorizada, abrir uma playlist, reiniciar e confirmar que a sessão continua ativa. Desconectar e confirmar que a sessão não volta após reiniciar.
- [ ] **Android 7.** É a versão mínima pretendida. Quando houver um aparelho disponível, abrir `http://127.0.0.1:3000` no navegador, confirmar que os widgets carregam e verificar se as leituras voltam após desconectar e reconectar o cabo.
- [x] **APK de desenvolvimento no Android 13.** Compilado, assinado, incluído no ZIP local e instalado no Samsung SM-A325M pelo ADB. O painel em tela cheia exibiu dados dos widgets. A abertura única por conexão, a reconexão e a opção desligada passaram em simulação.
- [x] **Instalador com APK no ZIP local.** Com dados e atalhos do Windows isolados, o instalador verificou o checksum do ZIP, instalou o APK no Samsung conectado e gravou a preferência de abertura automática.
- [x] **Abertura automática com o USB já conectado.** O monitor de desenvolvimento trouxe o app à tela no Samsung. Depois de voltar à tela inicial, o app permaneceu em segundo plano durante dois ciclos de verificação no mesmo cabo.
- [x] **Reconexão física com o painel aberto.** O usuário retirou e recolocou o cabo com o painel aberto e confirmou que os widgets voltaram a atualizar.
- [x] **Abertura automática após reconectar o cabo.** No Samsung com Android 13, o monitor de desenvolvimento detectou a desconexão, aguardou o túnel ficar pronto após a reconexão e trouxe o Desk Deck para o primeiro plano.
- [ ] **APK de release.** Configurar a chave de distribuição, gerar uma release com APK e validar a instalação pelo instalador publicado no Windows. Confirmar a abertura automática ao reconectar o USB e o comportamento com PhoneBox instalado.
- [x] **GitHub Actions manual.** A execução nº 2 na branch `main` gerou o ZIP, verificou o SHA-256, abriu o servidor empacotado e disponibilizou os arquivos em **Artifacts**. [Execução nº 2](https://github.com/brixnf/desk-deck/actions/runs/46080551732)
- [x] **Primeira publicação em Releases.** O workflow da tag `v0.1.0` abriu o servidor do ZIP antes de publicar os quatro arquivos. O SHA-256 também conferiu após o download da release. [Release v0.1.0](https://github.com/brixnf/desk-deck/releases/tag/v0.1.0)
- [x] **Correção do instalador publicado.** A `v0.1.1` removeu o marcador de codificação que impedia a leitura remota do `setup.ps1` no PowerShell 5.1. O script publicado executou uma simulação, o `instalar.bat` apontou para o repositório certo e o SHA-256 do ZIP baixado conferiu. [Release v0.1.1](https://github.com/brixnf/desk-deck/releases/tag/v0.1.1)
- [x] **Instalador publicado por duplo clique no desktop.** O `instalar.bat` da `v0.1.1` baixou e verificou o ZIP, instalou o app e criou os atalhos de abrir, parar e iniciar com o Windows. Uma instância temporária ainda ocupava a porta 3000. Depois de encerrá-la, o servidor instalado iniciou em segundo plano, e o painel, o editor e o log foram confirmados.
- [x] **Atalhos no desktop.** O usuário abriu o painel pelo atalho **Abrir Desk Deck**. O atalho **Parar Desk Deck** encerrou o processo instalado. Depois de religar o servidor, o painel respondeu com HTTP 200 e o processo ficou sem janela principal.
- [x] **Painel da versão instalada no Android.** O servidor instalado da `v0.1.1` respondeu pelo túnel USB no Android 13. O aparelho aceitou o comando para abrir o painel no navegador dele.
- [x] **Reparo com o servidor rodando.** O instalador público da `v0.1.1` foi executado com a versão instalada em uso. O processo foi substituído, o layout salvo e o `config.json` ficaram idênticos e a configuração de início automático foi preservada. O Android recebeu o painel pelo USB. A alteração temporária do layout foi removida e o estado anterior foi restaurado.
- [x] **Início automático ao entrar no Windows.** Após reiniciar, o servidor instalado iniciou sozinho e passou a escutar na porta 3000.
- [x] **Medição do USB após reiniciar.** No segundo boot, o servidor da `v0.1.1` iniciou sozinho em 59,7 segundos, contados desde o boot do Windows. O túnel continuou indisponível aos 181 segundos. Ao executar `adb start-server` com o ADB configurado, o túnel ficou pronto em 12,3 segundos e o Android recebeu HTTP 200. O processo do Desk Deck continuou o mesmo.
- [x] **Recuperação automática do USB após reiniciar.** No boot da `v0.1.2`, o servidor instalado começou a responder em 65,7 segundos e o túnel ficou pronto em 71,1 segundos desde o boot, 5,4 segundos depois do servidor. O Android recebeu o painel com HTTP 200 e os dados dos widgets por WebSocket. A verificação encontrou o túnel ativo antes de executar qualquer comando ADB.
- [x] **Atualização entre versões publicadas.** Após atualizar da `v0.1.1` para a `v0.1.2`, o servidor instalado respondeu com o layout, o atalho de início automático continuou configurado e o Android recebeu o painel via USB com HTTP 200. A recuperação em boot frio permanece como teste separado.
- [x] **Instalador publicado em outra máquina.** Na primeira tentativa, a política de execução do PowerShell bloqueou o instalador. O usuário ajustou a política apenas para a sessão de teste e concluiu a instalação pelo procedimento publicado.
