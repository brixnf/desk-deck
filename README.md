# Desk Deck

Use um celular Android como painel do seu PC. Acompanhe CPU, GPU, memória e rede, controle a mídia e abra apps com atalhos. No editor, você escolhe os widgets e organiza as abas.

## Quick Start

### 1. Instale no PC

Você precisa de um PC com **Windows 11 x64** e internet para baixar os arquivos. O pacote já inclui o Node.js. O instalador baixa o ADB, a ferramenta usada para conectar o Android por USB, se ele estiver faltando.

1. Abra a [release mais recente](https://github.com/brixnf/desk-deck/releases/latest) e baixe **instalar.bat** em **Assets**.
2. Dê dois cliques no arquivo e escolha se o Desk Deck deve iniciar quando você entrar no Windows. Use sua conta normal do Windows.
3. Abra o menu Iniciar e procure **Abrir Desk Deck**. Para encerrar o servidor, use **Parar Desk Deck**.

Se preferir usar o **Windows PowerShell 5.1**, cole a linha abaixo. O comando baixa e executa o instalador da release mais recente.

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm 'https://github.com/brixnf/desk-deck/releases/latest/download/setup.ps1' -UseBasicParsing | iex
```

### 2. Conecte o celular por USB

1. No Android, ative **Opções do desenvolvedor** e depois **Depuração USB**. Os nomes dos menus podem variar conforme o aparelho. [Guia do Android](https://developer.android.com/studio/run/device#set-up-a-device-for-development)
2. Com o Desk Deck aberto no PC, conecte o celular com um cabo USB que transfira dados. Desbloqueie o aparelho e aceite o pedido de depuração para o seu PC.
3. No navegador do celular, digite `http://127.0.0.1:3000`. Deixe o cabo conectado enquanto usa o painel.

O painel abre no navegador. O Android 7 é a versão mínima pretendida. O teste em um aparelho com essa versão ainda está pendente.

#### Teste pela rede local

O desktop pode ficar no cabo Ethernet e o celular no Wi-Fi da mesma rede. No desktop, use `ipconfig` para descobrir o IPv4 do adaptador Ethernet. Encerre a instância que estiver rodando e, a partir do código do projeto, execute o comando abaixo com o IPv4 do seu PC.

```powershell
node .\server\index.js --lan 192.168.1.20 --open
```

No PC, acesse o editor em `http://127.0.0.1:3000/editor`. No celular, acesse `http://192.168.1.20:3000`, substitua o exemplo pelo IP do desktop e toque em **Vincular a este PC**. Compare o número mostrado no celular com o do editor e pressione **Autorizar** no PC.

Com o APK que aceita conexão pela rede, use **Conexão → Ativar Wi-Fi** no editor. O QR code aparece automaticamente. Escaneie com a câmera do Android e toque em **Abrir no aplicativo**. Compare o código mostrado no celular com o pedido de autorização no editor. Ao **Desativar Wi-Fi**, o DeskDeck encerra as conexões pela rede e guarda a preferência para a próxima abertura. No APK atualizado, o painel passa automaticamente para USB se o túnel estiver ativo. Na primeira conexão por esse caminho, autorize o celular caso ele solicite.

Se o Windows pedir acesso para o Node.js, permita na rede privada. O modo de teste usa HTTP e deve ser usado em uma rede local de confiança. Para voltar ao modo padrão, encerre o processo e inicie novamente sem `--lan`.

### 3. Personalize o painel

Ao instalar o APK pelo instalador interativo, o editor abre no PC pronto para confirmar o vínculo. Para abrir o painel pelo menu Iniciar, use **Abrir Desk Deck**. No Android, toque em **Vincular a este PC**, confira se o número exibido coincide com o do editor e clique em **Autorizar**. O pedido expira em dois minutos. O código de `%APPDATA%\DeskDeck\pareamento.txt` continua disponível para recuperação.

Para revogar todos os acessos, pare o Desk Deck, apague apenas `pareamento.txt` e inicie o servidor novamente. Ele gera um novo código.

No navegador do **PC**, entre no [editor do Desk Deck](http://127.0.0.1:3000/editor). Selecione uma aba, adicione ou mova os widgets e salve. A integração do Spotify é opcional. [Configurar o Spotify](SPOTIFY.md)

Em **Configurações → Editor**, escolha **Claro**, **Escuro** ou **Sistema**. A escolha é salva automaticamente e vale só para o editor. Em **Pré-visualizar**, confira o painel em paisagem antes de salvar. Em **Editar**, use a alça da aba para reordenar. Pelo teclado, selecione a alça com Tab e use as setas para cima ou para baixo. Para conferir no celular Android pareado, salve pelo editor no PC e abra o painel do Desk Deck no aparelho.

O cabeçalho mostra o diagnóstico do túnel USB e indica quando há alterações pendentes. No menu **Layout**, você pode desfazer o último salvamento, exportar ou importar o layout e restaurar o padrão.

Em **Botões**, selecione um atalho com ícone para personalizar sua aparência ou escolha um estilo geral de borda. Clique em **Aplicar ao layout**. A aparência vale para o atalho selecionado e a borda vale para os botões de todas as abas. Em **Painel**, confira a prévia e clique em **Salvar alterações** para atualizar o painel conectado.

Use **Botões → + Adicionar botão** para abrir o catálogo filtrado por botões. Para configurar um site, uma pasta, um app do catálogo ou uma combinação de teclas, escolha **Atalho personalizado**.

Na grade visual de **Botões**, clique em um espaço tracejado com **+** para escolher um botão para aquela posição. Arraste um botão para movê-lo. Pelo teclado, use Tab e as setas para navegar, Enter para selecionar e Delete para pedir confirmação de remoção. O aviso de toque identifica botões menores que 48 px na prévia.

Use **Só este botão** para os ajustes individuais e **Aparência** para o tema e a borda de todo o painel. A faixa **Alterações não aplicadas** permite aplicar ou descartar os ajustes de aparência mesmo ao mudar de seção. Depois de aplicar, salve em **Painel** para enviar ao celular.

Para mostrar apenas a logo de um aplicativo, vá a **Botões**, escolha **Apps** no seletor de página e clique no cartão do aplicativo. Desmarque **Exibir nome do app**, clique em **Aplicar ao layout** e salve em **Painel**.

Em **Temas dos botões**, compare **Padrão**, **Grafite** e **Aurora**. O tema muda o fundo dos botões do painel e pode ser combinado com o estilo geral de borda.

Em **Configurações → Integrações**, siga os passos do Spotify para copiar a URI e salvar o Client ID. Em **Cidade e clima**, busque e selecione um resultado antes de clicar em **Salvar cidade**. As saídas ficam em **Configurações → Áudio**.

No modo **Editar** do Painel, as abas, a grade e os widgets têm rolagem própria. Em janelas estreitas, escolha a aba na faixa horizontal e use **Widgets** para abrir a lista e o catálogo.

### Atualizar, reparar ou desinstalar

O ZIP inclui **desinstalar.bat**. Abra o arquivo e escolha se quer manter seus dados ou apagar também layout, configurações, logs e sessão local do Spotify. Os atalhos e o início automático são removidos nas duas opções. A remoção completa também remove o ADB baixado pelo Desk Deck. Para remover o APK, desinstale-o no Android.

- **Atualizar ou reparar.** Baixe e execute de novo o `instalar.bat` da release mais recente. Seu layout e suas configurações são preservados.
- **Desinstalar.** Baixe o `setup.ps1` da release. Abra o Windows PowerShell na pasta do arquivo e execute `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Uninstall`. Os dados continuam em `%APPDATA%\DeskDeck`.
- **Apagar os dados.** Use `-Purge` no lugar de `-Uninstall` somente se quiser remover também o layout, as configurações e a sessão do Spotify guardados pelo Desk Deck.

Se o painel não abrir no celular, confira se ele abre no PC, se o Android autorizou a depuração e se o cabo transfere dados. No PC, o log padrão fica em `%APPDATA%\DeskDeck\deskdeck.log`.

Para gerar o ZIP, testar em um Windows limpo ou acompanhar o que ainda falta validar, consulte o [roteiro de testes](docs/TESTAR-PACOTE.md).

### Privacidade

O painel envia dados do PC, como métricas, nomes de mídias e estados de áudio, aos clientes pareados. O layout e as configurações ficam no perfil do Windows. Cada navegador ou app Android também pode manter uma cópia do layout para uso sem conexão.

O clima do relógio usa a Open-Meteo. A busca envia o nome digitado e a previsão usa as coordenadas da cidade configurada. A medição de latência usa `1.1.1.1`. A integração opcional com o Spotify consulta as playlists da conta autorizada. O widget de limites do Codex depende do executável do Codex instalado no PC.

Use `-Purge` para apagar os dados no PC. Limpe os dados do site ou do app Android para remover a cópia naquele dispositivo. Se conectou o Spotify, você também pode revogar o acesso nas configurações da sua conta Spotify.
