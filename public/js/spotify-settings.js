const notices = {
  connected: 'Conta conectada. Adicione Minhas playlists na aba que preferir.',
  cancelled: 'Conexão cancelada.',
  expired: 'O pedido expirou. Tente conectar novamente.',
  error: 'O Spotify não concluiu a conexão. Tente novamente.',
};

async function request(endpoint, method = 'GET', headers) {
  const response = await fetch('/api/spotify/' + endpoint, { method, headers, cache: 'no-store' });
  return response.json();
}

export async function mountSpotifySettings() {
  const settings = document.getElementById('spotify-settings');
  const status = document.getElementById('spotify-status');
  const connectedBadge = document.getElementById('spotify-connected-badge');
  const connect = document.getElementById('spotify-connect');
  const disconnect = document.getElementById('spotify-disconnect');
  const setup = document.getElementById('spotify-setup');
  const configure = document.getElementById('spotify-configure');
  const clientId = document.getElementById('spotify-client-id');
  const url = new URL(location.href);
  const result = url.searchParams.get('spotify');
  if (result) {
    const dialog = settings.closest('dialog');
    if (dialog && !dialog.open) dialog.showModal();
    url.searchParams.delete('spotify');
    history.replaceState(null, '', url);
  }

  async function refresh(notice) {
    const data = await request('status');
    connect.hidden = data.enabled !== true;
    configure.hidden = data.enabled !== false;
    setup.hidden = data.enabled !== false;
    connect.textContent = data.connected ? 'Reconectar Spotify' : 'Conectar Spotify';
    disconnect.hidden = data.connected !== true;
    connectedBadge.hidden = data.connected !== true;
    status.textContent = notice ?? data.message ?? (data.enabled === false
      ? 'Cole o Client ID do aplicativo que você já cadastrou. Na primeira configuração, cadastre http://127.0.0.1:3000/api/spotify/callback como URI de redirecionamento no Spotify.'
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

  configure.addEventListener('submit', (event) => {
    event.preventDefault();
    void run(event.submitter, async () => {
      const data = await request('configure', 'POST', { 'X-DeskDeck-Spotify-Client-Id': clientId.value.trim() });
      if (!data.enabled) {
        status.textContent = data.message ?? 'Não foi possível salvar o Client ID.';
        return;
      }
      clientId.value = '';
      await refresh('Client ID salvo. Clique em Conectar Spotify.');
    });
  });

  disconnect.addEventListener('click', () => run(disconnect, async () => {
    const data = await request('disconnect', 'POST');
    if (data.connected === false) await refresh('Conta desconectada deste Desk Deck.');
    else status.textContent = data.message ?? 'Não foi possível desconectar.';
  }));

  try { await refresh(Object.hasOwn(notices, result) ? notices[result] : undefined); }
  catch { status.textContent = 'Não foi possível acessar a integração com o Spotify.'; }
}
