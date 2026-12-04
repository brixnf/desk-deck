import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { format } from 'node:util';
import { dataDir, loadData, prepareDataDirectory } from './data.js';
import { warmUp } from './lib/keys.js';
import { runPowerShell } from './lib/powershell.js';
import { watchUsbTunnel } from './usb-tunnel.js';
import { createOpenTicket, loadPairing } from './pairing.js';
import { enableLan } from './local-request.js';

const HOST = '127.0.0.1';
const PORT = 3000;
let handler = (_req, res) => {
  res.writeHead(503);
  res.end('Desk Deck inicializando');
};
const server = http.createServer((req, res) => handler(req, res));
let lanServer;

function enableFileLogging() {
  const file = path.join(dataDir, 'deskdeck.log');
  appendFileSync(file, '', 'utf8');
  const originalError = console.error.bind(console);
  let warned = false;
  for (const level of ['log', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      try {
        appendFileSync(file, `${new Date().toISOString()} [${level.toUpperCase()}] ${format(...args)}\n`, 'utf8');
      } catch (error) {
        if (warned) return;
        warned = true;
        originalError('Não foi possível escrever no log do Desk Deck:', error.message);
      }
    };
  }
}

try {
  const lanArgument = process.argv.indexOf('--lan');
  const lanAddress = lanArgument === -1 ? undefined : process.argv[lanArgument + 1];
  if (lanArgument !== -1) enableLan(lanAddress, PORT);
  // A porta fixa impede uma segunda instância antes de iniciar monitores ou gravar dados.
  const listening = once(server, 'listening');
  server.listen({ port: PORT, host: HOST, exclusive: true });
  await listening;
  await prepareDataDirectory();
  enableFileLogging();
  await loadData();
  loadPairing();

  const [{ createStaticHandler }, { attachWebSocket }] = await Promise.all([
    import('./http.js'),
    import('./ws.js'),
  ]);
  handler = createStaticHandler();
  if (lanAddress) {
    lanServer = http.createServer((req, res) => handler(req, res));
    const lanListening = once(lanServer, 'listening');
    lanServer.listen({ port: PORT, host: lanAddress, exclusive: true });
    await lanListening;
    console.log(`Painel pela rede local em http://${lanAddress}:${PORT}`);
  }
  attachWebSocket(server, lanServer);
  server.once('close', watchUsbTunnel(PORT));
  console.log(`Desk Deck rodando em http://${HOST}:${PORT}`);

  if (process.argv.includes('--open')) {
    try {
      const ticket = createOpenTicket();
      await runPowerShell(`Start-Process 'http://${HOST}:${PORT}/#deskdeck-open=${ticket}'`);
    } catch {
      console.warn('Não foi possível abrir o navegador. Use http://127.0.0.1:3000/ para acessar o painel.');
    }
  }

  // Abre o PowerShell em segundo plano já na partida, para as ações responderem rápido
  const t0 = Date.now();
  warmUp()
    .then(() => console.log(`PowerShell pronto (${Date.now() - t0} ms)`))
    .catch((e) => console.warn('Aviso: não consegui preparar o PowerShell:', e.message));
} catch (error) {
  if (lanServer?.listening) lanServer.close();
  if (server.listening) server.close();
  if (error.code === 'EADDRINUSE') {
    console.error(`A porta ${HOST}:${PORT} está em uso. Já pode haver uma instância do Desk Deck rodando.`);
  } else {
    console.error('Não foi possível iniciar o Desk Deck:', error.message);
  }
  process.exitCode = 1;
}
