import { pressCombo, keyCodes } from '../lib/keys.js';

// Aperta uma combinação de teclas, ex.: { keys: ['CTRL', 'SHIFT', 'M'] }
export default async function shortcut({ keys } = {}) {
  await pressCombo(keyCodes(keys));
  return `Enviado: ${keys.map((k) => String(k).toUpperCase()).join(' + ')}`;
}