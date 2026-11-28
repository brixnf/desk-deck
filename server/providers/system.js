import os from 'node:os';
import { runPowerShell } from '../lib/powershell.js';

const READ_COUNTERS = `
if (-not $global:DeskDeckHardware) {
  $global:DeskDeckHardware = @{
    gpuModels = @(Get-CimInstance Win32_VideoController -Property Name -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name -Unique)
    memoryTypes = @(Get-CimInstance Win32_PhysicalMemory -Property SMBIOSMemoryType -ErrorAction SilentlyContinue | Select-Object -ExpandProperty SMBIOSMemoryType -Unique)
  }
}
$engines = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue
$gpu = $engines | Group-Object { $_.Name -replace '^pid_\\d+_', '' } |
  ForEach-Object { ($_.Group | Measure-Object UtilizationPercentage -Sum).Sum } |
  Measure-Object -Maximum
$network = Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface -ErrorAction SilentlyContinue
$disk = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name = '_Total'" -ErrorAction SilentlyContinue
$diskActivity = if ($disk) {
  @{
    read = [math]::Round($disk.DiskReadBytesPersec / 1e6, 1)
    write = [math]::Round($disk.DiskWriteBytesPersec / 1e6, 1)
    busy = [math]::Min(100, $disk.PercentDiskTime)
  }
}
$volumes = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType = 3' -ErrorAction SilentlyContinue |
  Where-Object { $_.Size -gt 0 -and $null -ne $_.FreeSpace } |
  Sort-Object DeviceID | ForEach-Object { @{ drive = $_.DeviceID; freeGB = [math]::Round($_.FreeSpace / 1GB, 1); totalGB = [math]::Round($_.Size / 1GB, 1) } })
$vram = $null
$nvidiaTemperature = $null
$smi = Get-Command nvidia-smi.exe -CommandType Application -ErrorAction SilentlyContinue
if ($smi) {
  try { $reading = & $smi.Source -i 0 --query-gpu=memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits 2>$null }
  catch { $reading = $null }
  $used, $total, $temperature = "$reading" -split '\\s*,\\s*'
  if ($temperature -match '^\\d+$') { $nvidiaTemperature = [double]$temperature }
  if ($used -match '^\\d+$' -and $total -match '^\\d+$' -and [double]$total -gt 0) {
    $vram = @{
      usedGB = [math]::Round([double]$used / 1024, 1)
      totalGB = [math]::Round([double]$total / 1024, 1)
      percent = 100 * [double]$used / [double]$total
    }
  }
}
$sensors = Get-CimInstance -Namespace 'root/LibreHardwareMonitor' -ClassName Sensor -Filter "SensorType = 'Temperature'" -ErrorAction SilentlyContinue
$cpuPackage = $sensors | Where-Object { $_.Identifier -match '^/(intelcpu|amdcpu)/' -and $_.Name -in 'CPU Package', 'Core (Tctl/Tdie)', 'CPU Die (average)' }
$gpuCore = $sensors | Where-Object { $_.Identifier -match '^/(gpu-nvidia|gpu-amd|gpu-intel)/' -and $_.Name -eq 'GPU Core' }
@{
  gpu = $gpu.Maximum
  hardware = $global:DeskDeckHardware
  cpuTemperature = ($cpuPackage | Measure-Object Value -Maximum).Maximum
  gpuTemperature = if ($gpuCore) { ($gpuCore | Measure-Object Value -Maximum).Maximum } else { $nvidiaTemperature }
  down = ($network | Measure-Object BytesReceivedPersec -Sum).Sum
  up = ($network | Measure-Object BytesSentPersec -Sum).Sum
  disk = $diskActivity
  volumes = $volumes
  vram = $vram
} | ConvertTo-Json -Compress
`;

let counters = {};
let nextSample = 0;
let sampling = false;
const pingSamples = [];
let latency = null;

function refreshCounters() {
  if (sampling || Date.now() < nextSample) return;
  sampling = true;
  runPowerShell(READ_COUNTERS)
    .then((result) => { counters = JSON.parse(result); })
    .catch(() => { counters = {}; })
    .then(() => runPowerShell(`
      $ping = [Net.NetworkInformation.Ping]::new()
      try {
        $reply = $ping.Send('1.1.1.1', 750)
        if ($reply.Status -eq 'Success') { $reply.RoundtripTime } else { 'timeout' }
      } finally { $ping.Dispose() }
    `))
    .then((result) => {
      const ms = /^\d+$/.test(result) ? Number(result) : null;
      pingSamples.push(ms);
      if (pingSamples.length > 20) pingSamples.shift();
      latency = { ms, loss: Math.round(100 * pingSamples.filter((sample) => sample === null).length / pingSamples.length) };
    })
    .catch(() => { latency = null; pingSamples.length = 0; })
    .finally(() => {
      sampling = false;
      nextSample = Date.now() + 2000;
    });
}

// Soma os tempos de todos os núcleos do processador
function snapshot() {
  let idle = 0, total = 0;
  for (const core of os.cpus()) {
    for (const t of Object.values(core.times)) total += t;
    idle += core.times.idle;
  }
  return { idle, total };
}

let prev = snapshot();
const GB = 1024 ** 3;
const cpuModel = os.cpus()[0]?.model.trim() || null;
const MEMORY_TYPES = {
  20: 'DDR', 21: 'DDR2', 22: 'DDR2 FB-DIMM', 24: 'DDR3', 26: 'DDR4',
  27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5',
};

export default {
  id: 'system',
  intervalMs: 1000,
  collect() {
    refreshCounters();
    // CPU: compara com a medição anterior para saber quanto tempo ficou ocupada
    const now = snapshot();
    const dTotal = now.total - prev.total;
    const dIdle = now.idle - prev.idle;
    prev = now;
    const cpu = dTotal > 0 ? Math.round((1 - dIdle / dTotal) * 100) : 0;

    // RAM
    const total = os.totalmem();
    const used = total - os.freemem();
    return {
      cpu,
      cpuModel,
      gpu: counters.gpu == null ? null : Math.min(100, Math.round(counters.gpu)),
      gpuModel: counters.hardware?.gpuModels.join(' · ') || null,
      cpuTemperature: counters.cpuTemperature ?? null,
      gpuTemperature: counters.gpuTemperature ?? null,
      disk: counters.disk ?? null,
      volumes: counters.volumes ?? [],
      vram: counters.vram ?? null,
      latency,
      network: counters.down == null ? null : {
        down: counters.down * 8 / 1e6,
        up: counters.up * 8 / 1e6,
      },
      ram: {
        technology: counters.hardware?.memoryTypes.map((type) => MEMORY_TYPES[type]).filter(Boolean).join(' · ') || null,
        percent: Math.round((used / total) * 100),
        usedGB: +(used / GB).toFixed(1),
        totalGB: +(total / GB).toFixed(1),
      },
    };
  },
};
