import { createPowerShellSession } from '../lib/powershell.js';
import { mediaAudioProcess, readMediaAudioLevels } from '../lib/audio-endpoint.js';

const mediaShell = createPowerShellSession();
const artworkShell = createPowerShellSession();

// Prepara o PowerShell para falar com as sessões de mídia do Windows (roda uma vez por sessão)
const DEFINE = `
if (-not $global:__mediaReady) {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
  $opName = 'IAsyncOperation' + [char]96 + '1'
  $global:__asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq $opName
  })[0]
  function global:MediaAwait($op, $type) {
    $task = $global:__asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $task.Wait(5000)) { throw 'Tempo esgotado ao falar com o Windows' }
    $task.Result
  }
  $global:__mgr = MediaAwait ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $global:__mediaIds = @{}
  $global:__mediaSessions = @{}
  $global:__nextMediaId = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() * 1024L
  function global:MediaIdentity($session) {
    $ptr = [Runtime.InteropServices.Marshal]::GetIUnknownForObject($session)
    try { return $ptr.ToInt64().ToString() }
    finally { $null = [Runtime.InteropServices.Marshal]::Release($ptr) }
  }
  $global:__mediaReady = $true
}
`;

// Lê o que está tocando (sem a capa)
const READ_INFO = `
$current = $global:__mgr.GetCurrentSession()
$currentIdentity = if ($current) { MediaIdentity $current }
$ids = @{}
$sessions = @{}
$result = @(
  foreach ($s in $global:__mgr.GetSessions()) {
    try {
      $identity = MediaIdentity $s
      $id = $global:__mediaIds[$identity]
      if (-not $id) { $id = ++$global:__nextMediaId }
      $p = MediaAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $t = $s.GetTimelineProperties()
      $ids[$identity] = $id
      $sessions[[long]$id] = $s
      @{
        sessionId = $id
        status = $s.GetPlaybackInfo().PlaybackStatus.ToString()
        title = [string]$p.Title
        artist = [string]$p.Artist
        album = [string]$p.AlbumTitle
        app = [string]$s.SourceAppUserModelId
        position = [int][math]::Round($t.Position.TotalSeconds)
        duration = [int][math]::Round(($t.EndTime - $t.StartTime).TotalSeconds)
        hasArt = [bool]$p.Thumbnail
      }
    } catch {
      # Uma sessão pode fechar enquanto o Windows lê seus dados.
    }
  }
)
$global:__mediaIds = $ids
$global:__mediaSessions = $sessions
$currentId = if ($currentIdentity) { $ids[$currentIdentity] }
@{ currentId = $currentId; sessions = $result } | ConvertTo-Json -Compress -Depth 4
`;

// Adapta o stream WinRT para IStream usando a API nativa do Windows.
const READ_ART = `
$expected = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($expectedTrack)) | ConvertFrom-Json
$thumbnail = $null
foreach ($s in $global:__mgr.GetSessions()) {
  if ([string]$s.SourceAppUserModelId -cne $expected.app) { continue }
  try {
    $p = MediaAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    if ([string]$p.Title -ceq $expected.title -and [string]$p.Artist -ceq $expected.artist -and
        [string]$p.AlbumTitle -ceq $expected.album -and $p.Thumbnail) {
      $thumbnail = $p.Thumbnail
      break
    }
  } catch {}
}
if (-not $thumbnail) { return }

if (-not ('DeskDeck.MediaThumbnail' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace DeskDeck {
    public static class MediaThumbnail {
        [DllImport("shcore.dll", ExactSpelling = true)]
        private static extern int CreateStreamOverRandomAccessStream(
            [MarshalAs(UnmanagedType.IUnknown)] object stream, ref Guid iid,
            [MarshalAs(UnmanagedType.Interface)] out IStream result);

        public static string Read(object stream) {
            IStream source = null;
            IntPtr bytesRead = IntPtr.Zero;
            try {
                Guid iid = typeof(IStream).GUID;
                Marshal.ThrowExceptionForHR(CreateStreamOverRandomAccessStream(stream, ref iid, out source));
                bytesRead = Marshal.AllocHGlobal(sizeof(int));
                var buffer = new byte[16384];
                using (var destination = new MemoryStream()) {
                    while (true) {
                        source.Read(buffer, buffer.Length, bytesRead);
                        int count = Marshal.ReadInt32(bytesRead);
                        if (count == 0) break;
                        destination.Write(buffer, 0, count);
                    }
                    return Convert.ToBase64String(destination.ToArray());
                }
            } finally {
                Marshal.FreeHGlobal(bytesRead);
                if (source != null) Marshal.ReleaseComObject(source);
                if (Marshal.IsComObject(stream)) Marshal.ReleaseComObject(stream);
            }
        }
    }
}
'@
}

$stream = MediaAwait ($thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
[DeskDeck.MediaThumbnail]::Read($stream)
`;

const readInfo = async () => JSON.parse(await mediaShell(`${DEFINE}\n${READ_INFO}`));
const readArt = ({ title, artist, album, app }) => {
  const track = Buffer.from(JSON.stringify({ title, artist, album, app })).toString('base64');
  return artworkShell(`${DEFINE}\n$expectedTrack = '${track}'\n${READ_ART}`);
};

let nextArtVersion = Date.now();
let artwork = new Map();
let busy = false;
let last = { status: 'none', sessions: [] };

export function getMediaApp(sessionId) {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return undefined;
  return last.sessions.find((session) => session.sessionId === sessionId)?.app;
}
let lastWarn = '';

// Mostra cada mensagem de erro só uma vez, para não encher a janela do servidor
function warnOnce(msg) {
  if (msg !== lastWarn) { lastWarn = msg; console.warn('[media]', msg); }
}

export async function getArt(version) {
  const entry = [...artwork.values()].find(({ id }) => id === Number(version ?? last.artVersion));
  if (!entry) return null;
  if (entry.buffer) return entry.buffer;
  if (entry.pending) return entry.pending;
  if (Date.now() < entry.retryAt) return null;
  entry.retryAt = Date.now() + 4000;
  entry.pending = readArt(entry.info).then((b64) => {
    if (b64) entry.buffer = Buffer.from(b64, 'base64');
    return entry.buffer ?? null;
  }).catch((error) => {
    warnOnce(`capa: ${error.message}`);
    return null;
  }).finally(() => { entry.pending = null; });
  return entry.pending;
}

const commands = {
  playpause: 'TryTogglePlayPauseAsync', next: 'TrySkipNextAsync', prev: 'TrySkipPreviousAsync',
};

export async function controlSession(sessionId, key) {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || !Object.hasOwn(commands, key)) {
    throw new Error('Sessão de mídia inválida.');
  }
  const result = await mediaShell(`${DEFINE}
$s = $global:__mediaSessions[[long]${sessionId}]
if (-not $s) { throw 'Esta sessão de mídia foi encerrada.' }
MediaAwait ($s.${commands[key]}()) ([bool])
`);
  if (result !== 'True') throw new Error('Esta sessão não aceitou o comando.');
}

export default {
  id: 'media',
  intervalMs: 2000,
  async collect() {
    if (busy) return last; // se a leitura anterior ainda não terminou, não empilha outra
    busy = true;
    try {
      const { currentId, sessions } = await readInfo();
      const levels = await readMediaAudioLevels(sessions.map(({ app }) => app)).catch(() => ({}));
      const sampledAt = Date.now();
      const activeArtwork = new Map();
      const data = sessions.map((info) => {
        info = { ...info, volumeLevel: levels[mediaAudioProcess(info.app)] ?? null };
        if (!info.hasArt) return { ...info, sampledAt };
        const key = JSON.stringify([info.title, info.artist, info.album, info.app]);
        const entry = activeArtwork.get(key) ?? artwork.get(key) ?? { id: ++nextArtVersion, info, retryAt: 0 };
        activeArtwork.set(key, entry);
        return { ...info, sampledAt, artVersion: entry.id };
      });
      artwork = activeArtwork;
      const current = data.find(({ sessionId }) => sessionId === currentId) ??
        data.find(({ status }) => status === 'Playing') ?? data[0];
      last = { ...(current ?? { status: 'none' }), sessions: data };
      return last;
    } catch (e) {
      warnOnce(e.message);
      return last; // erro passageiro: mantém o último estado em vez de piscar "Nada tocando"
    } finally {
      busy = false;
    }
  },
};
