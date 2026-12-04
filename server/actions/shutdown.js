import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export default async function shutdown({ confirmed } = {}) {
  if (confirmed !== true) throw new Error('Confirme o desligamento no painel.');
  await run('shutdown.exe', ['/s', '/t', '0'], { windowsHide: true });
  return 'Desligamento solicitado';
}
