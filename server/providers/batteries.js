import { runPowerShell } from '../lib/powershell.js';

const READ = String.raw`
if (-not ('DeskDeck.PeripheralBatteries' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace DeskDeck {
    public class PeripheralBattery {
        public string kind { get; set; }
        public string name { get; set; }
        public int? percent { get; set; }
        public string level { get; set; }
        public bool charging { get; set; }
    }

    public static class PeripheralBatteries {
        [StructLayout(LayoutKind.Sequential)]
        private struct HidCaps {
            public ushort Usage, UsagePage, InputLength, OutputLength, FeatureLength;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)]
            public ushort[] Reserved;
            public ushort LinkNodes, InputButtons, InputValues, InputIndices, OutputButtons, OutputValues,
                OutputIndices, FeatureButtons, FeatureValues, FeatureIndices;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct ControllerBattery { public byte Type, Level; }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern SafeFileHandle CreateFile(string name, uint access, uint share,
            IntPtr security, uint mode, uint flags, IntPtr template);
        [DllImport("hid.dll")]
        [return: MarshalAs(UnmanagedType.U1)]
        private static extern bool HidD_GetPreparsedData(SafeFileHandle handle, out IntPtr data);
        [DllImport("hid.dll")]
        [return: MarshalAs(UnmanagedType.U1)]
        private static extern bool HidD_FreePreparsedData(IntPtr data);
        [DllImport("hid.dll")]
        private static extern int HidP_GetCaps(IntPtr data, out HidCaps caps);
        [DllImport("xinput1_4.dll")]
        private static extern uint XInputGetBatteryInformation(uint index, byte kind, out ControllerBattery battery);

        private static readonly object Gate = new object();
        private static Task mouseRead;
        private static PeripheralBattery mouseBattery;
        private static DateTime mouseSeen;

        private static IEnumerable<string> MousePaths() {
            using (var hid = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\HID")) {
                if (hid == null) yield break;
                foreach (var name in hid.GetSubKeyNames()) {
                    if (!name.StartsWith("VID_1D57&PID_FA65&MI_02", StringComparison.OrdinalIgnoreCase)) continue;
                    using (var node = hid.OpenSubKey(name)) {
                        if (node == null) continue;
                        foreach (var id in node.GetSubKeyNames())
                            yield return @"\\?\hid#" + name + "#" + id + "#{4d1e55b2-f16f-11cf-88cb-001111000030}";
                    }
                }
            }
        }

        private static bool IsBatteryCollection(SafeFileHandle handle) {
            IntPtr data;
            if (!HidD_GetPreparsedData(handle, out data)) return false;
            try {
                HidCaps caps;
                return HidP_GetCaps(data, out caps) == 0x00110000 && caps.UsagePage == 10 &&
                    caps.Usage == 0 && caps.InputLength == 5;
            } finally {
                HidD_FreePreparsedData(data);
            }
        }

        private static PeripheralBattery ReadMouse() {
            foreach (var path in MousePaths()) {
                try {
                    using (var handle = CreateFile(path, 0x80000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero)) {
                        if (handle.IsInvalid || !IsBatteryCollection(handle)) continue;
                        using (var stream = new FileStream(handle, FileAccess.Read, 4096, true)) {
                            var report = new byte[5];
                            var read = stream.ReadAsync(report, 0, report.Length);
                            if (!read.Wait(2800) || read.Result != 5) continue;
                            bool deluxStatus = (report[1] == 0x30 && report[2] == 0x40) ||
                                (report[1] == 0x50 && report[2] == 0x41);
                            if (report[0] != 3 || !deluxStatus || report[4] > 100) continue;
                            if (report[3] == 1 || report[3] == 3 || (report[3] == 2 && report[4] == 100)) {
                                return new PeripheralBattery {
                                    kind = "mouse", name = "Delux M900 Pro", charging = report[3] == 3,
                                    percent = report[3] == 3 ? (int?)null : report[4],
                                };
                            }
                        }
                    }
                } catch (IOException) {
                } catch (UnauthorizedAccessException) {
                } catch (AggregateException) {
                }
            }
            return null;
        }

        public static PeripheralBattery[] Read() {
            var readings = new List<PeripheralBattery>();
            lock (Gate) {
                if (mouseBattery != null && DateTime.UtcNow - mouseSeen < TimeSpan.FromSeconds(16)) readings.Add(mouseBattery);
                if (mouseRead == null || mouseRead.IsCompleted) {
                    mouseRead = Task.Run(() => {
                        var reading = ReadMouse();
                        if (reading == null) return;
                        lock (Gate) { mouseBattery = reading; mouseSeen = DateTime.UtcNow; }
                    });
                }
            }
            string[] levels = { "Vazia", "Baixa", "Média", "Cheia" };
            for (uint index = 0; index < 4; index++) {
                ControllerBattery battery;
                if (XInputGetBatteryInformation(index, 0, out battery) == 0 && battery.Type >= 2 && battery.Type <= 3 &&
                    battery.Level < levels.Length) {
                    readings.Add(new PeripheralBattery { kind = "controller", name = "Controle XInput " + (index + 1), level = levels[battery.Level] });
                }
            }
            return readings.ToArray();
        }
    }
}
'@
}
ConvertTo-Json -InputObject ([DeskDeck.PeripheralBatteries]::Read()) -Compress
`;

export default {
  id: 'batteries',
  intervalMs: 5000,
  async collect() {
    return { devices: JSON.parse(await runPowerShell(READ)) };
  },
};
