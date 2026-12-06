// Copied from mods/machine-stats/row.js by install.sh: edit that file, not this one.
// The vitals row: CPU GPU RAM SSD as label-over-number columns, then watts over temperature.
// Shared by this mod's own panel and any sidebar that wants it under its machine headers:
//   import { statsRow, STATS_KEY } from "../machine-stats/row.js";
//   const s = shared(STATS_KEY)?.machines?.[machine ?? ""];
//   if (s) items.push(statsRow(s, theme(), { id: machine ?? "local" }));
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

/** The shared-state key the collector publishes under: { by, at, machines: { [name or ""]: stats } }. */
export const STATS_KEY = "machine-stats";

// Older than this, the numbers dim: the machine stopped answering.
const STALE_MS = 30000;

const pct = (v) => (v == null ? "–" : `${Math.round(v)}%`);

// Load colors: calm blue, then yellow, then red, from the theme so light and dark both read.
function load(v, t) {
  if (v == null) return t.dim;
  if (v >= 85) return t.ansi1;
  if (v >= 70) return t.ansi3;
  return t.ansi4;
}

function col(label, value, color, t, size) {
  return v_flex().flex_1().min_w(0).gap(0)
    .child(div().text_size(size.label).text_color(t.muted).truncate().child(label))
    .child(div().text_size(size.value).font_semibold().text_color(color).truncate().child(value));
}

function tooltipOf(s) {
  const lines = [
    `${s.os ?? "?"}`,
    `CPU ${pct(s.cpu)} · GPU ${pct(s.gpu)} · RAM ${pct(s.ram)} · disk ${pct(s.disk)}`,
  ];
  if (s.temp != null) lines.push(`${Math.round(s.temp)}°C (${s.tempFrom})`);
  if (s.watts != null) {
    lines.push(`${s.watts.toFixed(1)} W (${s.wattsFrom})`);
    // Its parts, each on its own line: "  CPU 60.1 W" / "  GPU 24.9 W".
    for (const [name, w] of [["CPU", s.cpuW], ["GPU", s.gpuW]]) if (w != null) lines.push(`  ${name} ${w.toFixed(1)} W`);
  }
  if (s.error) lines.push(`last read failed: ${s.error}`);
  if (s.at) lines.push(`updated ${Math.max(0, Math.round((Date.now() - s.at) / 1000))}s ago`);
  return lines.join("\n");
}

/**
 * One machine's row. `s` is what the collector published for it; `t` is theme().
 * Options: `id` (unique per row), `compact` (smaller type), `px` (side padding).
 */
export function statsRow(s, t, { id = "local", compact = false, px = 8 } = {}) {
  // The machine header's type size (11): every line here matches it, so the columns'
  // two lines and the right column's two lines (watts, temp) sit on the same rows.
  const size = compact ? { label: 10, value: 10, side: 10 } : { label: 11, value: 11, side: 11 };
  if (!s || (s.cpu == null && s.ram == null)) {
    return h_flex().id(`stats-${id}`).flex_none().px(px).py(4).text_size(10.5).text_color(t.dim)
      .when(Boolean(s?.error), (el) => el.tooltip(s.error))
      .child(s?.error ? "stats unavailable" : "reading stats…");
  }
  const stale = s.error || (s.at && Date.now() - s.at > STALE_MS);
  const c = (v) => (stale ? t.dim : load(v, t));
  return h_flex().id(`stats-${id}`).flex_none().px(px).pt(1).pb(5).gap(6).items_start()
    .tooltip(tooltipOf(s))
    .child(col("CPU", pct(s.cpu), c(s.cpu), t, size))
    .child(col("GPU", pct(s.gpu), c(s.gpu), t, size))
    .child(col("RAM", pct(s.ram), c(s.ram), t, size))
    .child(col("SSD", pct(s.disk), stale ? t.dim : t.foreground, t, size))
    .child(v_flex().flex_none().items_end().gap(0).text_size(size.side).font_semibold().text_color(stale ? t.dim : t.foreground)
      .child(div().child(s.watts == null ? "–W" : `${Math.round(s.watts)}W`))
      .child(div().child(s.temp == null ? "–°" : `${Math.round(s.temp)}°`)));
}
