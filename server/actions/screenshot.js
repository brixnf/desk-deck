import { pressCombo, VK } from '../lib/keys.js';

// Equivale a apertar Win + Shift + S: abre a seleção de área do Windows
// e copia o recorte para a área de transferência
export default async function screenshot() {
  await pressCombo([VK.WIN, VK.SHIFT, VK.S]);
  return 'Selecione a área no PC';
}