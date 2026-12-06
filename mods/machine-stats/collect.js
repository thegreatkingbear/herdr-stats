// Reads one machine's vitals and returns them normalized:
//   { os, cpu, gpu, ram, disk, temp, watts, tempFrom, wattsFrom, cpuW, gpuW, at }
// `watts` is the headline number; `cpuW` / `gpuW` are its parts where the machine reports them.
// Percentages are 0..100, temp in °C, watts in W; anything a machine can't tell is null.
//
// macOS and Linux answer one POSIX sh script (key=value lines). Windows answers one PowerShell
// script (JSON). A machine's OS is learned on the first read and kept by the caller's `osCache`.
import { exec } from "herdr";

// key=value lines. macOS uses macmon (brew install macmon) when it's there: CPU/GPU load, RAM,
// temperature and power without sudo. Without it, CPU/GPU/RAM/disk come from top, ioreg and vm_stat.
const SH = String.raw`
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin"
os=$(uname -s 2>/dev/null)
case "$os" in MINGW*|MSYS*|CYGWIN*) echo os=windows; exit 0;; esac
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); print "disk="$5}'; }
nv() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw --format=csv,noheader,nounits 2>/dev/null \
    | head -1 | awk -F', *' '{print "gpu="$1; print "gpu_temp="$2; print "gpu_power="$3}'
}
if [ "$os" = Darwin ]; then
  echo os=mac
  if command -v macmon >/dev/null 2>&1; then
    echo "macmon=$(macmon pipe -s 1 -i 400 2>/dev/null | head -1)"
  else
    top -l 2 -n 0 -s 1 2>/dev/null | awk '/CPU usage/{u=$3+$5} END{if(u!="") print "cpu="u}'
    ioreg -r -d 1 -c IOAccelerator 2>/dev/null | sed -n 's/.*"Device Utilization %"=\([0-9]*\).*/gpu=\1/p' | head -1
    ps=$(sysctl -n hw.pagesize); mem=$(sysctl -n hw.memsize)
    vm_stat | awk -v ps="$ps" -v mem="$mem" '
      /Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5}
      END{printf "ram=%.1f\n", 100*(a+w+c)*ps/mem}'
  fi
  if [ -d /System/Volumes/Data ]; then disk /System/Volumes/Data; else disk /; fi
else
  echo os=linux
  cpu() { awk '/^cpu /{print $2+$3+$4+$5+$6+$7+$8+$9, $5+$6}' /proc/stat; }
  rapl=/sys/class/powercap/intel-rapl:0/energy_uj
  s1=$(cpu); e1=$(cat "$rapl" 2>/dev/null)
  sleep 0.5
  s2=$(cpu); e2=$(cat "$rapl" 2>/dev/null)
  echo "$s1 $s2" | awk '{dt=$3-$1; di=$4-$2; if(dt>0) printf "cpu=%.1f\n", 100*(dt-di)/dt}'
  if [ -n "$e1" ] && [ -n "$e2" ]; then awk -v a="$e1" -v b="$e2" 'BEGIN{if(b>=a) printf "cpu_power=%.1f\n", (b-a)/1e6/0.5}'; fi
  awk '/^MemTotal/{t=$2} /^MemAvailable/{a=$2} END{if(t) printf "ram=%.1f\n", 100*(1-a/t)}' /proc/meminfo
  for h in /sys/class/hwmon/hwmon*; do
    case "$(cat "$h/name" 2>/dev/null)" in
      coretemp|k10temp|zenpower|cpu_thermal|soc_thermal)
        v=$(cat "$h/temp1_input" 2>/dev/null); [ -n "$v" ] && { echo "cpu_temp=$((v/1000))"; break; };;
    esac
  done
  if [ -r /sys/class/thermal/thermal_zone0/temp ]; then echo "zone_temp=$(( $(cat /sys/class/thermal/thermal_zone0/temp) / 1000 ))"; fi
  disk /
  nv
fi
`;

// One JSON line. CPU temperature needs admin rights on most PCs (MSAcpi_ThermalZoneTemperature);
// when it's missing, the NVIDIA GPU's temperature stands in. Power is CPU package (Intel RAPL,
// Windows' "Energy Meter" counter in mW, no admin; takes ~1 s to sample) plus the GPU's draw.
const PS = String.raw`
$ErrorActionPreference='SilentlyContinue'
$o=@{os='windows'}
$o.cpu=(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
$m=Get-CimInstance Win32_OperatingSystem
$o.ram=[math]::Round(100*(1-$m.FreePhysicalMemory/$m.TotalVisibleMemorySize),1)
$d=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'"
$o.disk=[math]::Round(100*(1-$d.FreeSpace/$d.Size),1)
$n=& nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw --format=csv,noheader,nounits 2>$null
if($n){$p=($n|Select-Object -First 1).Split(',')|%{$_.Trim()};$o.gpu=[double]$p[0];$o.gpu_temp=[double]$p[1];$o.gpu_power=[double]$p[2]}
$e=(Get-Counter '\Energy Meter(RAPL_Package0_PKG)\Power' -ErrorAction SilentlyContinue).CounterSamples
if($e){$o.cpu_power=[math]::Round($e[0].CookedValue/1000,1)}
$t=Get-CimInstance -Namespace root/wmi MSAcpi_ThermalZoneTemperature
if($t){$o.cpu_temp=[math]::Round(($t|Measure-Object CurrentTemperature -Maximum).Maximum/10-273.15,1)}
$o|ConvertTo-Json -Compress
`;

const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const first = (...pairs) => pairs.find(([v]) => v != null) ?? [null, null];

// Power from its parts: [sum, what it counts], e.g. [85.2, "CPU+GPU"]; [null, null] with neither.
function parts(cpuW, gpuW) {
  const named = [[cpuW, "CPU"], [gpuW, "GPU"]].filter(([v]) => v != null);
  if (!named.length) return [null, null];
  return [named.reduce((a, [v]) => a + v, 0), named.map(([, n]) => n).join("+")];
}

function fromSh(text) {
  const kv = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (kv.os === "windows") return { os: "windows" };
  const out = { os: kv.os ?? "unknown", cpu: num(kv.cpu), gpu: num(kv.gpu), ram: num(kv.ram), disk: num(kv.disk) };
  let temp = first([num(kv.cpu_temp), "CPU"], [num(kv.zone_temp), "CPU"], [num(kv.gpu_temp), "GPU"]);
  out.cpuW = num(kv.cpu_power);
  out.gpuW = num(kv.gpu_power);
  let watts = parts(out.cpuW, out.gpuW);
  if (kv.macmon) {
    try {
      const j = JSON.parse(kv.macmon);
      out.cpu = j.cpu_usage_pct != null ? j.cpu_usage_pct * 100 : out.cpu;
      out.gpu = Array.isArray(j.gpu_usage) ? j.gpu_usage[1] * 100 : out.gpu;
      if (j.memory?.ram_total) out.ram = (100 * j.memory.ram_usage) / j.memory.ram_total;
      temp = first([num(j.temp?.cpu_temp_avg), "CPU"], [num(j.temp?.gpu_temp_avg), "GPU"]);
      watts = first([num(j.sys_power), "system"], [num(j.all_power), "chip"]);
      out.cpuW = num(j.cpu_power);
      out.gpuW = num(j.gpu_power);
    } catch { /* a cut line: keep the fallbacks */ }
  }
  out.temp = temp[0]; out.tempFrom = temp[1];
  out.watts = watts[0]; out.wattsFrom = watts[1];
  return out;
}

function fromPs(text) {
  const j = JSON.parse(text.trim().split(/\r?\n/).pop());
  const temp = first([num(j.cpu_temp), "CPU"], [num(j.gpu_temp), "GPU"]);
  const cpuW = num(j.cpu_power), gpuW = num(j.gpu_power);
  const watts = parts(cpuW, gpuW);
  return {
    os: "windows", cpu: num(j.cpu), gpu: num(j.gpu), ram: num(j.ram), disk: num(j.disk),
    temp: temp[0], tempFrom: temp[1],
    watts: watts[0], wattsFrom: watts[1], cpuW, gpuW,
  };
}

const windows = (on) => exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS], { on, timeout: 20000 }).then((r) => fromPs(r.stdout));

/** Reads `machine` (null: this computer). `osCache` (a Map) remembers which script it answers. */
export async function collect(machine, osCache) {
  const key = machine ?? "";
  let s;
  if (osCache.get(key) === "windows") s = await windows(machine);
  else {
    let r = null;
    try { r = await exec("sh", ["-c", SH], { on: machine, timeout: 15000 }); } catch { r = null; }
    // No sh at all is a Windows machine too (sh comes only with Git for Windows).
    s = r ? fromSh(r.stdout) : { os: "windows" };
    if (s.os === "windows") s = await windows(machine);
  }
  osCache.set(key, s.os);
  return { ...s, at: Date.now() };
}
