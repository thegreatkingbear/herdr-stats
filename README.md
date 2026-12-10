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
  about one write per read.
- Per read: macOS with macmon ~0.07 s of CPU (without it, `iostat`/`ioreg`/`vm_stat`, ~0);
  Windows ~0.3 s (`typeperf`) + ~0.05 s (`nvidia-smi`), plus one PowerShell start per session
  for the RAM size and system drive; Linux a 1 s `/proc/stat` sample, ~0.

## Where the numbers come from

| | CPU | GPU | RAM | SSD | Temp | W |
|---|---|---|---|---|---|---|
| macOS | macmon* | macmon* | macmon* | `df` data volume | macmon (CPU avg) | macmon (system) |
| Linux | `/proc/stat` | `nvidia-smi` | `/proc/meminfo` | `df /` | hwmon / thermal zone, else GPU | RAPL + GPU |
| Windows | `typeperf` | `nvidia-smi` | `typeperf` | system drive | GPU | CPU package (RAPL "Energy Meter" counter) + GPU |

\* `brew install macmon` (sudo-less). Without it: `iostat`, `ioreg`, `vm_stat`, and no temp/W.
Columns a machine can't fill (GPU, power, temperature) are left out. The SSD column says HDD when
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
system disk; the card lists every disk, the system one first. What doesn't change (the CPU's
name, SSD or HDD) is asked on a machine's first read only, so a disk plugged in later shows no
kind on a Mac until the collector starts over. CPU+GPU is not wall power: board, RAM, drives, fans and
PSU loss come on top. Windows counters are read by their English names: on a Windows in another
language, those values stay empty.

### Linux CPU power access

On machines with a root-readable Intel RAPL package counter and sudo, click the **W** button in
the machine's stats row. Herdr opens a tab on that machine for administrator authentication.
After approval, the collector can read that single energy counter as the current account.
The grant survives reboots. To revoke it, an administrator can remove
`/etc/sudoers.d/herdr-rapl-<uid>`; the account can also remove its opt-in marker at
`~/.config/herdr-stats/rapl-enabled` to stop those reads.

## Tests

```sh
node --test mods/machine-stats/*.test.mjs
```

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
