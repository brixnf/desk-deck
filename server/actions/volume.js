import { runPowerShell } from '../lib/powershell.js';
import { setMediaAudioLevel } from '../lib/audio-endpoint.js';
import { getMediaApp } from '../providers/media.js';

// Códigos das teclas de mídia do Windows (cada toque muda o volume em 2%)
const KEYS = { up: 175, down: 174, mute: 173 };

export default async function volume({ key, steps = 5 } = {}) {
  if (!Object.hasOwn(KEYS, key)) throw new Error('Tecla de volume inválida');

  const n = key === 'mute' ? 1 : Math.min(Math.max(parseInt(steps, 10) || 1, 1), 25);
  await runPowerShell(
    `$w = New-Object -ComObject WScript.Shell; 1..${n} | ForEach-Object { $w.SendKeys([char]${KEYS[key]}) }`
  );

  if (key === 'mute') return 'Mudo alternado';
  return key === 'up' ? `Volume +${n * 2}%` : `Volume -${n * 2}%`;
}

export async function adjustMediaVolume({ key, sessionId } = {}) {
  if (key !== 'up' && key !== 'down') throw new Error('Ajuste de volume inválido');
  const level = await setMediaAudioLevel(getMediaApp(sessionId), key === 'up' ? 5 : -5, true);
  return `Mídia: ${level}%`;
}

export function setMediaVolume({ level, sessionId } = {}) {
  return setMediaAudioLevel(getMediaApp(sessionId), level);
}
