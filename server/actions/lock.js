import { runPowerShell } from '../lib/powershell.js';

const DEFINE = `
if (-not ('DeskDeck.Workstation' -as [type])) {
  Add-Type -Name Workstation -Namespace DeskDeck -MemberDefinition @'
[DllImport("user32.dll", ExactSpelling = true)]
[return: MarshalAs(UnmanagedType.Bool)]
public static extern bool LockWorkStation();
'@
}
`;

export default async function lock() {
  await runPowerShell(`${DEFINE}
if (-not [DeskDeck.Workstation]::LockWorkStation()) {
  throw 'Não foi possível bloquear a sessão do Windows.'
}
`);
  return 'Bloqueio solicitado';
}
