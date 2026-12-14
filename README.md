# herdr-stats

Herdr app mods that show each machine's vitals (CPU, GPU, RAM, SSD, power, temperature) in the
sidebar, right under that machine's header. Works for this computer and every `hc machine` remote:
macOS, Linux and Windows.

## Mods

- `mods/machine-stats`: the collector. It reads each machine through `exec(..., {on})` and
  publishes the numbers to shared state `machine-stats` (`{ machines: { "": {...}, "<machine>": {...} } }`).
  Props: `headless` (collect only), `interval` (seconds), `compact`. Without `headless` it draws its
  own panel, so it can be dropped into **any** layout as a block.
- `mods/spaces-sidebar-stats`: a fork of herdr-powertools' `spaces-sidebar` that draws the stats
  row under each machine header (and, with only this computer, under a "This computer" label of
  its own). Beyond the rename, its changes are in `main.js` (search for `Machine stats`), plus
  `stats-row.js`, a copy of `machine-stats/row.js` (mods can't import across folders; `install.sh`
  re-copies it).

## What it costs

- One copy collects. Nothing is read while the **Machine stats** switch is off or while Herdr
  isn't the active window.
- Every 10 s by default (**Stats refresh**: 10 / 30 / 60 s). Each machine on its own schedule:
  a slow one holds no other row back, and one that keeps failing is asked less often (up to 5 min).
- A machine's OS is decided once, then it gets only that OS's commands.
- Shared state is written only when a number as drawn changes (every write redraws every mod).
  The hover card's figures count too, as coarsely as it draws them, so a busy machine costs
  about one write per read. Besides, once a minute: figures carry when they were published, and
  a row drops figures more than three minutes old. Shared state is saved with Herdr's, so an old
  sample (the collector removed, or Herdr restarted) never shows as current.
- Per read: macOS with macmon ~0.07 s of CPU (without it, `iostat`/`ioreg`/`vm_stat`, ~0);
  Windows ~0.3 s (`typeperf`) + ~0.05 s (`nvidia-smi`), plus one PowerShell start per session
  for the RAM size and system drive; Linux a 1 s `/proc/stat` sample, ~0.

## Where the numbers come from

| | CPU | GPU | RAM | SSD | Temp | W |
|---|---|---|---|---|---|---|
| macOS | macmon* | macmon* | macmon* | `df` data volume | macmon (CPU avg) | macmon (system) |
| Linux | `/proc/stat` | `nvidia-smi` | `/proc/meminfo` | `df /` | hwmon / thermal zone, else GPU | RAPL (if readable, below) + GPU |
| Windows | `typeperf` | `nvidia-smi` | `typeperf` | system drive | GPU | CPU package (RAPL "Energy Meter" counter) + GPU |

\* `brew install macmon` (sudo-less). Without it: `iostat`, `ioreg`, `vm_stat`, and no temp/W.
Columns a machine can't fill (GPU, power, temperature) are left out; a read that brought only some
of CPU, RAM and disk shows `–` for the rest. The SSD column says HDD when
the disk spins.

### The hover card

Hover a row for a terminal-style card in the mono face: a load bar for each figure, and

| | macOS | Linux | Windows |
|---|---|---|---|
| CPU | chip name; P and E cores' clock and each core's load (macmon) | model, average clock, each core's load | model, clock now, each core's load |
| GPU | GPU clock and its share of unified memory (macmon) | NVIDIA name, clock, VRAM used / total | the same |
| RAM | used / total, free, swap | the same | the same, swap from the page file |
| Disks | every local volume: used / total, free, SSD or HDD (`diskutil`) | every `/dev` disk but loops and `/boot`, SSD or HDD (`/sys/block/*/queue/rotational`) | every lettered drive, with its label, SSD or HDD (`Get-PhysicalDisk`) |

with the uptime, power split into CPU and GPU, and the temperature's source. The row keeps the
system disk; the card lists every disk, the system one first (a full Windows drive too, its
size from `Get-Volume`); while names are hidden, a disk in a home folder shows as `~/…`. The CPU's
name is asked on a machine's first read only. SSD or HDD is read each time on Linux, on a Mac on
the first read and again when a new volume shows up, and on Windows once per session (a drive
added later has no kind until Herdr starts again). CPU+GPU is not wall power: board, RAM, drives, fans and
PSU loss come on top. Windows counters are read by their English names: on a Windows in another
language, those values stay empty.

### Linux CPU power

Linux reads CPU power from the Intel RAPL counter, `/sys/class/powercap/intel-rapl:0/energy_uj`.
Most distributions let only root read it, since its readings can tell something about other
workloads on the machine ([Intel's note](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/advisory-guidance/running-average-power-limit-energy-reporting.html)).
The mod reads it only when the account already can, and asks for no rights of its own: without
access, the row has no CPU power (a GPU's power still shows).

To show CPU power anyway, an administrator of that machine can make the counter readable to
every account, knowing the above. A udev rule keeps it so after reboots:

```sh
echo 'ACTION=="add", SUBSYSTEM=="powercap", KERNEL=="intel-rapl:0", RUN+="/bin/chmod 0444 /sys%p/energy_uj"' \
  | sudo tee /etc/udev/rules.d/90-rapl-read.rules
sudo chmod 0444 /sys/class/powercap/intel-rapl:0/energy_uj   # now, without a reboot
```

To undo it, remove the rule and reboot (or `sudo chmod 0400` the counter).

An earlier version offered a **W** button that installed a sudo rule instead. To remove what it
left: `sudo rm /etc/sudoers.d/herdr-rapl-$(id -u)` and `rm ~/.config/herdr-stats/rapl-enabled`.

## Tests

```sh
node --test mods/*/*.test.mjs
```

`tests/mod-view.mjs` runs a mod's view code in Node with a stand-in Herdr host (the
spaces-sidebar-stats tests use it).

## Install

```sh
./install.sh   # copies both mods into ~/.config/herdr-app/mods and runs herdr-app check
```

Then, in your layout (`~/.config/herdr-app/layouts/<name>.json`):

1. Point the spaces block at the fork: `"content": { "mod": "spaces-sidebar-stats" }`.
2. Add the collector anywhere, e.g. in the sidebar column:
   `{ "id": "machine-stats", "type": "block", "size": { "px": 0 }, "content": { "mod": "machine-stats", "props": { "headless": true } } }`
3. Under the root `options`, shown in Settings > Look:
   - `"machine_stats": { "kind": "switch", "label": "Machine stats", "default": true, "set": { "off": { "machine-stats": { "hidden": true } } } }`
     (the `set` also lets the layout load without this package, as Power Tools' Spotify Mini does)
   - `"stats_interval": { "kind": "choice", "label": "Stats refresh", "default": "10", "choices": [{ "value": "10", "label": "10s" }, { "value": "30", "label": "30s" }, { "value": "60", "label": "60s" }] }`

For another layout or skin without the fork, skip step 1 and give the `machine-stats` block a real
size without `headless`: it draws all machines itself.

## License

Apache License 2.0 (see `LICENSE`). `mods/spaces-sidebar-stats` is a modified copy of
[Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools)' `spaces-sidebar`,
itself derived from [Herdr](https://herdr.dev)'s `spaces` mod; `NOTICE` lists what changed.
