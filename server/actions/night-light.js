import { runPowerShell } from '../lib/powershell.js';

const STATE_KEY = String.raw`HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate`;
const OPEN_STATE = `$key = '${STATE_KEY}'
$data = (Get-ItemProperty -LiteralPath $key -Name Data -ErrorAction SilentlyContinue).Data
if ($data -isnot [byte[]]) { throw 'Luz noturna indisponível neste Windows' }`;
const HEADER = Buffer.from('43420100', 'hex');
const ENVELOPE = Buffer.from('434201000a0201002a06', 'hex');
const PAYLOAD_TAG = Buffer.from('2a2b0e', 'hex');
const ON = Buffer.from('1000', 'hex');
const CAUSE = Buffer.from('d00a', 'hex');
const CHANGED_AT = Buffer.from('c614', 'hex');
const USABLE = Buffer.from('c21e', 'hex');
const UNSUPPORTED = 'Formato da Luz noturna indisponível nesta versão do Windows';
const WINDOWS_EPOCH = 116444736000000000n;

function matches(bytes, offset, prefix) {
  return bytes.subarray(offset, offset + prefix.length).equals(prefix);
}

function readUnsigned(bytes, offset) {
  let value = 0n;
  for (let i = 0; i < 10 && offset + i < bytes.length; i++) {
    const byte = bytes[offset + i];
    value |= BigInt(byte & 0x7f) << BigInt(7 * i);
    if (!(byte & 0x80)) return { value, end: offset + i + 1 };
  }
  throw new Error(UNSUPPORTED);
}

function encodeUnsigned(value) {
  const bytes = [];
  while (value >= 128n) {
    bytes.push(Number(value & 0x7fn) | 0x80);
    value >>= 7n;
  }
  bytes.push(Number(value));
  return Buffer.from(bytes);
}

// CloudStore usa Bond CompactBinary v1. Só alteramos um formato de estado reconhecido.
function parseState(data) {
  if (!matches(data, 0, ENVELOPE)) throw new Error(UNSUPPORTED);
  const modified = readUnsigned(data, ENVELOPE.length);
  if (!matches(data, modified.end, PAYLOAD_TAG)) throw new Error(UNSUPPORTED);
  const length = readUnsigned(data, modified.end + PAYLOAD_TAG.length);
  const end = length.end + Number(length.value);
  if (end !== data.length - 3 || !data.subarray(end).equals(Buffer.alloc(3))) throw new Error(UNSUPPORTED);
  const payload = data.subarray(length.end, end);
  if (!matches(payload, 0, HEADER)) throw new Error(UNSUPPORTED);
  let offset = HEADER.length;
  const enabled = matches(payload, offset, ON);
  if (enabled) offset += ON.length;
  if (matches(payload, offset, CAUSE)) {
    const cause = readUnsigned(payload, offset + CAUSE.length);
    if (cause.value !== 0n && cause.value !== 2n) throw new Error(UNSUPPORTED);
    offset = cause.end;
  }
  if (matches(payload, offset, CHANGED_AT)) offset = readUnsigned(payload, offset + CHANGED_AT.length).end;
  const usable = matches(payload, offset, USABLE) ? payload[offset + USABLE.length] : undefined;
  if (usable !== undefined) {
    if (usable !== 1) throw new Error('Luz noturna indisponível neste dispositivo');
    offset += USABLE.length + 1;
  }
  if (offset !== payload.length - 1 || payload[offset] !== 0) throw new Error(UNSUPPORTED);
  return { enabled, modified: modified.value, explicitUsable: usable === 1 };
}

function encodeState({ enabled, modified, explicitUsable }) {
  const now = BigInt(Date.now());
  const seconds = now / 1000n;
  const payload = Buffer.concat([
    HEADER,
    enabled ? ON : Buffer.alloc(0),
    CAUSE,
    Buffer.from([2]),
    CHANGED_AT,
    encodeUnsigned(WINDOWS_EPOCH + now * 10000n),
    explicitUsable ? Buffer.concat([USABLE, Buffer.from([1])]) : Buffer.alloc(0),
    Buffer.from([0]),
  ]);
  return Buffer.concat([
    ENVELOPE, encodeUnsigned(seconds > modified + 2n ? seconds : modified + 2n),
    PAYLOAD_TAG, encodeUnsigned(BigInt(payload.length)), payload, Buffer.alloc(3),
  ]);
}

function readStateBytes() {
  return runPowerShell(`${OPEN_STATE}\n[Convert]::ToBase64String($data)`);
}

export async function readNightLight() {
  try {
    const state = parseState(Buffer.from(await readStateBytes(), 'base64'));
    return { enabled: state.enabled };
  } catch {
    return { enabled: null };
  }
}

export default async function toggleNightLight() {
  const previous = await readStateBytes();
  const state = parseState(Buffer.from(previous, 'base64'));
  const enabled = !state.enabled;
  const next = encodeState({ ...state, enabled }).toString('base64');
  const written = await runPowerShell(`${OPEN_STATE}
if ([Convert]::ToBase64String($data) -cne '${previous}') {
  throw 'O estado da Luz noturna mudou. Toque novamente.'
}
Set-ItemProperty -LiteralPath $key -Name Data -Value ([Convert]::FromBase64String('${next}'))
Start-Sleep -Milliseconds 250
[Convert]::ToBase64String((Get-ItemProperty -LiteralPath $key -Name Data).Data)`);
  if (parseState(Buffer.from(written, 'base64')).enabled !== enabled) {
    throw new Error('O Windows não confirmou o estado da Luz noturna');
  }
  return enabled ? 'Luz noturna ativada' : 'Luz noturna desativada';
}
