import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config, dataDir, saveSpotifyClientId } from './data.js';
import { runPowerShell } from './lib/powershell.js';
import { protect, unprotect } from './lib/dpapi.js';

const clientIdPattern = /^[a-f0-9]{32}$/i;
let clientId = (process.env.SPOTIFY_CLIENT_ID ?? config.spotifyClientId).trim();
export let spotifyPlaylistsEnabled = clientIdPattern.test(clientId);
const redirectUri = 'http://127.0.0.1:3000/api/spotify/callback';
const tokenDir = path.join(dataDir, 'Spotify');
const playlistId = /^[a-zA-Z0-9]{22}$/;
const pageSize = 12;
const playbackScopes = 'user-read-playback-state user-modify-playback-state';
let token;
let authorization;
let queue = Promise.resolve();
const loadedPlaylists = new Map();

function spotifyCover(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const spotifyHost = /\.(scdn\.co|spotifycdn\.com)$/i.test(url.hostname);
    return url.protocol === 'https:' && spotifyHost && !url.username && !url.password && !url.port
      ? url.href : null;
  } catch {
    return null;
  }
}

function tokenPath() {
  return path.join(tokenDir, clientId + '.json');
}

async function saveToken(data, previousRefreshToken) {
  if (typeof data.access_token !== 'string' || !Number.isFinite(data.expires_in)) {
    throw new Error('Resposta de autenticação inválida.');
  }
  const next = {
    access: data.access_token,
    refresh: data.refresh_token ?? previousRefreshToken,
    expires: Date.now() + data.expires_in * 1000,
  };
  if (typeof next.refresh !== 'string' || !next.refresh) throw new Error('Sessão incompleta.');
  await writeToken(next);
  token = next;
}

async function writeToken(next) {
  const sealed = await protect(Buffer.from(JSON.stringify(next)));
  await mkdir(tokenDir, { recursive: true });
  const temporary = tokenPath() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify({ dpapi: sealed.toString('base64') }), { mode: 0o600 });
    await rename(temporary, tokenPath());
  } finally {
    await rm(temporary, { force: true });
  }
}

async function clearToken() {
  await rm(tokenPath(), { force: true });
  token = null;
  loadedPlaylists.clear();
}

async function requestToken(params) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, ...params }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await response.json();
  if (data.error === 'invalid_grant') return null;
  if (!response.ok) throw new Error('Spotify recusou a autenticação.');
  return data;
}

async function accessToken(force = false) {
  if (token === undefined) {
    try {
      const stored = JSON.parse(await readFile(tokenPath(), 'utf8'));
      const current = typeof stored?.dpapi === 'string'
        ? JSON.parse((await unprotect(Buffer.from(stored.dpapi, 'base64'))).toString('utf8'))
        : stored;
      if (!current?.access || !current?.refresh || !Number.isFinite(current.expires)) {
        await clearToken();
      } else {
        if (current === stored) await writeToken(current);
        token = current;
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      await clearToken();
    }
  }
  if (!token) return null;
  if (!force && token.expires > Date.now() + 30000) return token.access;
  const data = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh });
  if (!data) {
    await clearToken();
    return null;
  }
  await saveToken(data, token.refresh);
  return token.access;
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function spotifyRequest(endpoint, options = {}) {
  let access = await accessToken();
  if (!access) return null;
  const send = (bearer) => fetch('https://api.spotify.com/v1' + endpoint, {
    ...options,
    headers: { ...options.headers, Authorization: 'Bearer ' + bearer },
    signal: AbortSignal.timeout(8000),
  });
  let response = await send(access);
  if (response.status === 401) {
    access = await accessToken(true);
    response = access ? await send(access) : null;
  }
  return response;
}

function trackFrom(entry) {
  const track = entry?.item ?? entry?.track;
  if (entry?.is_local || track?.is_local || track?.is_playable === false ||
      !/^spotify:track:[A-Za-z0-9]{22}$/.test(track?.uri ?? '') ||
      typeof track.name !== 'string') return null;
  return {
    uri: track.uri,
    name: track.name,
    artist: (track.artists ?? []).map(({ name }) => name).filter(Boolean).join(', '),
  };
}

function route(method, handle, { callback = false, serial = true, requiresConfiguration = true, panel = false } = {}) {
  return (req, res) => {
    if (requiresConfiguration && !spotifyPlaylistsEnabled) return json(res, 404, { enabled: false });
    const host = req.headers.host;
    if (!panel && host !== '127.0.0.1:3000' && host !== 'localhost:3000') {
      return json(res, 403, { message: 'Acesse pelo endereço local do DeskDeck.' });
    }
    const origin = 'http://' + host;
    if (req.method !== method) return json(res, 405, { message: 'Método inválido.' });
    if (method === 'POST' && req.headers.origin !== origin) {
      return json(res, 403, { message: 'Origem inválida.' });
    }
    if (callback && host !== '127.0.0.1:3000') {
      return json(res, 403, { message: 'Endereço de retorno inválido.' });
    }
    const params = new URL(req.url, origin).searchParams;
    const run = () => Promise.resolve().then(() => handle(res, params, origin, req)).catch(() => {
      if (callback) return returnToDeck(res, origin, 'error');
      json(res, 502, { message: 'Não foi possível concluir a operação com o Spotify. Tente novamente.' });
    });
    if (serial) queue = queue.then(run);
    else void run();
  };
}

function returnToDeck(res, origin, result, returnPath = '/') {
  res.writeHead(303, {
    Location: origin + returnPath + '?spotify=' + result,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  res.end();
}

export const spotifyRoutes = {
  '/api/spotify/configure': route('POST', async (res, _params, _origin, req) => {
    const submitted = req.headers['x-deskdeck-spotify-client-id'];
    if (typeof submitted !== 'string' || !clientIdPattern.test(submitted)) {
      return json(res, 400, { message: 'Cole o Client ID de 32 caracteres do seu app no Spotify.' });
    }
    if (process.env.SPOTIFY_CLIENT_ID !== undefined) {
      return json(res, 409, { message: 'O Client ID deste PC é definido pela variável SPOTIFY_CLIENT_ID.' });
    }
    if (spotifyPlaylistsEnabled) {
      return json(res, 409, { message: 'Este Desk Deck já tem um Client ID configurado. Reabra o editor.' });
    }
    await saveSpotifyClientId(submitted);
    clientId = submitted;
    spotifyPlaylistsEnabled = true;
    json(res, 200, { enabled: true, connected: false });
  }, { requiresConfiguration: false }),

  '/api/spotify/status': route('GET', async (res) => {
    json(res, 200, { enabled: true, connected: Boolean(await accessToken()) });
  }),

  '/api/spotify/connect': route('POST', (res, params, origin) => {
    if (origin !== 'http://127.0.0.1:3000') {
      return json(res, 400, { message: 'No navegador do PC, abra http://127.0.0.1:3000 para conectar o Spotify.' });
    }
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(32).toString('base64url');
    const returnPath = params.get('from') === 'editor' ? '/editor' : '/';
    authorization = { state, verifier, returnPath, expires: Date.now() + 10 * 60 * 1000 };
    const url = new URL('https://accounts.spotify.com/authorize');
    url.search = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
      state, scope: 'playlist-read-private playlist-read-collaborative ' + playbackScopes,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    json(res, 200, { url: url.href });
  }),

  '/api/spotify/callback': route('GET', async (res, params, origin) => {
    const attempt = authorization;
    if (!attempt || attempt.expires < Date.now() || params.get('state') !== attempt.state) {
      return returnToDeck(res, origin, 'expired');
    }
    authorization = undefined;
    if (!params.get('code')) return returnToDeck(res, origin, 'cancelled', attempt.returnPath);
    try {
      const data = await requestToken({
        grant_type: 'authorization_code', code: params.get('code'),
        redirect_uri: redirectUri, code_verifier: attempt.verifier,
      });
      if (!data) return returnToDeck(res, origin, 'expired', attempt.returnPath);
      await saveToken(data);
      loadedPlaylists.clear();
      returnToDeck(res, origin, 'connected', attempt.returnPath);
    } catch {
      returnToDeck(res, origin, 'error', attempt.returnPath);
    }
  }, { callback: true }),

  '/api/spotify/playlists': route('GET', async (res, params) => {
    const offset = Number(params.get('offset') ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) {
      return json(res, 400, { message: 'Página inválida.' });
    }
    let access = await accessToken();
    if (!access) return json(res, 200, { connected: false });
    const url = new URL('https://api.spotify.com/v1/me/playlists');
    url.search = new URLSearchParams({ limit: pageSize, offset });
    const list = (bearer) => fetch(url, {
      headers: { Authorization: 'Bearer ' + bearer },
      signal: AbortSignal.timeout(8000),
    });
    let reply = await list(access);
    if (reply.status === 401) {
      access = await accessToken(true);
      if (!access) return json(res, 200, { connected: false });
      reply = await list(access);
      if (reply.status === 401) {
        await clearToken();
        return json(res, 200, { connected: false });
      }
    }
    if (reply.status === 403) {
      return json(res, 403, { message: 'Spotify bloqueou o acesso. Confira se a conta está autorizada no app.', connected: true });
    }
    if (reply.status === 429) {
      return json(res, 429, { message: 'Spotify limitou as consultas. Aguarde e tente novamente.', connected: true });
    }
    if (!reply.ok) throw new Error('Spotify indisponível.');
    const data = await reply.json();
    const items = data.items
      .filter((item) => typeof item?.id === 'string' && playlistId.test(item.id) && typeof item.name === 'string')
      .map((item) => {
        const cover = spotifyCover(item.images?.[0]?.url);
        loadedPlaylists.set(item.id, cover);
        return {
          id: item.id, name: item.name,
          cover: cover ? '/api/spotify/cover?id=' + item.id : null,
        };
      });
    json(res, 200, {
      connected: true, items, offset,
      nextOffset: data.next && offset + pageSize <= 100000 ? offset + pageSize : null,
      previousOffset: offset > 0 ? Math.max(0, offset - pageSize) : null,
    });
  }, { panel: true }),

  '/api/spotify/cover': route('GET', async (res, params) => {
    const id = params.get('id');
    const cover = loadedPlaylists.get(id);
    if (!cover) return json(res, 404, {});
    const reply = await fetch(cover, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    const type = reply.headers.get('content-type')?.split(';')[0];
    if (!reply.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type ?? '')) return json(res, 404, {});
    const image = Buffer.from(await reply.arrayBuffer());
    if (loadedPlaylists.get(id) !== cover) return json(res, 404, {});
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(image);
  }, { serial: false, panel: true }),

  '/api/spotify/tracks': route('GET', async (res, params) => {
    const id = params.get('id');
    const offset = Number(params.get('offset') ?? 0);
    if (!playlistId.test(id ?? '') || !loadedPlaylists.has(id) ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 100000) {
      return json(res, 400, { message: 'Atualize a lista e selecione a playlist novamente.' });
    }
    const reply = await spotifyRequest(`/playlists/${id}/items?limit=${pageSize}&offset=${offset}`);
    if (!reply) return json(res, 401, { message: 'Conecte sua conta Spotify novamente.' });
    if (reply.status === 403) {
      return json(res, 403, { message: 'O Spotify só libera as faixas de playlists que você criou ou em que colabora. Você pode abrir esta playlist no Spotify.' });
    }
    if (!reply.ok) throw new Error('Spotify indisponível.');
    const data = await reply.json();
    const items = data.items.flatMap((entry, index) => {
      const track = trackFrom(entry);
      return track ? [{ ...track, position: offset + index }] : [];
    });
    json(res, 200, {
      items,
      nextOffset: data.next && offset + pageSize <= 100000 ? offset + pageSize : null,
      previousOffset: offset > 0 ? Math.max(0, offset - pageSize) : null,
    });
  }, { panel: true }),

  '/api/spotify/play': route('POST', async (res, params) => {
    const id = params.get('id');
    const uri = params.get('track');
    const position = Number(params.get('position') ?? NaN);
    if (!playlistId.test(id ?? '') || !loadedPlaylists.has(id) ||
        !/^spotify:track:[A-Za-z0-9]{22}$/.test(uri ?? '') ||
        !Number.isSafeInteger(position) || position < 0 || position > 100000) {
      return json(res, 400, { message: 'Selecione uma faixa da playlist novamente.' });
    }
    const needsConsent = 'Reconecte o Spotify no editor e autorize o controle de reprodução.';
    const devicesReply = await spotifyRequest('/me/player/devices');
    if (!devicesReply || devicesReply.status === 403) return json(res, 403, { message: needsConsent });
    if (!devicesReply.ok) throw new Error('Spotify indisponível.');
    const { devices } = await devicesReply.json();
    const computers = devices.filter(({ id, type, is_restricted }) => id && type === 'Computer' && !is_restricted);
    const computer = computers.find(({ is_active }) => is_active) ?? (computers.length === 1 ? computers[0] : null);
    if (!computer) {
      return json(res, 409, {
        message: 'Abra o Spotify no PC e selecione esse computador como dispositivo ativo no Spotify.',
      });
    }
    const reply = await spotifyRequest(`/playlists/${id}/items?limit=1&offset=${position}`);
    if (!reply || !reply.ok) return json(res, 409, { message: 'Não foi possível verificar a faixa. Atualize a playlist.' });
    const { items } = await reply.json();
    if (trackFrom(items?.[0])?.uri !== uri) {
      return json(res, 409, { message: 'A playlist mudou. Volte e abra a playlist novamente.' });
    }
    const play = await spotifyRequest('/me/player/play?' + new URLSearchParams({ device_id: computer.id }), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context_uri: 'spotify:playlist:' + id, offset: { position } }),
    });
    if (!play || play.status === 403) return json(res, 403, { message: needsConsent });
    if (play.status === 404) return json(res, 409, { message: 'O computador ficou indisponível no Spotify. Abra o Spotify no PC e tente novamente.' });
    if (!play.ok) throw new Error('Não foi possível iniciar a reprodução.');
    json(res, 200, { message: 'Reprodução iniciada no Spotify do computador.' });
  }, { panel: true }),

  '/api/spotify/open': route('POST', async (res, params) => {
    const id = params.get('id');
    if (!token || !playlistId.test(id ?? '') || !loadedPlaylists.has(id)) {
      return json(res, 404, { message: 'Atualize a lista antes de abrir esta playlist.' });
    }
    await runPowerShell(`Start-Process 'spotify:playlist:${id}'`);
    json(res, 200, { message: 'Playlist enviada ao Spotify do PC.' });
  }, { panel: true }),

  '/api/spotify/disconnect': route('POST', async (res) => {
    authorization = undefined;
    await clearToken();
    json(res, 200, { connected: false });
  }),
};
