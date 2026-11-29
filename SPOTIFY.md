# Widget Minhas playlists

O cartão fica no fim da aba **Mídia**. Ele lista as playlists da conta conectada e abre a playlist escolhida no aplicativo Spotify do Windows.

## Ativar e testar

1. Abra o app que você já cadastrou no [painel do Spotify para desenvolvedores](https://developer.spotify.com/dashboard), ou crie um usando sua conta Premium. Selecione **Web API** e cadastre exatamente `http://127.0.0.1:3000/api/spotify/callback` em **Redirect URIs**. Se for usar outra conta, adicione-a à lista de usuários autorizados.
2. No [editor do Desk Deck](http://127.0.0.1:3000/editor), abra **Configurações → Spotify**, cole o **Client ID** e clique em **Salvar Client ID**. A variável `SPOTIFY_CLIENT_ID`, quando definida, continua tendo prioridade.
3. Clique em **Conectar Spotify** e autorize o acesso no site oficial. Ao voltar ao editor, adicione o widget **Minhas playlists (Spotify)** na aba desejada.
4. Abra o Spotify no Windows com a mesma conta. No widget **Minhas playlists**, toque em uma playlist que você criou ou em que colabora e escolha a faixa. A reprodução começa naquela posição e o widget **Tocando agora** acompanha a sessão do Spotify. Para abrir a playlist na interface original, use **Abrir no Spotify**.

Se você já havia conectado a conta, use **Reconectar Spotify** no editor e aceite as permissões de reprodução. Se houver mais de um computador disponível, selecione o PC desejado como dispositivo ativo no próprio Spotify.

A autorização vale para a instalação do DeskDeck no PC. Os tokens ativos ficam na subpasta `Spotify` da pasta de dados, por padrão `%APPDATA%\DeskDeck`. Se você usar `DESKDECK_DATA`, abra o `config.json` dessa pasta. O botão **Desconectar** apaga a sessão ativa.

## Voltar ao painel anterior

Para desativar o widget, deixe `spotifyClientId` vazio e, se tiver definido a variável no PowerShell, remova-a. Reinicie o Desk Deck e recarregue o painel.

```powershell
Remove-Item Env:SPOTIFY_CLIENT_ID -ErrorAction SilentlyContinue
.\iniciar.bat
```

Se quiser voltar também os arquivos originais, o [backup](backups/deskdeck-antes-do-widget-spotify.zip) inclui os cinco arquivos editados, com a estrutura de pastas original. Confira se há edições posteriores nesses arquivos antes de restaurá-los. Os novos arquivos da integração deixam de ser carregados assim que os originais são restaurados.
