# Widget Minhas playlists

O cartão fica no fim da aba **Mídia**. Ele lista as playlists da conta conectada e abre a playlist escolhida no aplicativo Spotify do Windows.

## Ativar e testar

1. No [painel do Spotify para desenvolvedores](https://developer.spotify.com/dashboard), crie um app usando sua conta Premium, selecione **Web API** e cadastre exatamente o endereço `http://127.0.0.1:3000/api/spotify/callback` em **Redirect URIs**. Se for usar outra conta, adicione-a à lista de usuários autorizados do app.
2. Abra o Desk Deck uma vez para criar o arquivo `%APPDATA%\DeskDeck\config.json`. Nele, preencha o campo `spotifyClientId` com o Client ID do app e reinicie o servidor. Se você já usa a variável `SPOTIFY_CLIENT_ID`, ela tem prioridade sobre o arquivo.

   ```json
   {
     "spotifyClientId": "COLE_SEU_CLIENT_ID_AQUI"
   }
   ```

3. No Chrome ou Edge do Windows, abra `http://localhost:3000`, entre em **Mídia**, role até **Minhas playlists** e toque em **Conectar Spotify**. Entre pelo site do Spotify e autorize a leitura das suas playlists privadas e colaborativas.
4. Com o Spotify instalado no Windows, toque em uma playlist para verificar se ela abre no aplicativo. Depois reabra o DeskDeck no Android. Se ele já estiver na aba **Mídia**, toque em **Atualizar** no cartão.

A autorização vale para a instalação do DeskDeck no PC. Os tokens ativos ficam na subpasta `Spotify` da pasta de dados, por padrão `%APPDATA%\DeskDeck`. Se você usar `DESKDECK_DATA`, abra o `config.json` dessa pasta. O botão **Desconectar** apaga a sessão ativa.

## Voltar ao painel anterior

Para desativar o widget, deixe `spotifyClientId` vazio e, se tiver definido a variável no PowerShell, remova-a. Reinicie o Desk Deck e recarregue o painel.

```powershell
Remove-Item Env:SPOTIFY_CLIENT_ID -ErrorAction SilentlyContinue
.\iniciar.bat
```

Se quiser voltar também os arquivos originais, o [backup](backups/deskdeck-antes-do-widget-spotify.zip) inclui os cinco arquivos editados, com a estrutura de pastas original. Confira se há edições posteriores nesses arquivos antes de restaurá-los. Os novos arquivos da integração deixam de ser carregados assim que os originais são restaurados.
