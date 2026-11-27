# Desk Deck

Use um celular Android como painel do seu PC. Acompanhe CPU, GPU, memória e rede, controle a mídia e abra apps com atalhos. No editor, você escolhe os widgets e organiza as abas.

## Quick Start

### 1. Instale no PC

Você precisa de um PC com **Windows 11 x64** e internet para baixar os arquivos. O pacote já inclui o Node.js. O instalador baixa o ADB, a ferramenta usada para conectar o Android por USB, se ele estiver faltando.

1. Na página **Releases** deste repositório, abra a versão mais recente e baixe **instalar.bat** em **Assets**.
2. Dê dois cliques no arquivo e escolha se o Desk Deck deve iniciar quando você entrar no Windows. Use sua conta normal do Windows.
3. Abra o menu Iniciar e procure **Abrir Desk Deck**. Para encerrar o servidor, use **Parar Desk Deck**.

Se preferir usar o **Windows PowerShell 5.1**, troque `SEU_USUARIO` pelo nome da conta que hospeda este repositório no GitHub e cole a linha abaixo. O comando baixa e executa o instalador da release mais recente.

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm 'https://github.com/SEU_USUARIO/desk-deck/releases/latest/download/setup.ps1' -UseBasicParsing | iex
```

### 2. Conecte o celular por USB

1. No Android, ative **Opções do desenvolvedor** e depois **Depuração USB**. Os nomes dos menus podem variar conforme o aparelho. [Guia do Android](https://developer.android.com/studio/run/device#set-up-a-device-for-development)
2. Com o Desk Deck aberto no PC, conecte o celular com um cabo USB que transfira dados. Desbloqueie o aparelho e aceite o pedido de depuração para o seu PC.
3. No navegador do celular, digite `http://127.0.0.1:3000`. Deixe o cabo conectado enquanto usa o painel.

O painel abre no navegador. A compatibilidade com aparelhos a partir do Android 5 ainda está em validação.

### 3. Personalize o painel

No navegador do **PC**, entre no [editor do Desk Deck](http://127.0.0.1:3000/editor). Selecione uma aba, adicione ou mova os widgets e salve. A integração do Spotify é opcional. [Configurar o Spotify](SPOTIFY.md)

### Atualizar, reparar ou desinstalar

- **Atualizar ou reparar.** Baixe e execute de novo o `instalar.bat` da release mais recente. Seu layout e suas configurações são preservados.
- **Desinstalar.** Baixe o `setup.ps1` da release. Abra o Windows PowerShell na pasta do arquivo e execute `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Uninstall`. Os dados continuam em `%APPDATA%\DeskDeck`.
- **Apagar os dados.** Use `-Purge` no lugar de `-Uninstall` somente se quiser remover também o layout, as configurações e a sessão do Spotify guardados pelo Desk Deck.

Se o painel não abrir no celular, confira se ele abre no PC, se o Android autorizou a depuração e se o cabo transfere dados. No PC, o log padrão fica em `%APPDATA%\DeskDeck\deskdeck.log`.

Para gerar o ZIP, testar em um Windows limpo ou acompanhar o que ainda falta validar, consulte o [roteiro de testes](docs/TESTAR-PACOTE.md).
