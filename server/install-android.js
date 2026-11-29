import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const adb = process.argv[2];
const apk = fileURLToPath(new URL('../android/DeskDeck.apk', import.meta.url));

try {
  console.log('Aguardando um Android conectado e autorizado pelo USB…');
  try {
    await run(adb, ['-d', 'wait-for-device'], { windowsHide: true, timeout: 35_000 });
  } catch (error) {
    if (error.killed) throw new Error('Tempo de espera encerrado. Desbloqueie o Android e aceite a depuração USB antes de tentar novamente.');
    throw error;
  }
  await run(adb, ['-d', 'install', '-r', apk], { windowsHide: true, timeout: 90_000 });
  console.log('Desk Deck instalado no Android.');
} catch (error) {
  console.error(error.stderr?.trim() || error.message);
  process.exitCode = 1;
}
