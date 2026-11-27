import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { config } from '../data.js';

const run = promisify(execFile);
let pending = Promise.resolve();

async function findSoundpad() {
  const override = (process.env.SOUNDPAD_PATH ?? config.soundpadPath).trim();
  const programDirs = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  const candidates = override ? [override] : programDirs.flatMap((dir) => [
    path.join(dir, 'Soundpad', 'Soundpad.exe'),
    path.join(dir, 'Steam', 'steamapps', 'common', 'Soundpad', 'Soundpad.exe'),
  ]);
  for (const file of new Set(candidates)) {
    if (await stat(file).then((info) => info.isFile(), () => false)) return file;
  }
  throw new Error('Soundpad não encontrado neste PC.');
}

function send(command, message) {
  const request = pending.then(async () => {
    const executable = await findSoundpad();
    try {
      await run(executable, ['-rc', command], { windowsHide: true, timeout: 8000 });
    } catch {
      throw new Error('O Soundpad não respondeu. Abra o programa e tente novamente.');
    }
    return message;
  });
  pending = request.catch(() => {});
  return request;
}

export const playFirstSound = () => send('DoPlaySound(1,true,true)', 'Efeito 1 solicitado');
export const stopSound = () => send('DoStopSound()', 'Parada solicitada');
