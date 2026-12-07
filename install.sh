#!/bin/sh
# Copies this repo's mods into the Herdr app home and checks them.
#
# Real copies, not links: Herdr reloads a mod when a file under its home's mods/<name>/ changes,
# and an edit behind a link happens somewhere else. Run this again after each change.
# Mods can't import across mod folders, so spaces-sidebar-stats carries its own stats-row.js,
# copied from machine-stats/row.js here (edit row.js, not the copy).
set -e
here=$(cd "$(dirname "$0")" && pwd)
app=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
check=$(command -v herdr-app || echo "$HOME/.local/bin/herdr-app")

{ echo "// Copied from mods/machine-stats/row.js by install.sh: edit that file, not this one."; cat "$here/mods/machine-stats/row.js"; } \
  > "$here/mods/spaces-sidebar-stats/stats-row.js"

for m in machine-stats spaces-sidebar-stats; do
  # An older install linked the folder: replace the link with a folder.
  [ -L "$app/mods/$m" ] && rm "$app/mods/$m"
  mkdir -p "$app/mods/$m"
  # Herdr writes jsconfig.json and gpui-kit.d.ts into each mod: keep its own.
  rsync -a --delete --exclude jsconfig.json --exclude gpui-kit.d.ts --exclude '*.test.mjs' "$here/mods/$m/" "$app/mods/$m/"
  "$check" check "$app/mods/$m"
done
echo "Installed. Layout: see README (the sidebar block, the machine-stats block and the two options)."
