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
  const setupSteps = document.getElementById('spotify-setup-steps');
  const configure = document.getElementById('spotify-configure');
  const clientId = document.getElementById('spotify-client-id');
  const clientError = document.getElementById('spotify-client-error');
  const redirectUri = document.getElementById('spotify-redirect-uri');
  const copyStatus = document.getElementById('spotify-copy-status');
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
    setupSteps.hidden = data.enabled !== false;
    connect.textContent = data.connected ? 'Reconectar Spotify' : 'Conectar Spotify';
    disconnect.hidden = data.connected !== true;
    connectedBadge.hidden = typeof data.enabled !== 'boolean';
    connectedBadge.dataset.state = data.connected ? 'connected' : 'disconnected';
    connectedBadge.textContent = !data.enabled ? 'A configurar' : data.connected ? 'Conectado' : 'Desconectado';
    status.textContent = notice ?? data.message ?? (data.enabled === false
      ? 'Cole o Client ID do seu app no Spotify.'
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

  document.getElementById('spotify-copy-uri').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(redirectUri.value);
      copyStatus.textContent = 'Copiado.';
    } catch {
      redirectUri.select();
      copyStatus.textContent = 'Pressione Ctrl+C para copiar a URI selecionada.';
    }
  });

  clientId.addEventListener('input', () => {
    clientId.removeAttribute('aria-invalid');
    clientError.textContent = '';
  });
  configure.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = clientId.value.trim();
    if (!/^[a-fA-F0-9]{32}$/.test(value)) {
      clientId.setAttribute('aria-invalid', 'true');
      clientError.textContent = 'Cole um Client ID com 32 caracteres, usando apenas números e letras de A a F.';
      clientId.focus();
      return;
    }
    void run(event.submitter, async () => {
      const data = await request('configure', 'POST', { 'X-DeskDeck-Spotify-Client-Id': value });
      if (!data.enabled) {
        clientError.textContent = data.message ?? 'Não foi possível salvar o Client ID.';
        return;
      }
      clientId.value = '';
      clientError.textContent = '';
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
