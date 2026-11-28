const notices = {
  connected: 'Conta conectada. Adicione Minhas playlists na aba que preferir.',
  cancelled: 'Conexão cancelada.',
  expired: 'O pedido expirou. Tente conectar novamente.',
  error: 'O Spotify não concluiu a conexão. Tente novamente.',
};

async function request(endpoint, method = 'GET') {
  const response = await fetch('/api/spotify/' + endpoint, { method, cache: 'no-store' });
  return response.json();
}

export async function mountSpotifySettings() {
  const settings = document.getElementById('spotify-settings');
  const status = document.getElementById('spotify-status');
  const connect = document.getElementById('spotify-connect');
  const disconnect = document.getElementById('spotify-disconnect');
  const setup = document.getElementById('spotify-setup');
  const url = new URL(location.href);
  const result = url.searchParams.get('spotify');
  if (result) {
    settings.open = true;
    url.searchParams.delete('spotify');
    history.replaceState(null, '', url);
  }

  async function refresh(notice) {
    const data = await request('status');
    connect.hidden = data.enabled !== true && data.enabled !== false;
    connect.disabled = data.enabled === false;
    setup.hidden = data.enabled !== false;
    connect.textContent = data.connected ? 'Reconectar Spotify' : 'Conectar Spotify';
    disconnect.hidden = data.connected !== true;
    status.textContent = notice ?? data.message ?? (data.enabled === false
      ? 'Crie um aplicativo no Spotify for Developers e cadastre http://127.0.0.1:3000/api/spotify/callback como URI de redirecionamento. Em seguida, adicione o Client ID ao config.json do DeskDeck (spotifyClientId) e reinicie o servidor.'
      : data.connected ? 'Conta conectada.' : 'Conta desconectada.');
  }

  async function run(button, work) {
    button.disabled = true;
    try { await work(); }
    catch { status.textContent = 'Não foi possível acessar a integração com o Spotify.'; }
    finally { button.disabled = false; }
  }

  connect.addEventListener('click', () => run(connect, async () => {
    const data = await request('connect?from=editor', 'POST');
    if (data.url) location.assign(data.url);
    else status.textContent = data.message ?? 'A integração está desativada.';
  }));

  disconnect.addEventListener('click', () => run(disconnect, async () => {
    const data = await request('disconnect', 'POST');
    if (data.connected === false) await refresh('Conta desconectada deste Desk Deck.');
    else status.textContent = data.message ?? 'Não foi possível desconectar.';
  }));

  try { await refresh(Object.hasOwn(notices, result) ? notices[result] : undefined); }
  catch { status.textContent = 'Não foi possível acessar a integração com o Spotify.'; }
}
