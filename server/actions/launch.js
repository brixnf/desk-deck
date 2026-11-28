import { APPS } from '../apps.js';
import { createPowerShellSession, runPowerShell } from '../lib/powershell.js';

// Coloca o texto entre aspas simples de forma segura para o PowerShell
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const runWindowAction = createPowerShellSession();

const windowTypes = `
    Add-Type -AssemblyName System.Windows.Forms
    if (-not ('DeskDeckAppWindow' -as [type])) {
      Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class DeskDeckAppWindow {
  [StructLayout(LayoutKind.Sequential)]
  public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
  private delegate bool WindowCallback(IntPtr window, IntPtr param);
  [DllImport("user32.dll")] private static extern bool EnumWindows(WindowCallback callback, IntPtr param);
  [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr window, WindowCallback callback, IntPtr param);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);
  [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr window, uint command);
  [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);

  public class OpenWindow {
    public string Id { get; set; }
    public string Title { get; set; }
    public IntPtr Handle { get; set; }
  }

  public static OpenWindow[] ListOpenWindows() {
    var windows = new List<OpenWindow>();
    EnumWindows((window, unused) => {
      if (!IsWindowVisible(window) || GetWindow(window, 4) != IntPtr.Zero) return true;
      int cloaked;
      if (DwmGetWindowAttribute(window, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
      var title = new StringBuilder(256);
      if (GetWindowText(window, title, title.Capacity) == 0 || title.ToString() == "Program Manager") return true;
      int processId;
      GetWindowThreadProcessId(window, out processId);
      windows.Add(new OpenWindow { Id = window.ToInt64() + ":" + processId, Title = title.ToString(), Handle = window });
      return true;
    }, IntPtr.Zero);
    return windows.ToArray();
  }

  public static IntPtr[] FindWindows(int[] processIds, string windowClass, bool checkChildren) {
    var matches = new List<IntPtr>();
    var owners = new HashSet<int>(processIds);
    EnumWindows((window, ignored) => {
      if (!IsWindowVisible(window)) return true;
      if (windowClass.Length > 0) {
        var name = new StringBuilder(256);
        GetClassName(window, name, name.Capacity);
        if (name.ToString() != windowClass) return true;
      }
      int id;
      GetWindowThreadProcessId(window, out id);
      if (owners.Contains(id)) matches.Add(window);
      else if (checkChildren) EnumChildWindows(window, (child, unused) => {
        int childId;
        GetWindowThreadProcessId(child, out childId);
        if (!owners.Contains(childId)) return true;
        matches.Add(window);
        return false;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return matches.ToArray();
  }
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after,
    int x, int y, int width, int height, uint flags);
}
'@
    }
  `;

function openOnMonitor(target, processName, monitor, type) {
  return runWindowAction(`
    ${windowTypes}
    $primary = ${monitor === 'primary' ? '$true' : '$false'}
    $screen = [Windows.Forms.Screen]::AllScreens | Where-Object { $_.Primary -eq $primary } | Select-Object -First 1
    if (-not $screen) {
      Start-Process ${q(target)} -WindowStyle Normal
      'fallback'
      return
    }

    $processName = ${q(processName ?? '')}
    $type = ${q(type)}
    $windowClass = ''
    $previousWindows = @()
    if ($type -eq 'url') {
      $choice = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice' -ErrorAction SilentlyContinue
      $browserCommand = $null
      if ($choice.ProgId) {
        $commandKey = Get-Item "Registry::HKEY_CLASSES_ROOT\\$($choice.ProgId)\\shell\\open\\command" -ErrorAction SilentlyContinue
        if ($commandKey) { $browserCommand = $commandKey.GetValue('') }
      }
      if ($browserCommand -match '^\\s*"([^"]+\\.exe)"' -or $browserCommand -match '^\\s*(.+?\\.exe)(?:\\s|$)') {
        $browserPath = [Environment]::ExpandEnvironmentVariables($Matches[1])
        $processName = [IO.Path]::GetFileNameWithoutExtension($browserPath)
      }
      if ($processName -notin @('chrome', 'msedge', 'firefox', 'brave', 'vivaldi') -or -not (Test-Path -LiteralPath $browserPath -PathType Leaf)) {
        Start-Process ${q(target)}
        'browser-fallback'
        return
      }
      $windowClass = if ($processName -eq 'firefox') { 'MozillaWindowClass' } else { 'Chrome_WidgetWin_1' }
      $browserOwners = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
      $previousWindows = [DeskDeckAppWindow]::FindWindows($browserOwners, $windowClass, $false)
    }

    function FindAppWindow {
      $processes = @(Get-Process -Name $processName -ErrorAction SilentlyContinue)
      if ($type -eq 'app') {
        return $processes | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } |
          Select-Object -First 1 -ExpandProperty MainWindowHandle
      }
      $owners = @($processes | Select-Object -ExpandProperty Id)
      $candidates = @([DeskDeckAppWindow]::FindWindows($owners, $windowClass, $type -eq 'settings') |
        Where-Object { $_ -notin $previousWindows })
      if ($type -eq 'url' -and $candidates.Count -gt 1) {
        throw 'O navegador abriu varias janelas. Nao foi possivel identificar qual mover.'
      }
      $candidates | Select-Object -First 1
    }
    $window = $null
    if ($type -ne 'url') { $window = FindAppWindow }
    if (-not $window) {
      if ($type -eq 'url') {
        Start-Process -FilePath $browserPath -ArgumentList '--new-window', ${q('"' + target + '"')}
      } else {
        Start-Process ${q(target)} -WindowStyle Normal
      }
      $deadline = [DateTime]::UtcNow.AddSeconds(8)
      do {
        Start-Sleep -Milliseconds 150
        $window = FindAppWindow
      } until ($window -or [DateTime]::UtcNow -ge $deadline)
    }
    if (-not $window) { throw 'A janela do aplicativo nao foi localizada.' }

    if ([DeskDeckAppWindow]::IsIconic($window)) {
      [void][DeskDeckAppWindow]::ShowWindow($window, 4)
    }
    $source = [Windows.Forms.Screen]::FromHandle($window)
    if ($source.DeviceName -eq $screen.DeviceName) { 'placed'; return }
    $rect = New-Object DeskDeckAppWindow+Rect
    if (-not [DeskDeckAppWindow]::GetWindowRect($window, [ref]$rect)) {
      throw 'Nao foi possivel ler a posicao da janela.'
    }
    $area = $screen.WorkingArea
    if ([DeskDeckAppWindow]::IsZoomed($window)) {
      $x = $area.Left; $y = $area.Top; $width = $area.Width; $height = $area.Height
    } else {
      $width = [Math]::Min($rect.Right - $rect.Left, $area.Width)
      $height = [Math]::Min($rect.Bottom - $rect.Top, $area.Height)
      $x = [Math]::Max($area.Left, [Math]::Min($area.Right - $width, $area.Left + $rect.Left - $source.WorkingArea.Left))
      $y = [Math]::Max($area.Top, [Math]::Min($area.Bottom - $height, $area.Top + $rect.Top - $source.WorkingArea.Top))
    }
    # SWP_NOACTIVATE | SWP_NOZORDER
    if (-not [DeskDeckAppWindow]::SetWindowPos($window, [IntPtr]::Zero, $x, $y, $width, $height, 0x14)) {
      throw 'Nao foi possivel mover a janela.'
    }
    if ([Windows.Forms.Screen]::FromHandle($window).DeviceName -ne $screen.DeviceName) {
      throw 'A janela nao permaneceu no monitor escolhido.'
    }
    'placed'
  `);
}

export async function listSplitWindows() {
  const result = await runWindowAction(`
    ${windowTypes}
    $monitors = @(foreach ($screen in [Windows.Forms.Screen]::AllScreens) {
      @{ id = $screen.DeviceName; primary = $screen.Primary; width = $screen.Bounds.Width; height = $screen.Bounds.Height }
    })
    $windows = @([DeskDeckAppWindow]::ListOpenWindows() | ForEach-Object { @{ id = $_.Id; title = $_.Title } })
    ConvertTo-Json @{ monitors = $monitors; windows = $windows } -Depth 4 -Compress
  `);
  return JSON.parse(result);
}

export async function splitWindows({ first, second, monitor, direction, percent } = {}) {
  if (first === second || ![first, second].every(id => typeof id === 'string' && /^-?\d{1,20}:\d{1,10}$/.test(id)) ||
      typeof monitor !== 'string' || monitor.length > 64 || !['side-by-side', 'stacked'].includes(direction) ||
      ![50, 60].includes(percent)) throw new Error('Escolha duas janelas diferentes e uma divisão válida.');

  const result = await runWindowAction(`
    ${windowTypes}
    $screen = [Windows.Forms.Screen]::AllScreens | Where-Object { $_.DeviceName -eq ${q(monitor)} } | Select-Object -First 1
    if (-not $screen) { throw 'O monitor escolhido não está disponível.' }
    $area = $screen.WorkingArea
    $open = @{}
    foreach ($window in [DeskDeckAppWindow]::ListOpenWindows()) { $open[$window.Id] = $window.Handle }
    $windows = @($open[${q(first)}], $open[${q(second)}])
    if ($null -in $windows) { throw 'Uma das janelas foi fechada. Atualize a lista e escolha novamente.' }
    $stacked = ${direction === 'stacked' ? '$true' : '$false'}
    $available = if ($stacked) { $area.Height } else { $area.Width }
    $preferred = [int][Math]::Floor($available * ${percent} / 100)

    function ReadRect($window) {
      $rect = New-Object DeskDeckAppWindow+Rect
      if (-not [DeskDeckAppWindow]::GetWindowRect($window, [ref]$rect)) {
        throw 'Não foi possível conferir a posição da janela.'
      }
      $rect
    }

    function MoveWindow($window, $x, $y, $width, $height) {
      if (-not [DeskDeckAppWindow]::SetWindowPos($window, [IntPtr]::Zero, $x, $y, $width, $height, 0x14)) {
        throw 'Não foi possível encaixar a janela.'
      }
    }

    function Place($window, $offset, $size) {
      if ($stacked) {
        MoveWindow $window $area.Left ($area.Top + $offset) $area.Width $size
      } else {
        MoveWindow $window ($area.Left + $offset) $area.Top $size $area.Height
      }
    }

    $original = @(foreach ($window in $windows) {
      @{
        Rect = ReadRect $window
        Minimized = [DeskDeckAppWindow]::IsIconic($window)
        Maximized = [DeskDeckAppWindow]::IsZoomed($window)
      }
    })
    try {
      for ($i = 0; $i -lt $windows.Count; $i++) {
        if ($original[$i].Minimized -or $original[$i].Maximized) {
          [void][DeskDeckAppWindow]::ShowWindow($windows[$i], 9)
          $original[$i].Rect = ReadRect $windows[$i]
        }
        Place $windows[$i] 0 1
      }
      Start-Sleep -Milliseconds 250
      $sizes = @(foreach ($window in $windows) {
        $rect = ReadRect $window
        $width = $rect.Right - $rect.Left
        $height = $rect.Bottom - $rect.Top
        if ($width -gt $area.Width -or $height -gt $area.Height) {
          throw 'Uma das janelas é maior que a área útil do monitor.'
        }
        if ($stacked) { $height } else { $width }
      })
      if ($sizes[0] + $sizes[1] -gt $available) {
        $dimension = if ($stacked) { 'altura' } else { 'largura' }
        throw "As janelas precisam de $($sizes[0] + $sizes[1]) px de $dimension juntas. O monitor tem $available px disponíveis."
      }
      $cut = [Math]::Max($sizes[0], [Math]::Min($preferred, $available - $sizes[1]))
      Place $windows[0] 0 $cut
      Place $windows[1] $cut ($available - $cut)
      Start-Sleep -Milliseconds 250
      $a = ReadRect $windows[0]
      $b = ReadRect $windows[1]
      $overlap = if ($stacked) { $a.Bottom -gt $b.Top } else { $a.Right -gt $b.Left }
      $outside = @($a, $b) | Where-Object {
        $_.Left -lt $area.Left -or $_.Top -lt $area.Top -or $_.Right -gt $area.Right -or $_.Bottom -gt $area.Bottom
      }
      if ($overlap -or $outside) { throw 'As janelas não couberam na divisão escolhida.' }
      if ($cut -ne $preferred) { 'adjusted' } else { 'placed' }
    } catch {
      $failure = $_
      for ($i = 0; $i -lt $windows.Count; $i++) {
        $saved = $original[$i]
        $rect = $saved.Rect
        try {
          MoveWindow $windows[$i] $rect.Left $rect.Top ($rect.Right - $rect.Left) ($rect.Bottom - $rect.Top)
          if ($saved.Minimized) { [void][DeskDeckAppWindow]::ShowWindow($windows[$i], 7) }
          if ($saved.Maximized) { [void][DeskDeckAppWindow]::ShowWindow($windows[$i], 3) }
        } catch {}
      }
      throw $failure
    }
  `);
  return result === 'adjusted' ? 'Janelas organizadas com proporção ajustada' : 'Janelas organizadas';
}

export default async function launch({ app, monitor } = {}) {
  if (!Object.hasOwn(APPS, app)) throw new Error('App não permitido');
  const { name, type, target, process } = APPS[app];

  if (type === 'url' && !/^https?:\/\//i.test(target)) throw new Error('Endereço inválido');
  const appPath = type === 'app' ? 'shell:AppsFolder\\' + target : target;
  if (monitor === 'primary' || monitor === 'secondary') {
    const result = await openOnMonitor(appPath, process, monitor, type);
    if (result === 'fallback') return `Monitor indisponível. Abrindo ${name} pelo Windows.`;
    if (result === 'browser-fallback') return `Abrindo ${name}. O navegador padrão não oferece seleção de monitor no DeskDeck.`;
    return `${name} no monitor escolhido`;
  }
  await runPowerShell(`Start-Process ${q(appPath)}${type === 'app' ? ' -WindowStyle Normal' : ''}`);
  return `Abrindo ${name}`;
}
