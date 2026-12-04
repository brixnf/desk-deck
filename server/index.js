import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createSocket } from 'node:dgram';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import { dataDir, loadData, prepareDataDirectory } from './data.js';
import { warmUp } from './lib/keys.js';
import { runPowerShell } from './lib/powershell.js';
import { watchUsbTunnel } from './usb-tunnel.js';
import { createOpenTicket, loadPairing } from './pairing.js';
import { clearLan, enableLan, lanAdapters } from './local-request.js';

const HOST = '127.0.0.1';
const PORT = 3000;
let handler = (_req, res) => {
  res.writeHead(503);
  res.end('Desk Deck inicializando');
};
const server = http.createServer((req, res) => handler(req, res));
let lanServer;
const wifiPreference = path.join(dataDir, 'wifi-enabled');

async function selectLanAddress() {
  const adapters = lanAdapters();
  if (adapters.length === 1) return adapters[0].address;
  if (adapters.length > 1) {
    const socket = createSocket('udp4');
    try {
      const connected = once(socket, 'connect');
      // Conectar um socket UDP escolhe a rota local sem enviar dados.
      socket.connect(9, '192.0.2.1');
      await connected;
      const { address } = socket.address();
      if (adapters.some(adapter => adapter.address === address)) return address;
    } finally {
      socket.close();
    }
  }
  throw new Error('Não foi possível identificar a rede local. Confira a conexão Ethernet ou Wi-Fi do PC.');
}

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
  if (lanArgument !== -1 && !lanAddress) throw new Error('Informe o endereço IPv4 após --lan.');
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
  const attachLanSocket = attachWebSocket(server);
  const lanConnections = new Set();
  async function startLan(address) {
    if (lanServer?.listening) return;
    const selected = address ?? await selectLanAddress();
    enableLan(selected, PORT);
    const listener = http.createServer((req, res) => handler(req, res));
    listener.on('connection', (socket) => {
      lanConnections.add(socket);
      socket.once('close', () => lanConnections.delete(socket));
    });
    attachLanSocket(listener);
    try {
      const ready = once(listener, 'listening');
      listener.listen({ port: PORT, host: selected, exclusive: true });
      await ready;
      lanServer = listener;
    } catch (error) {
      clearLan();
      throw error;
    }
    console.log(`Painel pela rede local em http://${selected}:${PORT}`);
  }
  async function stopLan() {
    if (!lanServer) return;
    const closed = new Promise((resolve) => lanServer.close(resolve));
    for (const socket of lanConnections) socket.destroy();
    await closed;
    lanServer = undefined;
    clearLan();
  }
  if (lanAddress) {
    await startLan(lanAddress);
  } else if (await readFile(wifiPreference, 'utf8').then(value => value.trim() === 'enabled', () => false)) {
    try { await startLan(); }
    catch (error) { console.warn('Wi-Fi indisponível:', error.message); }
  }
  let wifiQueue = Promise.resolve();
  function setWifiEnabled(enabled) {
    const update = wifiQueue.then(async () => {
      const wasActive = Boolean(lanServer?.listening);
      if (enabled) await startLan();
      try {
        await writeFile(wifiPreference, enabled ? 'enabled\n' : 'disabled\n');
      } catch (error) {
        if (enabled && !wasActive) await stopLan();
        throw error;
      }
      if (!enabled) await stopLan();
    });
    wifiQueue = update.catch(() => {});
    return update;
  }
  handler = createStaticHandler({ setWifiEnabled });
  server.once('close', watchUsbTunnel(PORT));
  console.log(`Desk Deck rodando em http://${HOST}:${PORT}`);

  const openEditor = process.argv.includes('--open-editor');
  if (openEditor || process.argv.includes('--open')) {
    try {
      const ticket = createOpenTicket();
      const url = `http://${HOST}:${PORT}${openEditor ? '/editor' : '/'}#deskdeck-open=${ticket}`;
      if (openEditor) {
        const script = fileURLToPath(new URL('./open-editor.ps1', import.meta.url));
        await runPowerShell(`& '${script.replace(/'/g, "''")}' -Url '${url}'`);
      } else {
        await runPowerShell(`Start-Process '${url}'`);
      }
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
