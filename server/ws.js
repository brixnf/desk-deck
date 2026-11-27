import { WebSocketServer } from 'ws';
import { providers } from './providers/index.js';
import { actions } from './actions/index.js';
import { layoutStore } from './layout.js';

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server });

  const broadcast = (msg) => {
    const text = JSON.stringify(msg);
    for (const client of wss.clients) if (client.readyState === 1) client.send(text);
  };
  const stopLayoutUpdates = layoutStore.onChange((revision) => broadcast({ type: 'layout', revision }));
  wss.on('close', stopLayoutUpdates);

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
    console.log('Cliente conectado');
    layoutStore.read().then(({ revision }) => {
      if (socket.readyState === 1) socket.send(JSON.stringify({ type: 'layout', revision }));
    });
    socket.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.type !== 'action') return;

      const action = actions[msg.id];
      const respond = (ok, message) => {
        if (socket.readyState !== 1) return;
        const requestId = Number.isSafeInteger(msg.requestId) ? msg.requestId : undefined;
        socket.send(JSON.stringify({ type: 'action_result', id: msg.id, requestId, ok, message }));
      };
      if (!action) {
        return respond(false, 'Ação desconhecida');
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
