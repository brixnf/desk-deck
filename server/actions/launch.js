import { APPS } from '../apps.js';
import { createPowerShellSession, runPowerShell } from '../lib/powershell.js';

// Coloca o texto entre aspas simples de forma segura para o PowerShell
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const runWindowAction = createPowerShellSession();

function openOnMonitor(target, processName, monitor, type) {
  return runWindowAction(`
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
