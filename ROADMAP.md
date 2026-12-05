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

## Aparência de botões e atalhos no editor

- **Imagem própria como ícone.** Adiada a pedido do usuário. Em uma fase futura, permitir importar PNG, JPG ou SVG, com recorte quadrado, limite de tamanho, otimização local e sanitização ou conversão segura de SVG. A Fase 2 segue para a personalização dos botões de Apps.

- Após concluir as fases do refinamento do editor, compactar o seletor de ícones. Usar uma faixa de categorias com ícones e nomes acessíveis acima da busca e uma grade densa com rolagem interna. A referência é a organização do seletor de emojis do WhatsApp, com o visual próprio do DeskDeck.

Manter o visual atual como padrão inicial. Em uma versão futura do editor, criar uma janela para personalizar a aparência de cada botão ou atalho. Opções para avaliar incluem ícone, cor de destaque e posição do rótulo. A ação associada ao botão segue independente da aparência.

Referência indicada para a janela de personalização: [vídeo no YouTube, de 5:53 a aproximadamente 9:50](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=353s).

- **Melhoria futura: imagens e GIFs nos botões.** Em **Painel → Editar → Aparência do botão**, permitir escolher entre o ícone padrão, uma imagem própria e um GIF. Mostrar o recorte e a opção de ocultar o rótulo na prévia. Começar por PNG e JPEG e, depois, avaliar GIF com a opção de pausar animações no celular.

- [6:19–7:18](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=379s) — Adicionar um botão pelo **+**, escolher a arte (ícone, símbolo, emoji ou imagem) e associar uma ação, como abrir um programa, site ou atalho. A demonstração mostra o novo botão aparecendo no celular.
- [7:46–8:31](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=466s) — Escolher temas prontos com atualização visual imediata, ajustar o tamanho do ícone, ocultar o rótulo e alternar geometrias circulares, suaves ou quadradas. Para o DeskDeck, avaliar cartões de estilo que mostrem o efeito em vários botões ao mesmo tempo.
- [8:31–9:15](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=511s) — Revisar o aproveitamento da tela em celulares e tablets. O vídeo cita ajuste de linhas e colunas, páginas e modelos. No DeskDeck, aproveitar os perfis prontos e a edição pela grade já existentes.

## Navegação do Desk Deck para Windows

O vídeo do Xerife Deck mostra um ponto de partida útil para a organização do executável. A tela inicial reúne o estado do servidor, do USB e do celular, com o QR code próximo das informações de conexão. O demonstrador também passa por ajustes de aparência com resposta imediata, páginas prontas e pastas de atalhos. [Conexão aos 4:26](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=266s), [aparência aos 7:46](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=466s), [páginas aos 8:55](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=535s) e [pastas aos 13:55](https://www.youtube.com/watch?v=VEIT8F3DUa4&t=835s).

### Primeira versão

- **Painel.** Área principal para editar as abas do celular, com biblioteca de widgets, prévia em paisagem e botão **Salvar alterações**. Buscar widgets por nome e abrir as opções do item selecionado ao lado da prévia.
- **Conexão.** Reunir o QR code, o estado do USB e do Wi-Fi e as solicitações de pareamento. Exibir o próximo passo quando faltar autorização. Exemplo de status útil é **USB conectado · aguardando autorização no Android**.
- **Configurações.** Agrupar tema e inicialização no Windows em **Geral**, saídas de áudio em **Áudio**, Spotify e clima em **Integrações** e versão e logs em **Diagnóstico**.
- **Navegação.** Usar menu lateral curto no executável. Dentro de **Painel**, manter as abas que a pessoa criou para o celular. Preservar o rascunho ao navegar entre as seções e deixar visível quando houver alterações a salvar.

### Próximas melhorias

- **Estado da implementação.** As seções **Painel**, **Conexão** e **Configurações** estão no código local. O catálogo tem busca, e os perfis **Jogo**, **Filme** e **Trabalho** estão disponíveis. Ainda faltam os controles de inicialização com o Windows e uma área de diagnóstico com versão e acesso aos logs.
- **Aparência por widget.** Testar ícone, rótulo, tamanho e cor na prévia. O celular recebe o resultado ao salvar o layout.
- **Modelos e pastas.** Validar os perfis no celular. O perfil **Filme** inclui reprodução, volume e **Desligar PC** com confirmação. Futuras pastas podem juntar atalhos relacionados dentro de um único cartão.
- **Ações para avaliar depois.** Seletor de apps instalados ao criar atalhos, troca automática de abas com pausa durante a interação e aviso de reconexão no celular. Tratar transmissão de áudio e vídeo como projetos próprios.

## Celular como microfone e webcam

Permitir que um Android pareado envie áudio e vídeo para o PC para uso em chamadas, jogos e lives. Testar câmera e microfone separadamente. O usuário escolhe o que transmitir no celular, vê um indicador de captura e pode parar com um toque.

- **Webcam.** Receber a imagem no PC e testar uma câmera virtual selecionável no Windows 11. Começar com OBS e uma chamada de teste. [Câmera virtual do Windows](https://learn.microsoft.com/en-us/windows/win32/api/mfvirtualcamera/nn-mfvirtualcamera-imfvirtualcamera)
- **Microfone.** Medir atraso, cortes e reconexão antes de disponibilizar o áudio como entrada selecionável em jogos, OBS e aplicativos de reunião. Avaliar uma entrada de áudio virtual e os requisitos de instalação e assinatura do driver. [Exemplo de áudio virtual da Microsoft](https://learn.microsoft.com/en-us/samples/microsoft/windows-driver-samples/sysvad-virtual-audio-device-driver-sample/)

## Atalhos do Discord

Planejar dois botões para alternar o microfone e o áudio recebido durante uma partida. Considerar atalhos globais configuráveis, para quem já usa combinações próprias poder reaproveitá-las. As combinações ficam a definir.

## Soundboard do Discord

Reaproveitar os efeitos do servidor GAMEPLAY. A preferência é usar o Discord que já está aberto no Windows, sem instalar um aplicativo de áudio ou colocar um bot na call.

- O botão **Soundboard do Discord** está no catálogo e envia o atalho padrão da sobreposição do Discord. A escolha do efeito continua na interface do Discord. Falta testar durante uma partida com a sobreposição ativa.
- Botões para efeitos individuais ficam em aberto até encontrarmos uma forma de acioná-los com a instalação atual.
- O protótipo com Soundpad fica anotado para referência. Os botões **Efeito 1** e **Parar efeito** estão no catálogo. Os comandos foram testados com simulação e a reprodução real na call ainda precisa de teste.

[Guia do soundboard do Discord](https://support.discord.com/hc/en-us/articles/12612888127767-Discord-Soundboard-Guide-Using-Adding-and-Managing-Sounds)

## Modo retrato

Avaliar no futuro um layout próprio para retrato no painel e no editor.
