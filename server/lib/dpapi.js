import { runPowerShell } from './powershell.js';

async function transform(method, bytes) {
  const value = bytes.toString('base64');
  const output = await runPowerShell(`
Add-Type -AssemblyName System.Security
$data = [Convert]::FromBase64String('${value}')
$result = [Security.Cryptography.ProtectedData]::${method}(
  $data, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Convert]::ToBase64String($result)
`);
  return Buffer.from(output.trim(), 'base64');
}

export const protect = (bytes) => transform('Protect', bytes);
export const unprotect = (bytes) => transform('Unprotect', bytes);
