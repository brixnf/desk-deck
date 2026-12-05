import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { APPS } from './apps.js';
import { dataDir } from './data.js';
import { runPowerShell } from './lib/powershell.js';

const cacheDirectory = path.join(dataDir, 'app-icons');
const pending = new Map();
const retryAfter = new Map();
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const maxIconBytes = 65536;
const fallback = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="12" width="48" height="39" rx="8" fill="#27272a" stroke="#a1a1aa" stroke-width="3"/><path d="M9 24h46" stroke="#a1a1aa" stroke-width="3"/><circle cx="18" cy="18" r="2" fill="#f59e0b"/><path d="M25 37h14m-7-7v14" stroke="#fafafa" stroke-width="3" stroke-linecap="round"/></svg>';

async function extractInstalledIcon(app) {
  if (process.platform !== 'win32' || !app.process) return;
  const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
  const encoded = await runPowerShell(`
    Add-Type -AssemblyName System.Drawing
    $name = ${quote(app.process)}
    $exe = Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object { $_.Path } | Where-Object { $_ } | Select-Object -First 1
    if (-not $exe -and $name -eq 'SystemSettings') { $exe = Join-Path $env:WINDIR 'ImmersiveControlPanel\\SystemSettings.exe' }
    if (-not $exe -and $name -eq 'Spotify') {
      $package = Get-AppxPackage -Name SpotifyAB.SpotifyMusic -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($package.InstallLocation) { $exe = Join-Path $package.InstallLocation 'Spotify.exe' }
      if (-not $exe) { $exe = Join-Path $env:APPDATA 'Spotify\\Spotify.exe' }
    }
    if (-not $exe -and $name -eq 'Discord') {
      $root = Join-Path $env:LOCALAPPDATA 'Discord'
      $exe = Get-ChildItem -LiteralPath $root -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        ForEach-Object { Join-Path $_.FullName 'Discord.exe' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    }
    if (-not $exe -or -not (Test-Path -LiteralPath $exe -PathType Leaf)) { return }
    $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($exe)
    if (-not $icon) { return }
    $bitmap = $icon.ToBitmap()
    $stream = New-Object System.IO.MemoryStream
    try {
      $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
      [Convert]::ToBase64String($stream.ToArray())
    } finally {
      $stream.Dispose()
      $bitmap.Dispose()
      $icon.Dispose()
    }
  `, 8000);
  const image = Buffer.from(encoded, 'base64');
  if (iconType(image) === 'image/png') return image;
}

function iconType(image) {
  if (!image || image.length > maxIconBytes || image.length < 22) return;
  if (image.length >= 33 && image.subarray(0, 8).equals(pngHeader) &&
      image.toString('ascii', 12, 16) === 'IHDR' &&
      [image.readUInt32BE(16), image.readUInt32BE(20)].every((n) => n > 0 && n <= 512)) return 'image/png';
  if (image.readUInt16LE(0) !== 0 || image.readUInt16LE(2) !== 1) return;
  const count = image.readUInt16LE(4);
  const directoryEnd = 6 + 16 * count;
  if (count < 1 || directoryEnd >= image.length) return;
  for (let entry = 6; entry < directoryEnd; entry += 16) {
    const size = image.readUInt32LE(entry + 8);
    const offset = image.readUInt32LE(entry + 12);
    if (!size || offset < directoryEnd || offset + size > image.length) return;
  }
  return 'image/x-icon';
}

async function downloadFavicon(app) {
  const resource = new URL('/favicon.ico', app.target);
  if (resource.protocol !== 'https:') return;
  const signal = AbortSignal.timeout(3000);
  const response = await fetch(resource, { redirect: 'manual', signal, headers: { Accept: 'image/png, image/x-icon, image/*;q=0.5' } });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxIconBytes) {
    await response.body?.cancel();
    return;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > maxIconBytes) return;
    chunks.push(chunk);
  }
  const image = Buffer.concat(chunks, length);
  if (iconType(image)) return image;
}

export async function readAppIcon(id) {
  if (!Object.hasOwn(APPS, id)) return;
  const app = APPS[id];
  const file = path.join(cacheDirectory, id + (app.type === 'url' ? '.favicon' : '.png'));
  const saved = await readFile(file).catch(() => undefined);
  const savedType = iconType(saved);
  if (savedType) return [savedType, saved];
  if (!pending.has(id) && Date.now() >= (retryAfter.get(id) ?? 0)) {
    pending.set(id, (async () => {
      const load = app.type === 'url' ? downloadFavicon : extractInstalledIcon;
      const image = await load(app).catch(() => undefined);
      if (image) {
        await mkdir(cacheDirectory, { recursive: true }).then(() => writeFile(file, image)).catch(() => {});
      } else {
        retryAfter.set(id, Date.now() + 300000);
      }
      return image;
    })().finally(() => pending.delete(id)));
  }
  const image = await pending.get(id);
  if (image) return [iconType(image), image];
  return ['image/svg+xml', fallback];
}
