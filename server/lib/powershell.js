import { spawn } from 'node:child_process';

// Script que roda DENTRO do PowerShell e fica esperando comandos.
// Protocolo (uma linha por mensagem, em base64 para evitar problemas com acentos e aspas):
//   entrada:  "<id> <script em base64>"
//   saída:    "<id> ok|err <resultado em base64>"
const HOST = `
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$utf8 = [Text.Encoding]::UTF8
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $id, $b64 = $line.Split(' ', 2)
  try {
    $code = $utf8.GetString([Convert]::FromBase64String($b64))
    $out = (& ([scriptblock]::Create($code)) | Out-String).Trim()
    $status = 'ok'
  } catch {
    $out = $_.Exception.Message
    $status = 'err'
  }
  [Console]::Out.WriteLine("$id $status " + [Convert]::ToBase64String($utf8.GetBytes($out)))
  [Console]::Out.Flush()
}
`;

export function createPowerShellSession() {
  let session = null;
  let nextId = 1;
  const pending = new Map(); // id -> { resolve, reject, timer }

  function startSession() {
    const encoded = Buffer.from(HOST, 'utf16le').toString('base64');
    const proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    );

    const failAll = (msg) => {
      for (const r of pending.values()) { clearTimeout(r.timer); r.reject(new Error(msg)); }
      pending.clear();
      if (session === proc) session = null; // a próxima chamada abre uma sessão nova
    };

    let buffer = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buffer += chunk;
      let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        const [id, status, b64] = line.split(' ');
        const req = pending.get(Number(id));
        if (!req) continue;
        pending.delete(Number(id));
        clearTimeout(req.timer);
        const out = Buffer.from(b64 ?? '', 'base64').toString('utf8');
        if (status === 'ok') req.resolve(out);
        else req.reject(new Error(out));
      }
    });
    proc.on('exit', () => failAll('O PowerShell foi encerrado'));
    proc.on('error', (e) => failAll(e.message));
    proc.stdin.on('error', () => {});
    return proc;
  }

  // Roda um script no PowerShell persistente e devolve o texto que ele imprimir
  function runPowerShell(script, timeoutMs = 15000) {
    if (pending.size >= 32) return Promise.reject(new Error('Fila do PowerShell cheia'));
    if (!session) session = startSession();
    const proc = session;
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('O PowerShell demorou demais'));
        proc.kill(); // trava? mata e recomeça na próxima chamada
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(`${id} ${Buffer.from(script, 'utf8').toString('base64')}\n`);
    });
  }

  process.on('exit', () => session?.kill());
  return runPowerShell;
}

export const runPowerShell = createPowerShellSession();
