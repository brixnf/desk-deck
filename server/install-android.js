import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const adb = process.argv[2];
const apk = fileURLToPath(new URL('../android/DeskDeck.apk', import.meta.url));

try {
  const { stdout } = await run(adb, ['-d', 'get-state'], { windowsHide: true, timeout: 22_000 });
  if (stdout.trim() !== 'device') throw new Error('Android indisponível.');
  await run(adb, ['-d', 'install', '-r', apk], { windowsHide: true, timeout: 90_000 });
  console.log('Desk Deck instalado no Android.');
} catch (error) {
  console.error(error.stderr?.trim() || error.message);
  process.exitCode = 1;
}
