// Machine stats: polls this computer and every connected machine (CPU, GPU, RAM, disk,
// temperature, power) and publishes the numbers in shared state under "machine-stats", so any
// mod can draw them (spaces-sidebar-stats puts a row under each machine header).
//
// Props:
//   headless: true   collect only, draw nothing (a 0 px block in a layout whose sidebar draws them)
//   interval: ms     how often to read (default 5000, at least 2000); the layout's
//                    "stats_interval" option (seconds, Settings > Look) wins over it
//   compact: true    smaller type in the standalone panel
//
// Without `headless` it draws its own panel (machine name + row each), for any layout.
// Only one copy collects at a time: the others see a fresh `by` and just draw.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { machines, shared, setShared, theme, props, window, checking, layoutOptions } from "herdr";
import { collect } from "./collect.js";
import { statsRow, STATS_KEY } from "./row.js";

export default class MachineStats extends View {
  init(p, cx) {
    this.id = `c${Math.random().toString(36).slice(2, 10)}`;
    this.os = new Map();
    this.busy = false;
    this.last = 0;
    this.fallback = Math.max(2000, Number(p?.interval) || 5000);
    if (checking()) return;
    this.tick(cx);
    // Timers can't be changed once started, so check each second and read when the
    // interval (which the layout option can change at any time) has passed.
    cx.timer.every(1000, (cx) => { if (Date.now() - this.last >= this.interval() - 250) this.tick(cx); });
  }

  // The layout's "stats_interval" option (seconds) if it has one, else the `interval` prop.
  interval() {
    const sec = Number(layoutOptions()?.stats_interval);
    return sec > 0 ? Math.max(2000, sec * 1000) : this.fallback;
  }

  // Another copy collected lately: leave it to that one.
  someoneElse() {
    const cur = shared(STATS_KEY);
    return cur && cur.by && cur.by !== this.id && Date.now() - (cur.at ?? 0) < this.interval() * 3;
  }

  tick(cx) {
    if (this.busy || window()?.visible === false || this.someoneElse()) return;
    this.busy = true;
    this.last = Date.now();
    cx.spawn(async (cx) => {
      try {
        const names = [null, ...machines().filter((m) => m.name && m.layout !== "unavailable").map((m) => m.name)];
        const before = shared(STATS_KEY)?.machines ?? {};
        const results = await Promise.all(names.map(async (m) => {
          const key = m ?? "";
          try {
            return [key, await collect(m, this.os)];
          } catch (e) {
            // Keep the last numbers (they dim as they age) and say why.
            return [key, { ...(before[key] ?? {}), error: String(e?.message ?? e).slice(0, 200) }];
          }
        }));
        if (!this.someoneElse()) setShared(STATS_KEY, { by: this.id, at: Date.now(), machines: Object.fromEntries(results) });
      } finally {
        this.busy = false;
      }
      cx.notify();
    });
  }

  render() {
    const p = props() ?? {};
    if (p.headless) return div().id("machine-stats").size_0();
    const t = theme();
    const all = shared(STATS_KEY)?.machines ?? {};
    const keys = ["", ...Object.keys(all).filter((k) => k).sort()];
    return v_flex().id("machine-stats").size_full().overflow_y_scrollbar().bg(t.chrome).py(4).gap(2).children(
      keys.map((k) => v_flex().flex_none()
        .child(h_flex().h(22).px(8).gap(7).items_center().text_size(11).text_color(t.dim)
          .child(svg(`mods/workspace-chrome/${k ? "server" : "monitor"}.svg`).size(13).flex_none())
          .child(div().flex_1().truncate().child(k || "This computer")))
        .child(statsRow(all[k], t, { id: k || "local", compact: !!p.compact }))));
  }
}
