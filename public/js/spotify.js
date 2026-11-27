const messages = {
  connected: 'Conta conectada.',
  cancelled: 'Conexão cancelada.',
  expired: 'O pedido de conexão expirou. Tente novamente.',
  error: 'O Spotify não concluiu a conexão. Tente novamente.',
};

export function spotifyPlaylists(cfg, card) {
  card.hidden = true;
  card.innerHTML = `
    <header class="playlist-header">
      <h2>Minhas playlists</h2>
      <img src="/spotify-logo.png" alt="Spotify" width="74" loading="lazy">
    </header>
    <p class="small playlist-status" role="status"></p>
    <div class="playlist-list"></div>
    <div class="playlist-controls">
      <button class="btn" type="button" data-action="connect" hidden>Conectar Spotify</button>
      <button class="btn" type="button" data-action="previous" hidden>Anterior</button>
      <button class="btn" type="button" data-action="next" hidden>Próxima</button>
      <button class="btn" type="button" data-action="refresh">Atualizar</button>
      <button class="btn" type="button" data-action="disconnect" hidden>Desconectar</button>
    </div>`;

  const status = card.querySelector('.playlist-status');
  const list = card.querySelector('.playlist-list');
  const controls = Object.fromEntries(
    [...card.querySelectorAll('button')].map((button) => [button.dataset.action, button]),
  );
  let offset = 0;
  let busy = false;

  async function request(endpoint, method = 'GET') {
    const response = await fetch('/api/spotify/' + endpoint, { method, cache: 'no-store' });
    return response.json();
  }

  async function update(work) {
    if (busy) return;
    busy = true;
    card.setAttribute('aria-busy', 'true');
    try {
      await work();
    } catch {
      status.textContent = 'Não foi possível acessar a integração. Tente atualizar.';
    } finally {
      busy = false;
      card.removeAttribute('aria-busy');
    }
  }

  function drawItem(item) {
    const link = document.createElement('a');
    link.className = 'playlist-item';
    link.href = 'https://open.spotify.com/playlist/' + item.id;
    link.setAttribute('aria-label', `Abrir ${item.name} no Spotify do PC`);

    const cover = document.createElement('span');
    cover.className = 'playlist-cover';
    if (item.cover) {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = item.cover;
      img.addEventListener('error', () => img.remove(), { once: true });
      cover.append(img);
    }
    const name = document.createElement('span');
    name.textContent = item.name;
    link.append(cover, name);
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      update(async () => {
        const result = await request('open?id=' + item.id, 'POST');
        status.textContent = result.message ?? 'Não foi possível abrir a playlist.';
      });
    });
    return link;
  }

  function render(data, notice) {
    card.hidden = data.enabled === false;
    if (card.hidden) return;
    const { message, connected, items = [], previousOffset, nextOffset } = data;
    controls.connect.hidden = connected === true;
    controls.disconnect.hidden = connected === false;
    controls.previous.hidden = previousOffset == null;
    controls.next.hidden = nextOffset == null;
    controls.previous.dataset.offset = previousOffset;
    controls.next.dataset.offset = nextOffset;
    list.replaceChildren(...items.map(drawItem));
    status.textContent = message ?? notice ?? (connected
      ? items.length ? 'Toque para abrir no Spotify do PC.' : 'Nenhuma playlist nesta página.'
      : 'Conecte sua conta para ver suas playlists.');
  }

  const load = (target = offset, notice) => update(async () => {
    const data = await request('playlists?offset=' + target);
    offset = data.offset ?? 0;
    render(data, notice);
  });

  controls.connect.addEventListener('click', () => update(async () => {
    const data = await request('connect', 'POST');
    if (data.url) location.assign(data.url);
    else status.textContent = data.message ?? 'A integração está desativada.';
  }));
  controls.disconnect.addEventListener('click', () => update(async () => {
    const data = await request('disconnect', 'POST');
    if (data.connected !== false) {
      status.textContent = data.message ?? 'Não foi possível desconectar.';
      return;
    }
    offset = 0;
    render(data, 'Conta desconectada deste DeskDeck.');
  }));
  controls.refresh.addEventListener('click', () => load(0));
  for (const button of [controls.previous, controls.next]) {
    button.addEventListener('click', () => load(Number(button.dataset.offset)));
  }
  return (result) => load(offset, messages[result]);
}
