import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from './data.js';

const run = promisify(execFile);

async function adb(...args) {
  const { stdout } = await run(config.adbPath || 'adb.exe', ['-d', ...args], { windowsHide: true, timeout: 3500 });
  return stdout;
}

export async function checkUsbTunnel(port) {
  const endpoint = `tcp:${port}`;
  try {
    const mappings = await adb('reverse', '--list');
    const existing = mappings.split(/\r?\n/).map((line) => line.trim().split(/\s+/))
      .find((parts) => parts.at(-2) === endpoint);
    if (existing) return existing.at(-1) === endpoint ? 'ready' : 'conflict';
    await adb('reverse', '--no-rebind', endpoint, endpoint);
    return 'ready';
  } catch (error) {
    if (error.code === 'ENOENT') return 'missing';
    const detail = error.stderr || error.message;
    if (/unauthorized/i.test(detail)) return 'unauthorized';
    if (/more than one|multiple devices/i.test(detail)) return 'multiple';
    if (/no devices?|no usb|not found|offline/i.test(detail)) return 'disconnected';
    return 'unavailable';
  }
}

const messages = {
  ready: 'Túnel USB ativo.',
  conflict: 'A porta do DeskDeck no Android já está mapeada para outro destino.',
  missing: 'ADB não encontrado. Confira o PATH ou o campo adbPath no config.json.',
  unauthorized: 'Autorize a depuração USB no Android para conectar o painel.',
  multiple: 'Há mais de um Android via USB. Deixe conectado apenas o aparelho do painel.',
  disconnected: 'Aguardando o Android pelo USB.',
  unavailable: 'Túnel USB indisponível. Tentando novamente.',
};
let usbStatus = { state: 'checking', message: 'Aguardando a primeira verificação USB.' };

export function usbStatusRoute(req, res) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(usbStatus));
}

export function watchUsbTunnel(port) {
  let lastState;
  let stopped = false;
  let timer;
  async function check() {
    const state = await checkUsbTunnel(port);
    if (stopped) return;
    usbStatus = { state, message: messages[state] };
    if (state !== lastState) console.log(`[USB] ${messages[state]}`);
    lastState = state;
    timer = setTimeout(check, 4000);
    timer.unref();
  }
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
