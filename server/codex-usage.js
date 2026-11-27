import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { config } from './data.js';

const run = promisify(execFile);
const refreshMs = 60_000;
const retryMs = 10_000;
let cached;
let pending;
let installedExecutable;

function normalizeWindow(window) {
  if (!Number.isFinite(window?.usedPercent)) return null;
  return {
    remaining: Math.round(Math.max(0, Math.min(100, 100 - window.usedPercent))),
    durationMins: Number.isSafeInteger(window.windowDurationMins) && window.windowDurationMins > 0
      ? window.windowDurationMins : null,
    resetsAt: Number.isSafeInteger(window.resetsAt) && window.resetsAt > 0 && window.resetsAt <= 8.64e12
      ? window.resetsAt : null,
  };
}

function queryCodex(executable) {
  return new Promise((resolve) => {
    const child = spawn(executable, ['app-server', '--listen', 'stdio://'], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const replies = createInterface({ input: child.stdout });
    let settled = false;
    let shutdown;
    const deadline = setTimeout(() => finish({ status: 'timeout' }, true), 10_000);

    function finish(value, abort = false) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      replies.close();
      if (abort) child.kill();
      else {
        child.stdin.end();
        shutdown = setTimeout(() => child.kill(), 2_000);
        shutdown.unref();
      }
      resolve(value);
    }

    const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
    child.once('error', () => finish({ status: 'launch-failed' }, true));
    child.stdin.on('error', () => finish({ status: 'unavailable' }, true));
    replies.on('error', () => finish({ status: 'unavailable' }, true));
    child.once('close', () => {
      clearTimeout(shutdown);
      finish({ status: 'unavailable' }, true);
    });
    replies.on('line', (line) => {
      let reply;
      try { reply = JSON.parse(line); } catch { return; }
      if (reply?.id === 1) {
        if (reply.error) return finish({ status: 'unavailable' });
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read' });
      }
      if (reply?.id === 2) {
        if (reply.error) {
          const authRequired = /sign.?in|log.?in|authenticat|not logged/i.test(reply.error.message ?? '');
          return finish({ status: authRequired ? 'auth-required' : 'unavailable' });
        }
        const limits = reply.result?.rateLimitsByLimitId?.codex ?? reply.result?.rateLimits;
        const primary = normalizeWindow(limits?.primary);
        const secondary = normalizeWindow(limits?.secondary);
        finish(primary || secondary ? { primary, secondary } : { status: 'unavailable' });
      }
    });
    send({
      id: 1, method: 'initialize',
      params: { clientInfo: { name: 'deskdeck', title: 'DeskDeck', version: '0.1.0' } },
    });
  });
}

async function queryInstalledCodex() {
  const override = (process.env.DESKDECK_CODEX_PATH ?? config.codexPath).trim();
  const initial = await queryCodex(override || installedExecutable || 'codex.exe');
  if (initial.status !== 'launch-failed' || override || process.platform !== 'win32') return initial;

  // O servidor pode iniciar fora do ambiente do app desktop, sem codex.exe no PATH.
  try {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-AppxPackage -Name 'OpenAI.Codex' | ForEach-Object { Join-Path $_.InstallLocation 'app\\resources\\codex.exe' }"],
    { windowsHide: true, timeout: 6000 });
    const executable = stdout.trim();
    if (!executable) return initial;
    const result = await queryCodex(executable);
    installedExecutable = result.status !== 'launch-failed' ? executable : undefined;
    return result;
  } catch {
    return initial;
  }
}

async function readLimits() {
  if (cached && Date.now() < cached.expires) return cached.value;
  if (!pending) {
    pending = queryInstalledCodex().catch(() => ({ status: 'unavailable' })).then((value) => {
      cached = { value, expires: Date.now() + (value.status ? retryMs : refreshMs) };
      return value;
    }).finally(() => { pending = undefined; });
  }
  return pending;
}

export async function codexLimitsRoute(req, res) {
  const reply = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (!['localhost:3000', '127.0.0.1:3000'].includes(req.headers.host)) return reply(403, {});
  if (req.method !== 'GET') return reply(405, {});
  const limits = await readLimits();
  return reply(200, { primary: null, secondary: null, ...limits });
}
