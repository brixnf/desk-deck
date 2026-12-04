import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from './data.js';

const run = promisify(execFile);
let adbStarted = false;
let openedOnConnection = false;

async function adb(args, timeout) {
  const { stdout } = await run(config.adbPath || 'adb.exe', args, { windowsHide: true, timeout });
  return stdout;
}

export async function checkUsbTunnel(port) {
  const endpoint = `tcp:${port}`;
  try {
    if (!adbStarted) {
      // O daemon pode demorar mais para iniciar logo após o login do Windows.
      await adb(['start-server'], 22_000);
      adbStarted = true;
    }
    const mappings = await adb(['-d', 'reverse', '--list'], 3500);
    const existing = mappings.split(/\r?\n/).map((line) => line.trim().split(/\s+/))
      .find((parts) => parts.at(-2) === endpoint);
    if (existing) return existing.at(-1) === endpoint ? 'ready' : 'conflict';
    await adb(['-d', 'reverse', '--no-rebind', endpoint, endpoint], 3500);
    openedOnConnection = false;
    return 'ready';
  } catch (error) {
    if (error.code === 'ENOENT') {
      adbStarted = false;
      return 'missing';
    }
    const detail = error.stderr || error.message;
    if (/unauthorized/i.test(detail)) return 'unauthorized';
    if (/more than one|multiple devices/i.test(detail)) return 'multiple';
    if (/no devices?|no usb|not found|offline/i.test(detail)) return 'disconnected';
    adbStarted = false;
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
    if (['disconnected', 'unauthorized', 'multiple'].includes(state)) openedOnConnection = false;
    if (state === 'ready' && config.androidAutoOpen && !openedOnConnection) {
      openedOnConnection = true;
      try {
        for (const app of ['app.deskdeck.panel', 'app.deskdeck.panel.preview']) {
          const apk = await adb(['-d', 'shell', 'pm', 'path', app], 3500).catch((error) => {
            if (error.code === 1 && !error.stderr?.trim()) return '';
            throw error;
          });
          if (!apk.includes('package:')) continue;
          await adb(['-d', 'shell', 'am', 'start', '-a', 'app.deskdeck.panel.USB',
            '-n', app + '/app.deskdeck.panel.MainActivity'], 5000);
          break;
        }
      } catch {
        console.warn('[USB] Não foi possível abrir o aplicativo no Android.');
      }
    }
    if (stopped) return;
    timer = setTimeout(check, 4000);
    timer.unref();
  }
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
