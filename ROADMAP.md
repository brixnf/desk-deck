# Editor de layout

Ideia para uma futura versão do Desk Deck. Permitir que cada pessoa escolha os widgets e atalhos que quer em cada página e organize os cartões com liberdade. O painel em modo paisagem é a referência para o primeiro layout padrão.

O site local de configuração também deverá permitir escolher a cidade exibida junto ao relógio e gerenciar conexões com outros aplicativos.

## Pendências do teste no desktop com a v0.1.3-rc.1

- **Spotify.** O editor ocultou **Conectar Spotify** porque a integração estava desativada na instalação de teste. Melhorar a orientação no editor para configurar o Client ID e explicar quando **Minhas playlists** fica disponível.
- **Temperaturas.** CPU e GPU ficaram sem leitura no desktop. Investigar quais sensores estão disponíveis nesse PC e testar a coleta das duas temperaturas separadamente.
- **Clima no relógio.** São Paulo ainda aparece como cidade de teste. Permitir escolher e salvar a cidade pelo editor, usando essa preferência no relógio.
- **Baterias.** O mouse Delux M900 Pro continua aparecendo, mas o teclado Cidoo 75 QK ficou sem leitura. Verificar se o receptor de 2,4 GHz expõe a carga ao Windows.

## Abrir o painel no celular ao conectar por USB

Adicionar uma opção para abrir o Desk Deck no Android assim que o celular autorizado for conectado e o túnel USB estiver pronto. A ideia é dispensar a abertura manual do endereço no navegador.

- Abrir o painel uma vez por conexão, inclusive quando o Desk Deck iniciar com o celular já plugado. As verificações periódicas do USB devem deixar a tela do celular como está.
- Testar a opção desligada, a reconexão do cabo, o início com o Windows e o comportamento em um PC com PhoneBox instalado.

[Referência do PhoneBox](https://github.com/ersinkoc/phonebox/blob/main/setup.ps1)

## Mídia e Apps

A página Mídia mostra o que está tocando no PC e oferece controles de reprodução (anterior, play/pausa e próxima) e volume. Usar as sessões de mídia do Windows para atender aplicativos e sites como Spotify, YouTube, Twitch e Crunchyroll quando disponibilizarem uma sessão compatível. O botão para abrir o Spotify fica em Apps.

- O layout padrão usa uma barra de volume ajustável com porcentagem. Os botões **−** e **+** ajustam o volume em passos de cinco pontos percentuais.
- O seletor giratório e os botões avulsos de volume ficam disponíveis no editor. [Comparação dos controles](rascunhos/deck-midia-comparacao.html)

## Atalhos do Discord

Planejar dois botões para alternar o microfone e o áudio recebido durante uma partida. Considerar atalhos globais configuráveis, para quem já usa combinações próprias poder reaproveitá-las. As combinações ficam a definir.

## Soundboard do Discord

Reaproveitar os efeitos do servidor GAMEPLAY. A preferência é usar o Discord que já está aberto no Windows, sem instalar um aplicativo de áudio ou colocar um bot na call.

- O botão **Soundboard do Discord** está no catálogo e envia o atalho padrão da sobreposição do Discord. A escolha do efeito continua na interface do Discord. Falta testar durante uma partida com a sobreposição ativa.
- Botões para efeitos individuais ficam em aberto até encontrarmos uma forma de acioná-los com a instalação atual.
- O protótipo com Soundpad fica anotado para referência. Os botões **Efeito 1** e **Parar efeito** estão no catálogo. Os comandos foram testados com simulação e a reprodução real na call ainda precisa de teste.

[Guia do soundboard do Discord](https://support.discord.com/hc/en-us/articles/12612888127767-Discord-Soundboard-Guide-Using-Adding-and-Managing-Sounds)
