import { stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { layoutStore } from '../layout.js';
import { CATALOG } from '../../public/js/layout.js';
import { runPowerShell } from '../lib/powershell.js';
import launch from './launch.js';
import shortcut from './shortcut.js';

const run = promisify(execFile);

export default async function customShortcut({ pageId, index } = {}) {
  const { pages } = await layoutStore.read();
  const page = pages.find(entry => entry.id === pageId);
  const item = Number.isInteger(index) ? page?.widgets[index] : null;
  const custom = item?.custom;
  if (!custom || CATALOG.get(item.key)?.widget.action !== 'custom-shortcut') throw new Error('Configure e salve o atalho no editor.');
  const { kind, target, label } = custom;
  if (kind === 'app') return launch({ app: target });
  if (kind === 'keys') return shortcut({ keys: target.split('+').map(key => key.trim()) });
  if (kind === 'site') {
    await runPowerShell(`Start-Process '${target.replace(/'/g, "''")}'`);
  } else {
    if (!(await stat(target).catch(() => null))?.isDirectory()) throw new Error('Pasta não encontrada.');
    await run('explorer.exe', [target], { windowsHide: true }).catch(error => {
      if (error.code !== 1) throw error;
    });
  }
  return `Abrindo ${label}`;
}
