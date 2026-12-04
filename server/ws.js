import { WebSocketServer } from 'ws';
import { providers } from './providers/index.js';
import { actions } from './actions/index.js';
import { layoutStore } from './layout.js';
import { hasPanelOrigin } from './local-request.js';
import { isPaired } from './pairing.js';
import { onWeatherLocationChange } from './weather-location.js';

export function attachWebSocket(server, lanServer) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    verifyClient: ({ req }) => hasPanelOrigin(req) && isPaired(req),
  });
  const upgrade = (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (client) => wss.emit('connection', client, req));
  };
  server.on('upgrade', upgrade);
  lanServer?.on('upgrade', upgrade);
  server.once('close', () => wss.close());

  const broadcast = (msg) => {
    const text = JSON.stringify(msg);
    for (const client of wss.clients) if (client.readyState === 1) client.send(text);
  };
  const stopLayoutUpdates = layoutStore.onChange((revision) => broadcast({ type: 'layout', revision }));
  wss.on('close', stopLayoutUpdates);
  const stopWeatherUpdates = onWeatherLocationChange(() => broadcast({ type: 'weather-location' }));
  wss.on('close', stopWeatherUpdates);

  // Cada provider coleta dados periodicamente e transmite para todos os clientes
  for (const p of providers) {
    const tick = async () => {
      try { broadcast({ type: 'data', source: p.id, payload: await p.collect() }); }
      catch (e) { console.error(`[provider ${p.id}]`, e.message); }
    };
    tick();
    setInterval(tick, p.intervalMs);
  }

  wss.on('connection', (socket, req) => {
    let windowStart = Date.now();
    let count = 0;
    socket.on('error', () => socket.terminate());
    console.log('Cliente conectado');
    layoutStore.read().then(({ revision }) => {
      if (socket.readyState === 1) socket.send(JSON.stringify({ type: 'layout', revision }));
    });
    socket.on('message', async (raw) => {
      if (Date.now() - windowStart >= 1000) {
        windowStart = Date.now();
        count = 0;
      }
      if (++count > 40) return socket.close(1008);
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || msg.type !== 'action' || typeof msg.id !== 'string') return;

      const action = Object.hasOwn(actions, msg.id) ? actions[msg.id] : undefined;
      const respond = (ok, message) => {
        if (socket.readyState !== 1) return;
        const requestId = Number.isSafeInteger(msg.requestId) ? msg.requestId : undefined;
        socket.send(JSON.stringify({ type: 'action_result', id: msg.id, requestId, ok, message }));
      };
      if (!action) {
        return respond(false, 'Ação desconhecida');
      }
      if (['list-split-windows', 'split-windows'].includes(msg.id) &&
          req.headers.origin !== 'http://' + req.headers.host) {
        return respond(false, 'Abra o painel do Desk Deck para organizar janelas.');
      }
      if (msg.id === 'custom-shortcut' &&
          (!['localhost:3000', '127.0.0.1:3000'].includes(req.headers.host) ||
           req.headers.origin !== 'http://' + req.headers.host)) {
        return respond(false, 'Abra o DeskDeck pelo endereço local.');
      }
      try {
        const message = await action(msg.params);
        respond(true, message);
      } catch (e) {
        respond(false, e.message);
      }
    });
    socket.on('close', () => console.log('Cliente desconectado'));
  });
}
