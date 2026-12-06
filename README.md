# herdr-stats

Herdr app mods that show each machine's vitals (CPU, GPU, RAM, SSD, power, temperature) in the
sidebar, right under that machine's header. Works for this computer and every `hc machine` remote:
macOS, Linux and Windows.

## Mods

- `mods/machine-stats`: the collector. Every 5 s it reads each machine through `exec(..., {on})`
  and publishes the numbers to shared state `machine-stats`
  (`{ by, at, machines: { "": {...}, "<machine>": {...} } }`). Only one copy collects at a time.
  Props: `headless` (collect only), `interval` (ms), `compact`. Without `headless` it draws its
  own panel, so it can be dropped into **any** layout as a block.
- `mods/spaces-sidebar-stats`: a fork of herdr-powertools' `spaces-sidebar` that draws the stats
  row under each machine header (and at the top when only this computer exists). The fork's only
  changes beyond the rename are in `main.js` (search for `Machine stats`), plus `stats-row.js`,
  a copy of `machine-stats/row.js` (mods can't import across folders; `install.sh` re-copies it).

## Where the numbers come from

| | CPU | GPU | RAM | SSD | Temp | W |
|---|---|---|---|---|---|---|
| macOS | macmon* | macmon* | macmon* | `df` data volume | macmon (CPU avg) | macmon (system) |
| Linux | `/proc/stat` | `nvidia-smi` | `/proc/meminfo` | `df /` | hwmon / thermal zone, else GPU | RAPL + GPU |
| Windows | CIM | `nvidia-smi` | CIM | system drive | ACPI zone (admin), else GPU | CPU package (Intel RAPL "Energy Meter" counter) + GPU draw |

\* `brew install macmon` (sudo-less). Without it: `top`, `ioreg`, `vm_stat`, and no temp/W.
Hover a row for details and what each number is measured from, including power split into CPU and GPU where the machine reports them. CPU+GPU is not wall power: board, RAM, drives, fans and PSU loss come on top.

## Install

```sh
./install.sh   # links both mods into ~/.config/herdr-app/mods and runs herdr-app check
```

Then, in your layout (`~/.config/herdr-app/layouts/<name>.json`):

1. Point the spaces block at the fork: `"content": { "mod": "spaces-sidebar-stats" }`.
2. Add the collector anywhere, e.g. in the sidebar column:
   `{ "id": "machine-stats", "type": "block", "size": { "px": 0 }, "content": { "mod": "machine-stats", "props": { "headless": true } } }`
3. Optional, under the root `options`, shown in Settings > Look:
   - on/off: `"machine_stats": { "kind": "switch", "label": "Machine stats", "default": true }`
   - refresh rate (seconds; wins over the `interval` prop, applies without a restart):
     `"stats_interval": { "kind": "choice", "label": "Stats refresh", "default": "5", "choices": [{ "value": "2", "label": "2s" }, { "value": "5", "label": "5s" }, { "value": "10", "label": "10s" }, { "value": "30", "label": "30s" }] }`

For another layout or skin without the fork, skip step 1 and give the `machine-stats` block a real
size without `headless`: it draws all machines itself.

## License

Apache License 2.0 (see `LICENSE`). `mods/spaces-sidebar-stats` is a modified copy of
[Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools)' `spaces-sidebar`,
itself derived from [Herdr](https://herdr.dev)'s `spaces` mod; `NOTICE` lists what changed.
