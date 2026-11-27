import { pressCombo, VK } from '../lib/keys.js';
import { controlSession } from '../providers/media.js';

const MEDIA = {
  playpause: { code: VK.PLAY_PAUSE, text: 'Play / Pause' },
  next: { code: VK.NEXT, text: 'Próxima faixa' },
  prev: { code: VK.PREV, text: 'Faixa anterior' },
};

export default async function media({ key, sessionId } = {}) {
  if (!Object.hasOwn(MEDIA, key)) throw new Error('Controle de mídia inválido');
  if (sessionId === undefined) await pressCombo([MEDIA[key].code]);
  else await controlSession(sessionId, key);
  return MEDIA[key].text;
}
