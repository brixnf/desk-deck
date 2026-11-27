import { runPowerShell } from './powershell.js';

// Tabela: nome da tecla -> código de tecla virtual do Windows
export const VK = {
  CTRL: 0x11, SHIFT: 0x10, ALT: 0x12, WIN: 0x5B,
  ENTER: 0x0D, ESC: 0x1B, TAB: 0x09, SPACE: 0x20, BACKSPACE: 0x08, DELETE: 0x2E,
  LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28,
  HOME: 0x24, END: 0x23, PAGEUP: 0x21, PAGEDOWN: 0x22, PRINTSCREEN: 0x2C,
  PLAY_PAUSE: 0xB3, NEXT: 0xB0, PREV: 0xB1, STOP: 0xB2,
};
for (let i = 0; i < 26; i++) VK[String.fromCharCode(65 + i)] = 0x41 + i; // A-Z
for (let i = 0; i < 10; i++) VK[String(i)] = 0x30 + i;                   // 0-9
for (let i = 1; i <= 12; i++) VK[`F${i}`] = 0x6F + i;                    // F1-F12

// Teclas "estendidas" (setas, Home, End...) precisam de um sinalizador extra
const EXTENDED = new Set([0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2C, 0x2E]);

// Converte nomes (["CTRL", "SHIFT", "M"]) em códigos, recusando teclas desconhecidas
export function keyCodes(names) {
  if (!Array.isArray(names) || names.length < 1 || names.length > 5) {
    throw new Error('Atalho inválido');
  }
  return names.map((n) => {
    const name = String(n).toUpperCase();
    if (!Object.hasOwn(VK, name)) throw new Error(`Tecla desconhecida: ${n}`);
    return VK[name];
  });
}

// Define a função do Windows que aperta teclas (só uma vez por sessão do PowerShell)
const DEFINE = `
if (-not ('Win32.Keys' -as [type])) {
  Add-Type -Name Keys -Namespace Win32 -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
[DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
[DllImport("user32.dll")] private static extern IntPtr GetKeyboardLayout(uint thread);
[DllImport("user32.dll", ExactSpelling = true)] private static extern uint MapVirtualKeyExW(uint code, uint mode, IntPtr layout);

public static uint ForegroundVirtualKey(uint scan) {
    uint foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
    return MapVirtualKeyExW(scan, 3, GetKeyboardLayout(foregroundThread));
}
'@
}
`;

// Chamada ao iniciar o servidor, para o primeiro toque já sair rápido
export const warmUp = () => runPowerShell(DEFINE);

// O Discord usa Ctrl e a tecla física à esquerda do 1 no atalho padrão do overlay.
export async function openDiscordSoundboard() {
  await runPowerShell(`${DEFINE}
$scan = 0x29
$key = [Win32.Keys]::ForegroundVirtualKey($scan)
if ($key -eq 0 -or $key -gt 255) { throw 'Não foi possível identificar a tecla do soundboard.' }
[Win32.Keys]::keybd_event(0x11, 0x1D, 0, [UIntPtr]::Zero)
try {
  [Win32.Keys]::keybd_event($key, $scan, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 20
} finally {
  [Win32.Keys]::keybd_event($key, $scan, 2, [UIntPtr]::Zero)
  [Win32.Keys]::keybd_event(0x11, 0x1D, 2, [UIntPtr]::Zero)
}
`);
  return 'Atalho enviado ao Windows';
}

// Aperta as teclas juntas, na ordem, e solta na ordem inversa
export function pressCombo(codes) {
  if (!codes.every((c) => Number.isInteger(c) && c > 0 && c < 256)) {
    throw new Error('Código de tecla inválido');
  }
  const ext = codes.map((c) => (EXTENDED.has(c) ? 1 : 0));
  return runPowerShell(`${DEFINE}
$codes = @(${codes.join(',')})
$ext = @(${ext.join(',')})
for ($i = 0; $i -lt $codes.Count; $i++) {
  [Win32.Keys]::keybd_event($codes[$i], 0, $ext[$i], [UIntPtr]::Zero)
}
Start-Sleep -Milliseconds 20
for ($i = $codes.Count - 1; $i -ge 0; $i--) {
  [Win32.Keys]::keybd_event($codes[$i], 0, ($ext[$i] -bor 2), [UIntPtr]::Zero)
}
`);
}
