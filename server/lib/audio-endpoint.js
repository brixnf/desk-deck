import { runPowerShell } from './powershell.js';

const DEFINE = `
if (-not ('DeskDeck.AudioEndpoint' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace DeskDeck {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class DeviceEnumerator {}

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceEnumerator {
        void EnumAudioEndpoints(int flow, int state, out IAudioDeviceCollection devices);
        void GetDefaultAudioEndpoint(int flow, int role, out IAudioDevice device);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioDeviceCollection {
        void GetCount(out uint count);
        void Item(uint index, out IAudioDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioDevice {
        void Activate(ref Guid id, int context, IntPtr activationParams,
            [MarshalAs(UnmanagedType.IUnknown)] out object endpoint);
        void OpenPropertyStore(int access, out IAudioProperties properties);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey {
        public Guid Format;
        public int Id;
    }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    struct PropertyValue {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Pointer;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioProperties {
        void GetCount();
        void GetAt();
        void GetValue(ref PropertyKey key, out PropertyValue value);
    }

    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    class PolicyConfigClient {}

    [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig {
        void GetMixFormat();
        void GetDeviceFormat();
        void ResetDeviceFormat();
        void SetDeviceFormat();
        void GetProcessingPeriod();
        void SetProcessingPeriod();
        void GetShareMode();
        void SetShareMode();
        void GetPropertyValue();
        void SetPropertyValue();
        void SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
    }

    public class OutputDevice {
        public string id { get; set; }
        public string name { get; set; }
        public bool active { get; set; }
    }

    public class OutputState {
        public bool muted { get; set; }
        public int level { get; set; }
    }

    // Os métodos anteriores são declarados na ordem da interface COM.
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IEndpointVolume {
        void RegisterControlChangeNotify();
        void UnregisterControlChangeNotify();
        void GetChannelCount();
        void SetMasterVolumeLevel();
        void SetMasterVolumeLevelScalar(float level, IntPtr eventContext);
        void GetMasterVolumeLevel();
        void GetMasterVolumeLevelScalar(out float level);
        void SetChannelVolumeLevel();
        void SetChannelVolumeLevelScalar();
        void GetChannelVolumeLevel();
        void GetChannelVolumeLevelScalar();
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool muted, IntPtr eventContext);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool muted);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 {
        void GetAudioSessionControl();
        void GetSimpleAudioVolume();
        void GetSessionEnumerator(out IAudioSessionEnumerator sessions);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator {
        void GetCount(out int count);
        void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object control);
    }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2 {
        void GetState(out int state);
        void GetDisplayName();
        void SetDisplayName();
        void GetIconPath();
        void SetIconPath();
        void GetGroupingParam();
        void SetGroupingParam();
        void RegisterAudioSessionNotification();
        void UnregisterAudioSessionNotification();
        void GetSessionIdentifier();
        void GetSessionInstanceIdentifier();
        void GetProcessId(out uint processId);
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume {
        void SetMasterVolume(float level, ref Guid eventContext);
        void GetMasterVolume(out float level);
    }

    public static class AudioEndpoint {
        private const int Render = 0;
        private const int Capture = 1;
        private const int ConsoleRole = 0;
        private const int Multimedia = 1;
        private const int Communications = 2;

        [DllImport("ole32.dll")]
        private static extern int PropVariantClear(ref PropertyValue value);

        private static string DefaultId(IDeviceEnumerator enumerator, int role) {
            IAudioDevice device = null;
            try {
                enumerator.GetDefaultAudioEndpoint(Render, role, out device);
                string id;
                device.GetId(out id);
                return id;
            } catch (COMException e) {
                if (e.ErrorCode != unchecked((int)0x80070490)) throw;
                return null;
            } finally {
                if (device != null) Marshal.ReleaseComObject(device);
            }
        }

        public static OutputDevice[] ListOutputs() {
            var enumerator = (IDeviceEnumerator)new DeviceEnumerator();
            IAudioDeviceCollection devices = null;
            try {
                var active = DefaultId(enumerator, Multimedia);
                enumerator.EnumAudioEndpoints(Render, 1, out devices);
                uint count;
                devices.GetCount(out count);
                var outputs = new List<OutputDevice>();
                for (uint i = 0; i < count; i++) {
                    IAudioDevice device = null;
                    IAudioProperties properties = null;
                    var value = new PropertyValue();
                    try {
                        devices.Item(i, out device);
                        string id;
                        device.GetId(out id);
                        device.OpenPropertyStore(0, out properties);
                        var key = new PropertyKey { Format = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Id = 14 };
                        properties.GetValue(ref key, out value);
                        string name = value.Type == 31 ? Marshal.PtrToStringUni(value.Pointer) : null;
                        outputs.Add(new OutputDevice { id = id, name = name ?? "Saída de áudio", active = id == active });
                    } finally {
                        PropVariantClear(ref value);
                        if (properties != null) Marshal.ReleaseComObject(properties);
                        if (device != null) Marshal.ReleaseComObject(device);
                    }
                }
                return outputs.ToArray();
            } finally {
                if (devices != null) Marshal.ReleaseComObject(devices);
                Marshal.ReleaseComObject(enumerator);
            }
        }

        public static string ToggleOutput(string first, string second) {
            var devices = ListOutputs();
            var a = Array.Find(devices, device => device.id == first);
            var b = Array.Find(devices, device => device.id == second);
            if (a == null || b == null) throw new InvalidOperationException("Conecte as duas saídas de áudio selecionadas");
            var target = a.active ? b : a;
            var enumerator = (IDeviceEnumerator)new DeviceEnumerator();
            IPolicyConfig policy = null;
            try {
                var previous = DefaultId(enumerator, ConsoleRole);
                policy = (IPolicyConfig)new PolicyConfigClient();
                policy.SetDefaultEndpoint(target.id, ConsoleRole);
                try {
                    policy.SetDefaultEndpoint(target.id, Multimedia);
                } catch {
                    if (previous != null) policy.SetDefaultEndpoint(previous, ConsoleRole);
                    throw;
                }
                if (DefaultId(enumerator, Multimedia) != target.id) {
                    throw new InvalidOperationException("O Windows não confirmou a troca de saída");
                }
                return target.name;
            } finally {
                if (policy != null) Marshal.ReleaseComObject(policy);
                Marshal.ReleaseComObject(enumerator);
            }
        }

        private static T WithEndpoint<T>(int flow, int role, Func<IEndpointVolume, T> use) {
            var enumerator = (IDeviceEnumerator)new DeviceEnumerator();
            IAudioDevice device = null;
            object endpoint = null;
            try {
                const int inProcess = 1;
                enumerator.GetDefaultAudioEndpoint(flow, role, out device);
                var id = typeof(IEndpointVolume).GUID;
                device.Activate(ref id, inProcess, IntPtr.Zero, out endpoint);
                return use((IEndpointVolume)endpoint);
            } finally {
                if (endpoint != null) Marshal.ReleaseComObject(endpoint);
                if (device != null) Marshal.ReleaseComObject(device);
                Marshal.ReleaseComObject(enumerator);
            }
        }

        private static int ReadLevel(IEndpointVolume volume) {
            float level;
            volume.GetMasterVolumeLevelScalar(out level);
            return (int)Math.Round(level * 100, MidpointRounding.AwayFromZero);
        }

        private static void VisitAppVolumes(string[] names, Action<string, ISimpleAudioVolume> visit) {
            var requested = new HashSet<string>(names, StringComparer.OrdinalIgnoreCase);
            var enumerator = (IDeviceEnumerator)new DeviceEnumerator();
            IAudioDeviceCollection devices = null;
            try {
                enumerator.EnumAudioEndpoints(Render, 1, out devices);
                uint count;
                devices.GetCount(out count);
                for (uint i = 0; i < count; i++) VisitDeviceVolumes(devices, i, requested, visit);
            } finally {
                if (devices != null) Marshal.ReleaseComObject(devices);
                Marshal.ReleaseComObject(enumerator);
            }
        }

        private static void VisitDeviceVolumes(IAudioDeviceCollection devices, uint index,
            HashSet<string> requested, Action<string, ISimpleAudioVolume> visit) {
            IAudioDevice device = null;
            object manager = null;
            IAudioSessionEnumerator sessions = null;
            try {
                devices.Item(index, out device);
                var id = typeof(IAudioSessionManager2).GUID;
                device.Activate(ref id, 1, IntPtr.Zero, out manager);
                ((IAudioSessionManager2)manager).GetSessionEnumerator(out sessions);
                int count;
                sessions.GetCount(out count);
                for (int j = 0; j < count; j++) {
                    object control = null;
                    try {
                        sessions.GetSession(j, out control);
                        var info = (IAudioSessionControl2)control;
                        int state;
                        uint pid;
                        info.GetState(out state);
                        if (state == 2) continue;
                        info.GetProcessId(out pid);
                        if (pid == 0) continue;
                        using (var process = Process.GetProcessById((int)pid)) {
                            string name = process.ProcessName;
                            if (requested.Contains(name)) visit(name.ToLowerInvariant(), (ISimpleAudioVolume)control);
                        }
                    } catch (COMException) {
                        // A sessão pode encerrar durante a leitura.
                    } catch (ArgumentException) {
                    } catch (InvalidOperationException) {
                    } catch (System.ComponentModel.Win32Exception) {
                    } finally {
                        if (control != null) Marshal.ReleaseComObject(control);
                    }
                }
            } catch (COMException) {
                // A saída pode ser desconectada enquanto o mixer é enumerado.
            } finally {
                if (sessions != null) Marshal.ReleaseComObject(sessions);
                if (manager != null) Marshal.ReleaseComObject(manager);
                if (device != null) Marshal.ReleaseComObject(device);
            }
        }

        public static Dictionary<string, int> AppLevels(string[] names) {
            var levels = new Dictionary<string, int>();
            VisitAppVolumes(names, (name, volume) => {
                float scalar;
                volume.GetMasterVolume(out scalar);
                int level = (int)Math.Round(scalar * 100, MidpointRounding.AwayFromZero);
                int previous;
                levels[name] = levels.TryGetValue(name, out previous) ? Math.Max(previous, level) : level;
            });
            return levels;
        }

        public static int SetAppLevel(string name, int target, bool relative) {
            if (relative) {
                int current;
                if (!AppLevels(new string[] { name }).TryGetValue(name, out current)) return -1;
                target = Math.Max(0, Math.Min(100, current + target));
            }
            bool applied = false;
            VisitAppVolumes(new string[] { name }, (app, volume) => {
                var context = Guid.Empty;
                volume.SetMasterVolume(target / 100f, ref context);
                applied = true;
            });
            return applied ? target : -1;
        }

        public static int SetLevel(int level) {
            return WithEndpoint(Render, Multimedia, volume => {
                volume.SetMasterVolumeLevelScalar(level / 100f, IntPtr.Zero);
                return ReadLevel(volume);
            });
        }

        public static bool ToggleMicrophoneMute() {
            return WithEndpoint(Capture, Communications, microphone => {
                bool muted;
                microphone.GetMute(out muted);
                microphone.SetMute(!muted, IntPtr.Zero);
                microphone.GetMute(out muted);
                return muted;
            });
        }

        public static bool? ReadMicrophoneMute() {
            try {
                return WithEndpoint(Capture, Communications, volume => {
                    bool muted;
                    volume.GetMute(out muted);
                    return muted;
                });
            } catch (COMException) {
                return null;
            }
        }

        public static OutputState ReadOutput() {
            try {
                return WithEndpoint(Render, Multimedia, volume => {
                    bool muted;
                    volume.GetMute(out muted);
                    return new OutputState { muted = muted, level = ReadLevel(volume) };
                });
            } catch (COMException) {
                return null;
            }
        }
    }
}
'@
}
`;

const mediaProcesses = ['spotify', 'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'vlc'];

export function mediaAudioProcess(app) {
  const id = String(app ?? '').toLowerCase().split(/[\\/]/).at(-1);
  if (id.startsWith('spotifyab.spotifymusic_')) return 'spotify';
  return mediaProcesses.find((name) => id === name || id === name + '.exe' ||
    id.startsWith(name + '._crx_') || (name === 'firefox' && id.startsWith('firefox-')));
}

export async function readMediaAudioLevels(apps) {
  const names = [...new Set(apps.map(mediaAudioProcess).filter(Boolean))];
  if (!names.length) return {};
  const args = names.map((name) => "'" + name + "'").join(',');
  const result = await runPowerShell(`${DEFINE}\nConvertTo-Json -Compress -InputObject ([DeskDeck.AudioEndpoint]::AppLevels(@(${args})))`);
  return JSON.parse(result);
}

export async function setMediaAudioLevel(app, level, relative = false) {
  const name = mediaAudioProcess(app);
  if (!name) throw new Error('Volume indisponível para esta fonte.');
  if (!Number.isInteger(level) || level < (relative ? -100 : 0) || level > 100) {
    throw new Error('Use um volume entre 0 e 100%.');
  }
  const result = await runPowerShell(`${DEFINE}\n[DeskDeck.AudioEndpoint]::SetAppLevel('${name}', ${level}, ${relative ? '$true' : '$false'})`);
  if (!/^\d{1,3}$/.test(result) || Number(result) > 100) {
    throw new Error('Inicie a reprodução na fonte de mídia para ajustar o volume.');
  }
  return Number(result);
}

export async function setEndpointVolume(level) {
  if (!Number.isInteger(level) || level < 0 || level > 100) {
    throw new Error('Use um volume entre 0 e 100%.');
  }
  const result = await runPowerShell(`${DEFINE}\n[DeskDeck.AudioEndpoint]::SetLevel(${level})`);
  if (!/^\d{1,3}$/.test(result) || Number(result) > 100) {
    throw new Error('O Windows não confirmou o volume.');
  }
  return Number(result);
}

export async function toggleMicrophoneMute() {
  const result = await runPowerShell(`${DEFINE}\n[DeskDeck.AudioEndpoint]::ToggleMicrophoneMute()`);
  if (result === 'True') return 'Microfone mudo';
  if (result === 'False') return 'Microfone ativo';
  throw new Error('Estado do microfone indisponível');
}

export async function readAudioState() {
  const response = await runPowerShell(`${DEFINE}
$output = [DeskDeck.AudioEndpoint]::ReadOutput()
@{
  microphone = [DeskDeck.AudioEndpoint]::ReadMicrophoneMute()
  output = $output.muted
  level = $output.level
} | ConvertTo-Json -Compress`);
  return JSON.parse(response);
}

export async function listAudioOutputs() {
  const response = await runPowerShell(`${DEFINE}
ConvertTo-Json -InputObject ([DeskDeck.AudioEndpoint]::ListOutputs()) -Compress`);
  return JSON.parse(response);
}

export function toggleAudioOutput(first, second) {
  const args = [first, second].map((id) => Buffer.from(id, 'utf8').toString('base64'));
  return runPowerShell(`${DEFINE}
$first = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${args[0]}'))
$second = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${args[1]}'))
[DeskDeck.AudioEndpoint]::ToggleOutput($first, $second)`);
}
