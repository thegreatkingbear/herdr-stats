#!/bin/sh
# Links this repo's mods into the Herdr app and keeps the sidebar's copy of the stats row in sync.
# Mods can't import across mod folders, so spaces-sidebar-stats carries its own stats-row.js,
# copied from machine-stats/row.js (edit row.js, then run this).
set -e
here=$(cd "$(dirname "$0")" && pwd)
app=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
hc=$(command -v herdr-app || echo "$HOME/.local/bin/herdr-app")

{ echo "// Copied from mods/machine-stats/row.js by install.sh: edit that file, not this one."; cat "$here/mods/machine-stats/row.js"; } \
  > "$here/mods/spaces-sidebar-stats/stats-row.js"

for m in machine-stats spaces-sidebar-stats; do
  ln -sfn "$here/mods/$m" "$app/mods/$m"
  "$hc" check "$app/mods/$m"
done
echo "Linked. Layout: point the sidebar block at spaces-sidebar-stats and add a machine-stats block (see README)."
